import type { NextFunction, Request, Response } from 'express';
import type { ServerConfig } from '../config';
import type { AuthStore, PublicTenantInfo, User } from '../db/authStore';
import { extractSubdomainFromHost } from '../lib/tenant';

export const SESSION_COOKIE = 'opennutri_session';

export interface ResolvedTenantContext {
  slug: string;
  source: 'host' | 'header' | 'query';
  found: boolean;
  info: PublicTenantInfo | null;
}

declare global {
  namespace Express {
    interface Request {
      user?: User;
      sessionId?: string;
      tenant?: ResolvedTenantContext | null;
    }
  }
}

/**
 * Detecta requisições HTTPS atrás de proxies reversos (AI Studio Nginx, Discloud/Cloudflare)
 * sem quebrar testes HTTP locais (`http://localhost`).
 */
export function isHttpsRequest(req: Request, config: ServerConfig): boolean {
  if (config.cookieSecure) return true;
  if (req.secure) return true;
  const forwardedProto = req.get('x-forwarded-proto')?.split(',')[0]?.trim().toLowerCase();
  if (forwardedProto === 'https') return true;
  const origin = req.get('origin')?.toLowerCase() ?? '';
  const referer = req.get('referer')?.toLowerCase() ?? '';
  if (origin.startsWith('https://') || referer.startsWith('https://')) return true;
  if (
    config.appUrl.startsWith('https://') &&
    Boolean(req.get('x-forwarded-for') || req.get('x-forwarded-host') || req.get('cf-connecting-ip'))
  ) {
    return true;
  }
  return false;
}

/**
 * Lê TODOS os valores de um cookie no cabeçalho bruto `Cookie` (em ordem reversa,
 * priorizando o mais recente). Necessário porque o `cookie-parser` descarta cookies
 * duplicados de mesmo nome (ex.: um cookie antigo `Partitioned` coexistindo com um novo).
 */
export function getAllCookieValues(req: Request, name: string): string[] {
  const raw = req.headers.cookie;
  const results: string[] = [];
  if (typeof raw === 'string' && raw.length > 0) {
    const parts = raw.split(';');
    for (const part of parts) {
      const idx = part.indexOf('=');
      if (idx <= 0) continue;
      const key = part.slice(0, idx).trim();
      if (key !== name) continue;
      let val = part.slice(idx + 1).trim();
      if (val.startsWith('"') && val.endsWith('"') && val.length >= 2) {
        val = val.slice(1, -1);
      }
      try {
        val = decodeURIComponent(val);
      } catch {
        // Mantém valor bruto se não for percent-encoded válido.
      }
      if (val.length > 0) results.push(val);
    }
  }
  const parsed = typeof req.cookies?.[name] === 'string' ? req.cookies[name] : '';
  if (parsed.length > 0 && !results.includes(parsed)) {
    results.push(parsed);
  }
  // Tenta do último para o primeiro (navegadores costumam listar cookies antigos antes de novos).
  return results.reverse();
}

export function setSessionCookie(
  req: Request,
  res: Response,
  token: string,
  expires: Date,
  config: ServerConfig,
  options?: { sameSite?: 'lax' | 'none' },
) {
  const https = isHttpsRequest(req, config);
  const sameSite: 'lax' | 'none' = options?.sameSite ?? (https ? 'none' : 'lax');

  // Remove qualquer cookie legado `Partitioned` de versões anteriores ANTES de gravar
  // o novo cookie não-particionado, evitando duplicidade no cookie jar do Chrome.
  if (https) {
    res.clearCookie(SESSION_COOKIE, {
      httpOnly: true,
      secure: true,
      sameSite: 'none',
      partitioned: true,
      ...(config.cookieDomain ? { domain: config.cookieDomain } : {}),
      path: '/',
    });
  }

  res.cookie(SESSION_COOKIE, token, {
    httpOnly: true,
    sameSite,
    secure: https,
    ...(config.cookieDomain ? { domain: config.cookieDomain } : {}),
    expires,
    path: '/',
  });
}

export function clearSessionCookie(req: Request, res: Response, config: ServerConfig) {
  const https = isHttpsRequest(req, config);
  const base = {
    httpOnly: true,
    secure: https,
    ...(config.cookieDomain ? { domain: config.cookieDomain } : {}),
    path: '/',
  };
  res.clearCookie(SESSION_COOKIE, { ...base, sameSite: 'lax' });
  if (https) {
    res.clearCookie(SESSION_COOKIE, { ...base, sameSite: 'none' });
    res.clearCookie(SESSION_COOKIE, { ...base, sameSite: 'none', partitioned: true });
  }
}

