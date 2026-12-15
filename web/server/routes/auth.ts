import { Router } from 'express';
import type { ServerConfig } from '../config';
import { AuthStore, MIN_PASSWORD } from '../db/authStore';
import type { UserDatabases } from '../db/userDb';
import { getGoogleRedirectUri } from '../lib/googleOAuth';
import { hashIpForAudit } from '../lib/lgpdRules';
import { buildTenantUrl, validateSubdomain } from '../lib/tenant';
import {
  asyncRoute,
  clearSessionCookie,
  HttpError,
  rateLimit,
  requireAuth,
  setSessionCookie,
} from '../middleware/auth';
import { settingsRepository } from '../shared';
import { isGoogleAuthConfigured } from './googleAuth';

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function createAuthRouter(auth: AuthStore, userDbs: UserDatabases, config: ServerConfig): Router {
  const router = Router();
  const authLimiter = rateLimit(20, 15 * 60_000);

  router.get('/me', (req, res) => {
    const activeTenant = req.tenant;
    const tenantMismatch = Boolean(req.user && activeTenant && activeTenant.slug !== req.user.subdomain);
    const platformSettings = auth.getPlatformSettings(config.allowRegistration);
    const lgpdSettings = auth.getLgpdSettings();
    const needsLegalAcceptance = Boolean(
      req.user &&
        (req.user.privacy_policy_version !== lgpdSettings.privacyPolicyVersion ||
          req.user.terms_version !== lgpdSettings.termsVersion),
    );

    res.json({
      user: req.user ?? null,
      allowRegistration: platformSettings.allowRegistration,
      maintenanceNotice: platformSettings.maintenanceNotice,
      googleAuthEnabled: isGoogleAuthConfigured(config),
      googleCallbackUrl: getGoogleRedirectUri(config.appUrl),
      baseDomain: config.baseDomain ?? null,
      tenant: activeTenant
        ? {
            slug: activeTenant.slug,
            source: activeTenant.source,
            found: activeTenant.found,
            clinic_name: activeTenant.info?.clinic_name ?? null,
            owner_name: activeTenant.info?.owner_name ?? null,
          }
        : null,
      tenantMismatch,
      userTenantUrl: req.user ? buildTenantUrl(req.user.subdomain, config.baseDomain, config.appUrl) : null,
      lgpd: {
        ...lgpdSettings,
        needsLegalAcceptance,
      },
    });
  });

  router.post(
    '/clinic-inquiry',
    authLimiter,
    asyncRoute(async (req, res) => {
      const contactName = typeof req.body?.name === 'string' ? req.body.name.trim() : '';
      const contactEmail = typeof req.body?.email === 'string' ? req.body.email.trim().toLowerCase() : '';
      const clinicName = typeof req.body?.clinicName === 'string' ? req.body.clinicName.trim() : '';
      const teamSize = typeof req.body?.teamSize === 'string' ? req.body.teamSize.trim() : '2-5';

      if (contactName.length < 2) throw new HttpError(400, 'Informe seu nome para retornarmos o contato.');
      if (!EMAIL_RE.test(contactEmail)) throw new HttpError(400, 'Informe um e-mail profissional válido.');
      if (clinicName.length < 2) throw new HttpError(400, 'Informe o nome da sua clínica ou equipe.');

      const inquiry = auth.createClinicInquiry({
        contactName,
        contactEmail,
        clinicName,
        teamSize,
      });

      res.status(201).json({ ok: true, id: inquiry.id });
    }),
  );

  router.get('/subdomain-check', (req, res) => {
    const raw = typeof req.query['slug'] === 'string' ? req.query['slug'] : '';
    const validation = validateSubdomain(raw);
    if (!validation.ok) {
      res.json({ available: false, slug: raw.trim().toLowerCase(), error: validation.error });
      return;
    }
    const available = auth.isSubdomainAvailable(validation.slug, req.user?.id);
    res.json({
      available,
      slug: validation.slug,
      error: available ? null : 'Este subdomínio já está em uso.',
      previewUrl: buildTenantUrl(validation.slug, config.baseDomain, config.appUrl),
    });
  });

  router.post(
    '/register',
    authLimiter,
    asyncRoute(async (req, res) => {
      if (!auth.getPlatformSettings(config.allowRegistration).allowRegistration) {
        throw new HttpError(403, 'O cadastro de novas contas está desativado neste servidor.');
      }

      const name = typeof req.body?.name === 'string' ? req.body.name.trim() : '';
      const email = typeof req.body?.email === 'string' ? req.body.email.trim().toLowerCase() : '';
      const password = typeof req.body?.password === 'string' ? req.body.password : '';
      const clinicName = typeof req.body?.clinicName === 'string' ? req.body.clinicName.trim() : '';
      const rawSubdomain = typeof req.body?.subdomain === 'string' ? req.body.subdomain.trim().toLowerCase() : '';
      const acceptedPrivacy = req.body?.acceptedPrivacy;

      if (acceptedPrivacy === false) {
        throw new HttpError(400, 'É necessário aceitar a Política de Privacidade e os Termos de Uso para criar sua conta.');
      }

      if (name.length < 2) throw new HttpError(400, 'Informe seu nome (mínimo 2 caracteres).');
      if (!EMAIL_RE.test(email)) throw new HttpError(400, 'Informe um e-mail válido.');
      if (password.length < MIN_PASSWORD) {
        throw new HttpError(400, `A senha precisa ter pelo menos ${MIN_PASSWORD} caracteres.`);
      }
      if (auth.findByEmail(email)) {
        throw new HttpError(409, 'Já existe uma conta cadastrada com este e-mail.');
      }

      let subdomain: string | undefined;
      if (rawSubdomain) {
        const check = validateSubdomain(rawSubdomain);
        if (!check.ok) throw new HttpError(400, check.error);
        if (!auth.isSubdomainAvailable(check.slug)) {
          throw new HttpError(409, 'Este subdomínio já está em uso. Escolha outro endereço.');
        }
        subdomain = check.slug;
      }

      let user = await auth.createUser(name, email, password, {
        subdomain,
        clinicName: clinicName || null,
      });

      const lgpdSettings = auth.getLgpdSettings();
      if (acceptedPrivacy === true) {
        const updated = auth.recordUserLegalAcceptance({
          userId: user.id,
          privacyVersion: lgpdSettings.privacyPolicyVersion,
          termsVersion: lgpdSettings.termsVersion,
          ipHash: hashIpForAudit(req.ip, `${config.ownerEmail}:${config.appUrl}`),
          userAgent: req.get('user-agent') ?? null,
        });
        if (updated) user = updated;
      }

      // Inicializa o banco SQLite individual do profissional com o nome no perfil.
      await userDbs.run(user.id, async (db) => {
        const settings = settingsRepository(db);
        const current = await settings.all();
        await settings.set('profile', { ...current.profile, name: user.name });
        await settings.set('onboarding_done', true);
        if (acceptedPrivacy === true) {
          await settings.set('privacy_accepted_version', lgpdSettings.privacyPolicyVersion);
        }
      });

      const { token, expires } = auth.createSession(user.id, req.get('user-agent'));
      setSessionCookie(req, res, token, expires, config);
      res.status(201).json({
        user,
        tenantUrl: buildTenantUrl(user.subdomain, config.baseDomain, config.appUrl),
        sessionToken: token,
      });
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
      if (existing && !existing.has_password) {
        throw new HttpError(401, 'Esta conta foi criada com o Google. Use o botão "Continuar com Google".');
      }

      const ok = existing ? await auth.checkPassword(existing.id, password) : false;
      if (!existing || !ok) {
        throw new HttpError(401, 'E-mail ou senha incorretos.');
      }

      if (existing.status === 'suspended') {
        throw new HttpError(403, 'Esta conta está suspensa. Entre em contato com o suporte do NutriVínculo.');
      }

      if (req.tenant && req.tenant.slug !== existing.subdomain) {
        throw new HttpError(
          403,
          `Esta conta pertence ao subdomínio "${existing.subdomain}". Acesse o endereço da sua clínica para entrar.`,
        );
      }

      const { token, expires } = auth.createSession(existing.id, req.get('user-agent'));
      setSessionCookie(req, res, token, expires, config);
      res.json({
        user: {
          id: existing.id,
          name: existing.name,
          email: existing.email,
          subdomain: existing.subdomain,
          clinic_name: existing.clinic_name,
          avatar_url: existing.avatar_url,
          auth_provider: existing.auth_provider,
          has_password: existing.has_password,
          role: existing.role,
          status: existing.status,
          plan_tier: existing.plan_tier,
          is_admin: existing.is_admin,
          privacy_policy_version: existing.privacy_policy_version,
          privacy_accepted_at: existing.privacy_accepted_at,
          terms_version: existing.terms_version,
          terms_accepted_at: existing.terms_accepted_at,
          created_at: existing.created_at,
        },
        sessionToken: token,
      });
    }),
  );

  router.patch(
    '/tenant',
    requireAuth,
    asyncRoute(async (req, res) => {
      const rawSubdomain = typeof req.body?.subdomain === 'string' ? req.body.subdomain.trim().toLowerCase() : '';
      const clinicName = typeof req.body?.clinicName === 'string' ? req.body.clinicName.trim() : null;

      const check = validateSubdomain(rawSubdomain);
      if (!check.ok) throw new HttpError(400, check.error);
      if (!auth.isSubdomainAvailable(check.slug, req.user!.id)) {
        throw new HttpError(409, 'Este subdomínio já está em uso por outra clínica.');
      }

      const updated = auth.updateTenant(req.user!.id, check.slug, clinicName);
      if (!updated) throw new HttpError(404, 'Conta não encontrada.');

      res.json({
        user: updated,
        tenantUrl: buildTenantUrl(updated.subdomain, config.baseDomain, config.appUrl),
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
      const hasPass = auth.hasPassword(req.user!.id);

      if (hasPass && !(await auth.checkPassword(req.user!.id, currentPassword))) {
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
      const confirmEmail = typeof req.body?.confirmEmail === 'string' ? req.body.confirmEmail.trim().toLowerCase() : '';
      const hasPass = auth.hasPassword(req.user!.id);

      if (hasPass) {
        if (!(await auth.checkPassword(req.user!.id, password))) {
          throw new HttpError(401, 'Senha incorreta.');
        }
      } else if (confirmEmail !== req.user!.email.toLowerCase()) {
        throw new HttpError(401, 'Digite seu e-mail completo para confirmar a exclusão da conta.');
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
