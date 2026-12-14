import { Router } from 'express';
import type { ServerConfig } from '../config';
import { AuthStore, MIN_PASSWORD } from '../db/authStore';
import type { UserDatabases } from '../db/userDb';
import {
  asyncRoute,
  clearSessionCookie,
  HttpError,
  rateLimit,
  requireAuth,
  setSessionCookie,
} from '../middleware/auth';
import { settingsRepository } from '../shared';

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function createAuthRouter(auth: AuthStore, userDbs: UserDatabases, config: ServerConfig): Router {
  const router = Router();
  const authLimiter = rateLimit(20, 15 * 60_000);

  router.get('/me', (req, res) => {
    res.json({
      user: req.user ?? null,
      allowRegistration: config.allowRegistration,
    });
  });

  router.post(
    '/register',
    authLimiter,
    asyncRoute(async (req, res) => {
      if (!config.allowRegistration) {
        throw new HttpError(403, 'O cadastro de novas contas está desativado neste servidor.');
      }

      const name = typeof req.body?.name === 'string' ? req.body.name.trim() : '';
      const email = typeof req.body?.email === 'string' ? req.body.email.trim().toLowerCase() : '';
      const password = typeof req.body?.password === 'string' ? req.body.password : '';

      if (name.length < 2) throw new HttpError(400, 'Informe seu nome (mínimo 2 caracteres).');
      if (!EMAIL_RE.test(email)) throw new HttpError(400, 'Informe um e-mail válido.');
      if (password.length < MIN_PASSWORD) {
        throw new HttpError(400, `A senha precisa ter pelo menos ${MIN_PASSWORD} caracteres.`);
      }
      if (auth.findByEmail(email)) {
        throw new HttpError(409, 'Já existe uma conta cadastrada com este e-mail.');
      }

      const user = await auth.createUser(name, email, password);

      // Inicializa o banco SQLite individual do profissional com o nome no perfil.
      await userDbs.run(user.id, async (db) => {
        const settings = settingsRepository(db);
        const current = await settings.all();
        await settings.set('profile', { ...current.profile, name: user.name });
        await settings.set('onboarding_done', true);
      });

      const { token, expires } = auth.createSession(user.id, req.get('user-agent'));
      setSessionCookie(req, res, token, expires, config);
      res.status(201).json({ user });
    }),
  );

  router.post(
    '/login',
    authLimiter,
    asyncRoute(async (req, res) => {
      const email = typeof req.body?.email === 'string' ? req.body.email.trim().toLowerCase() : '';
      const password = typeof req.body?.password === 'string' ? req.body.password : '';

      if (!email || !password) {
        throw new HttpError(400, 'Informe e-mail e senha.');
      }

      const existing = auth.findByEmail(email);
      const ok = existing ? await auth.checkPassword(existing.id, password) : false;
      if (!existing || !ok) {
        throw new HttpError(401, 'E-mail ou senha incorretos.');
      }

      const { token, expires } = auth.createSession(existing.id, req.get('user-agent'));
      setSessionCookie(req, res, token, expires, config);
      res.json({
        user: { id: existing.id, name: existing.name, email: existing.email, created_at: existing.created_at },
      });
    }),
  );

  router.post('/logout', (req, res) => {
    if (req.sessionId) auth.deleteSession(req.sessionId);
    clearSessionCookie(req, res, config);
    res.json({ ok: true });
  });

  router.get('/sessions', requireAuth, (req, res) => {
    res.json({ sessions: auth.listSessions(req.user!.id, req.sessionId!) });
  });

  router.delete('/sessions/:id', requireAuth, (req, res) => {
    const id = String(req.params.id);
    const sessions = auth.listSessions(req.user!.id, req.sessionId!);
    if (!sessions.some((s) => s.id === id)) {
      res.status(404).json({ error: 'Sessão não encontrada.' });
      return;
    }
    auth.deleteSession(id);
    if (id === req.sessionId) clearSessionCookie(req, res, config);
    res.json({ ok: true });
  });

  router.post('/sessions/revoke-others', requireAuth, (req, res) => {
    auth.deleteOtherSessions(req.user!.id, req.sessionId!);
    res.json({ ok: true });
  });

  router.post(
    '/password',
    requireAuth,
    asyncRoute(async (req, res) => {
      const currentPassword = typeof req.body?.currentPassword === 'string' ? req.body.currentPassword : '';
      const newPassword = typeof req.body?.newPassword === 'string' ? req.body.newPassword : '';

      if (!(await auth.checkPassword(req.user!.id, currentPassword))) {
        throw new HttpError(401, 'Senha atual incorreta.');
      }
      if (newPassword.length < MIN_PASSWORD) {
        throw new HttpError(400, `A nova senha precisa ter pelo menos ${MIN_PASSWORD} caracteres.`);
      }

      await auth.setPassword(req.user!.id, newPassword);
      auth.deleteOtherSessions(req.user!.id, req.sessionId!);
      res.json({ ok: true });
    }),
  );

  router.delete(
    '/account',
    requireAuth,
    asyncRoute(async (req, res) => {
      const password = typeof req.body?.password === 'string' ? req.body.password : '';
      if (!(await auth.checkPassword(req.user!.id, password))) {
        throw new HttpError(401, 'Senha incorreta.');
      }

      const userId = req.user!.id;
      auth.deleteUser(userId);
      await userDbs.destroy(userId);
      clearSessionCookie(req, res, config);
      res.json({ ok: true });
    }),
  );

  return router;
}
