import cookieParser from 'cookie-parser';
import express, { type NextFunction, type Request, type Response } from 'express';
import fs from 'node:fs';
import path from 'node:path';
import type { ServerConfig } from './config';
import { AuthStore } from './db/authStore';
import { UserDatabases } from './db/userDb';
import { attachSession, HttpError, requireCsrfHeader } from './middleware/auth';
import { createApiRouter } from './routes/api';
import { createAuthRouter } from './routes/auth';

export interface AppInstance {
  app: express.Express;
  auth: AuthStore;
  userDbs: UserDatabases;
  close(): void;
}

export function createApp(config: ServerConfig): AppInstance {
  const auth = new AuthStore(config.dataDir, config.sessionDays);
  const userDbs = new UserDatabases(path.join(config.dataDir, 'usuarios'));

  const app = express();
  app.disable('x-powered-by');
  if (config.trustProxy) app.set('trust proxy', 1);

  // Cabeçalhos básicos de segurança.
  app.use((_req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('X-Frame-Options', 'DENY');
    res.setHeader('Referrer-Policy', 'same-origin');
    next();
  });

  // Limite generoso para anexos base64 (até 10 MB -> ~14 MB em base64) e backups completos.
  app.use(express.json({ limit: '50mb' }));
  app.use(cookieParser());
  app.use(attachSession(auth));

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true, version: '1.0.0' });
  });

  app.use('/api', requireCsrfHeader);
  app.use('/api/auth', createAuthRouter(auth, userDbs, config));
  app.use('/api', createApiRouter(auth, userDbs));

  // Em produção (ou se dist/ existir), serve a SPA construída pelo Vite.
  if (fs.existsSync(path.join(config.clientDist, 'index.html'))) {
    app.use(express.static(config.clientDist, { maxAge: '7d', index: false }));
    app.get(/^(?!\/api(?:\/|$)).*/, (_req, res) => {
      res.sendFile(path.join(config.clientDist, 'index.html'));
    });
  }

  // Tratamento uniforme de erros JSON na API.
  app.use((err: unknown, _req: Request, res: Response, _next: NextFunction) => {
    if (err instanceof HttpError) {
      res.status(err.status).json({ error: err.message });
      return;
    }
    if (err && typeof err === 'object' && 'type' in err && (err as { type?: string }).type === 'entity.too.large') {
      res.status(413).json({ error: 'Arquivo ou requisição grande demais.' });
      return;
    }
    console.error('[opennutri-web]', err);
    res.status(500).json({ error: 'Erro interno no servidor.' });
  });

  return {
    app,
    auth,
    userDbs,
    close() {
      userDbs.closeAll();
      auth.close();
    },
  };
}