/** Resolve o subdomínio do cliente via Host/X-Forwarded-Host, X-Tenant-Slug ou ?tenant=. */
export function attachTenant(auth: AuthStore, config: ServerConfig) {
  return (req: Request, _res: Response, next: NextFunction) => {
    const rawHost = req.get('x-forwarded-host') || req.get('host');
    const hostSubdomain = extractSubdomainFromHost(rawHost, config.baseDomain);

    let slug: string | null = hostSubdomain;
    let source: ResolvedTenantContext['source'] = 'host';

    if (!slug) {
      const headerSlug = req.get('x-tenant-slug')?.trim().toLowerCase();
      const querySlug = typeof req.query['tenant'] === 'string' ? req.query['tenant'].trim().toLowerCase() : '';
      if (headerSlug && /^[a-z0-9-]{2,40}$/.test(headerSlug)) {
        slug = headerSlug;
        source = 'header';
      } else if (querySlug && /^[a-z0-9-]{2,40}$/.test(querySlug)) {
        slug = querySlug;
        source = 'query';
      }
    }

    if (slug) {
      const info = auth.findBySubdomain(slug) ?? null;
      req.tenant = { slug, source, found: Boolean(info), info };
    } else {
      req.tenant = null;
    }

    next();
  };
}

function extractBearerToken(req: Request): string | null {
  const header = req.get('authorization');
  if (!header) return null;
  const match = /^Bearer\s+([A-Za-z0-9_-]{20,200})$/i.exec(header.trim());
  return match ? match[1] : null;
}

/**
 * Anexa `req.user` a partir de qualquer cookie HttpOnly `opennutri_session` válido
 * ou do token Bearer em memória. Suporta múltiplos cookies de mesmo nome (caso um
 * cookie antigo/particionado coexista com o novo) e nunca deixa um cookie expirado
 * bloquear um Bearer válido.
 */
export function attachSession(auth: AuthStore) {
  return (req: Request, _res: Response, next: NextFunction) => {
    const cookieTokens = getAllCookieValues(req, SESSION_COOKIE);
    for (const cookieToken of cookieTokens) {
      const resolvedFromCookie = auth.resolveSession(cookieToken);
      if (resolvedFromCookie) {
        req.user = resolvedFromCookie.user;
        req.sessionId = resolvedFromCookie.sessionId;
        next();
        return;
      }
    }

    const bearerToken = extractBearerToken(req);
    if (bearerToken) {
      const resolvedFromBearer = auth.resolveSession(bearerToken);
      if (resolvedFromBearer) {
        req.user = resolvedFromBearer.user;
        req.sessionId = resolvedFromBearer.sessionId;
      }
    }
    next();
  };
}

/** Exige autenticação e bloqueia acesso cruzado quando o subdomínio ativo pertence a outro cliente. */
export function requireAuth(req: Request, res: Response, next: NextFunction) {
  if (!req.user) {
    res.status(401).json({ error: 'Faça login para continuar.' });
    return;
  }
  if (req.user.status === 'suspended') {
    res.status(403).json({ error: 'Esta conta está suspensa. Entre em contato com o suporte.' });
    return;
  }
  if (req.tenant && req.tenant.slug !== req.user.subdomain) {
    res.status(403).json({
      error: `Esta conta pertence ao subdomínio "${req.user.subdomain}". Acesse o endereço da sua clínica para continuar.`,
      expectedSubdomain: req.user.subdomain,
    });
    return;
  }
  next();
}

/** Exige privilégios de Owner ou Admin do SaaS (verificação estritamente no servidor). */
export function requireAdmin(req: Request, res: Response, next: NextFunction) {
  if (!req.user) {
    res.status(401).json({ error: 'Faça login para acessar o painel administrativo.' });
    return;
  }
  if (req.user.status === 'suspended') {
    res.status(403).json({ error: 'Esta conta está suspensa.' });
    return;
  }
  if (!req.user.is_admin || (req.user.role !== 'owner' && req.user.role !== 'admin')) {
    res.status(403).json({ error: 'Acesso restrito ao proprietário e administradores do SaaS.' });
    return;
  }
  next();
}

/**
 * Proteção contra CSRF em mutações: exige cabeçalho `X-Requested-With`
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
  constructor(
    public readonly status: number,
    message: string,
  ) {
    super(message);
  }
}

export function asyncRoute(fn: (req: Request, res: Response) => Promise<void>) {
  return (req: Request, res: Response, next: NextFunction) => {
    void fn(req, res).catch(next);
  };
}
