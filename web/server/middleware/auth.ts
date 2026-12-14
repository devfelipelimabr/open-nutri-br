import type { NextFunction, Request, Response } from 'express';
import type { ServerConfig } from '../config';
import type { AuthStore, User } from '../db/authStore';

export const SESSION_COOKIE = 'opennutri_session';

declare global {
  namespace Express {
    interface Request {
      user?: User;
      sessionId?: string;
    }
  }
}

export function setSessionCookie(res: Response, token: string, expires: Date, config: ServerConfig) {
  res.cookie(SESSION_COOKIE, token, {
    httpOnly: true,
    sameSite: 'lax',
    secure: config.cookieSecure,
    expires,
    path: '/',
  });
}

export function clearSessionCookie(res: Response, config: ServerConfig) {
  res.clearCookie(SESSION_COOKIE, {
    httpOnly: true,
    sameSite: 'lax',
    secure: config.cookieSecure,
    path: '/',
  });
}

/** Anexa `req.user` quando o cookie de sessão é válido. */
export function attachSession(auth: AuthStore) {
  return (req: Request, _res: Response, next: NextFunction) => {
    const token = req.cookies?.[SESSION_COOKIE];
    if (typeof token === 'string' && token.length > 0) {
      const resolved = auth.resolveSession(token);
      if (resolved) {
        req.user = resolved.user;
        req.sessionId = resolved.sessionId;
      }
    }
    next();
  };
}

export function requireAuth(req: Request, res: Response, next: NextFunction) {
  if (!req.user) {
    res.status(401).json({ error: 'Faça login para continuar.' });
    return;
  }
  next();
}

/**
 * Proteção simples contra CSRF em mutações: exige cabeçalho `X-Requested-With`
 * (que formulários HTML cross-site não conseguem enviar sem CORS).
 */
export function requireCsrfHeader(req: Request, res: Response, next: NextFunction) {
  if (['GET', 'HEAD', 'OPTIONS'].includes(req.method)) {
    next();
    return;
  }
  if (req.get('x-requested-with') !== 'OpenNutriWeb') {
    res.status(403).json({ error: 'Requisição bloqueada por segurança (cabeçalho ausente).' });
    return;
  }
  next();
}

/** Limitador simples em memória para rotas de login/cadastro (evita força bruta). */
export function rateLimit(maxHits: number, windowMs: number) {
  const hits = new Map<string, { count: number; resetAt: number }>();
  return (req: Request, res: Response, next: NextFunction) => {
    const key = req.ip ?? 'local';
    const now = Date.now();
    const record = hits.get(key);
    if (!record || record.resetAt < now) {
      hits.set(key, { count: 1, resetAt: now + windowMs });
      next();
      return;
    }
    if (record.count >= maxHits) {
      res.status(429).json({ error: 'Muitas tentativas. Aguarde alguns minutos e tente novamente.' });
      return;
    }
    record.count += 1;
    next();
  };
}

export class HttpError extends Error {
  constructor(public readonly status: number, message: string) {
    super(message);
  }
}

export function asyncRoute(fn: (req: Request, res: Response) => Promise<void>) {
  return (req: Request, res: Response, next: NextFunction) => {
    void fn(req, res).catch(next);
  };
}
