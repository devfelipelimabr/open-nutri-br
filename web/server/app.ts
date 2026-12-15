import cookieParser from 'cookie-parser';
import express, { type NextFunction, type Request, type Response } from 'express';
import fs from 'node:fs';
import path from 'node:path';
import type { ServerConfig } from './config';
import { AuthStore } from './db/authStore';
import { UserDatabases } from './db/userDb';
import { attachSession, attachTenant, HttpError, isHttpsRequest, requireCsrfHeader } from './middleware/auth';
import { createAdminRouter } from './routes/admin';
import { createApiRouter } from './routes/api';
import { createAuthRouter } from './routes/auth';
import { createGoogleAuthRouter, type FetchLike } from './routes/googleAuth';
import { createLgpdRouter } from './routes/lgpd';

export interface AppInstance {
  app: express.Express;
  auth: AuthStore;
  userDbs: UserDatabases;
  close(): void;
}

export interface CreateAppOptions {
  fetchImpl?: FetchLike;
}

function normalizeOrigin(raw: string): string | null {
  try {
    const parsed = new URL(raw.trim());
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return null;
    return parsed.origin.toLowerCase();
  } catch {
    return null;
  }
}

function isOriginAllowed(originHeader: string, config: ServerConfig): string | null {
  const normalized = normalizeOrigin(originHeader);
  if (!normalized) return null;

  const allowlist = new Set<string>();
  const appOrigin = normalizeOrigin(config.appUrl);
  if (appOrigin) allowlist.add(appOrigin);
  for (const item of config.allowedOrigins ?? []) {
    const clean = normalizeOrigin(item);
    if (clean) allowlist.add(clean);
  }
  if (allowlist.has(normalized)) return normalized;

  if (config.baseDomain) {
    try {
      const parsed = new URL(normalized);
      const host = parsed.hostname.toLowerCase();
      if (parsed.protocol === 'https:' && (host === config.baseDomain || host.endsWith(`.${config.baseDomain}`))) {
        return normalized;
      }
    } catch {
      return null;
    }
  }
  return null;
}

function isSameHostOrigin(originHeader: string, req: Request): boolean {
  const normalized = normalizeOrigin(originHeader);
  if (!normalized) return false;
  const rawHost = (req.get('x-forwarded-host') || req.get('host') || '').split(',')[0]?.trim().toLowerCase();
  if (!rawHost) return false;
  try {
    const parsed = new URL(normalized);
    return parsed.host.toLowerCase() === rawHost;
  } catch {
    return false;
  }
}

export function createApp(config: ServerConfig, options: CreateAppOptions = {}): AppInstance {
  const auth = new AuthStore(config.dataDir, config.sessionDays, config.ownerEmail);
  const userDbs = new UserDatabases(path.join(config.dataDir, 'usuarios'));

  const app = express();
  app.disable('x-powered-by');
  if (config.trustProxy) app.set('trust proxy', 1);

  // Cabeçalhos de segurança (Art. 46 LGPD) e validação estrita da origem JavaScript (sem wildcard).
  app.use((req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'same-origin');
    res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=(), payment=()');
    if (isHttpsRequest(req, config)) {
      res.setHeader('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');
    }

    const originHeader = req.get('origin');
    if (originHeader) {
      res.setHeader('Vary', 'Origin');
      const allowed = isOriginAllowed(originHeader, config);
      const sameHost = isSameHostOrigin(originHeader, req);
      if (allowed) {
        res.setHeader('Access-Control-Allow-Origin', allowed);
        res.setHeader('Access-Control-Allow-Credentials', 'true');
        res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PUT, PATCH, DELETE, OPTIONS');
        res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization, X-Requested-With, X-Tenant-Slug');
        if (req.method === 'OPTIONS') {
          res.status(204).end();
          return;
        }
      } else if (req.method === 'OPTIONS') {
        res.status(403).end();
        return;
      } else if (!sameHost && !['GET', 'HEAD'].includes(req.method)) {
        res.status(403).json({ error: 'Origem não autorizada para esta operação.' });
        return;
      }
    }
    next();
  });

  // Limite generoso para anexos base64 (até 10 MB -> ~14 MB em base64) e backups completos.
  app.use(express.json({ limit: '50mb' }));
  app.use(cookieParser());
  app.use(attachTenant(auth, config));
  app.use(attachSession(auth));

  app.use(['/api', '/auth'], (_req, res, next) => {
    res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, private');
    res.setHeader('Pragma', 'no-cache');
    next();
  });

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true, version: '1.0.0' });
  });

  // Google OAuth (/api/auth/google/url e /auth/callback) antes do fallback da SPA.
  app.use(createGoogleAuthRouter(auth, userDbs, config, options.fetchImpl));

  app.use('/api', requireCsrfHeader);
  app.use('/api/auth', createAuthRouter(auth, userDbs, config));
  app.use('/api/admin', createAdminRouter(auth, userDbs, config));
  app.use('/api', createLgpdRouter(auth, userDbs, config));
  app.use('/api', createApiRouter(auth, userDbs));

  // Em produção (ou se dist/ existir), serve a SPA construída pelo Vite.
  if (fs.existsSync(path.join(config.clientDist, 'index.html'))) {
    app.use(
      express.static(config.clientDist, {
        maxAge: '7d',
        index: false,
        setHeaders(res, filePath) {
          const base = path.basename(filePath);
          if (base === 'manifest.webmanifest') {
            res.setHeader('Content-Type', 'application/manifest+json; charset=utf-8');
            res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
          } else if (base === 'sw.js' || base === 'registerSW.js' || base.startsWith('workbox-')) {
            res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
            res.setHeader('Service-Worker-Allowed', '/');
          }
        },
      }),
    );
    app.get(/^(?!\/(?:api|auth)(?:\/|$)).*/, (_req, res) => {
      res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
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
    console.error('[nutrivinculo-web]', err);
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
