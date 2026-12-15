const RESERVED_SUBDOMAINS = new Set([
  'www',
  'app',
  'api',
  'admin',
  'auth',
  'login',
  'entrar',
  'conta',
  'contas',
  'mail',
  'email',
  'smtp',
  'imap',
  'pop',
  'ftp',
  'cdn',
  'static',
  'assets',
  'media',
  'files',
  'docs',
  'help',
  'ajuda',
  'support',
  'suporte',
  'status',
  'blog',
  'site',
  'portal',
  'billing',
  'pagamentos',
  'checkout',
  'webhook',
  'webhooks',
  'oauth',
  'callback',
  'nutrivinculo',
  'opennutri',
  'discloud',
  'localhost',
  'root',
  'system',
  'sistema',
  'test',
  'teste',
  'dev',
  'staging',
  'prod',
]);

const SUBDOMAIN_RE = /^[a-z0-9](?:[a-z0-9-]{1,38}[a-z0-9])$/;
const IPV4_RE = /^\d{1,3}(?:\.\d{1,3}){3}$/;

export type SubdomainValidation =
  | { ok: true; slug: string }
  | { ok: false; error: string };

/** Converte texto livre (nome da clínica, nome ou e-mail) em um slug seguro de subdomínio. */
export function normalizeSubdomain(raw: string): string {
  return raw
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9-]+/g, '-')
    .replace(/-{2,}/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 40)
    .replace(/-+$/g, '');
}

/** Valida formato, tamanho e lista de subdomínios reservados. */
export function validateSubdomain(raw: string): SubdomainValidation {
  const slug = raw.trim().toLowerCase();
  if (slug.length < 3) {
    return { ok: false, error: 'O subdomínio precisa ter pelo menos 3 caracteres.' };
  }
  if (slug.length > 40) {
    return { ok: false, error: 'O subdomínio pode ter no máximo 40 caracteres.' };
  }
  if (!SUBDOMAIN_RE.test(slug)) {
    return {
      ok: false,
      error: 'Use apenas letras minúsculas, números e hífen (sem começar ou terminar com hífen).',
    };
  }
  if (RESERVED_SUBDOMAINS.has(slug)) {
    return { ok: false, error: 'Este subdomínio é reservado pelo sistema. Escolha outro.' };
  }
  return { ok: true, slug };
}

export function isReservedSubdomain(slug: string): boolean {
  return RESERVED_SUBDOMAINS.has(slug.trim().toLowerCase());
}

/**
 * Extrai o subdomínio do cabeçalho Host / X-Forwarded-Host:
 * - Quando `baseDomain` está configurado (ex.: `nutrivinculo.com.br`), extrai `<slug>.<baseDomain>`.
 * - Em desenvolvimento local, aceita `<slug>.localhost` e `<slug>.lvh.me`.
 * - Ignora domínios de preview de host único (`*.run.app`, `*.ai.studio`), IPs e `www`.
 */
export function extractSubdomainFromHost(
  rawHost: string | undefined,
  baseDomain?: string,
): string | null {
  if (!rawHost) return null;
  const firstHost = rawHost.split(',')[0]?.trim().toLowerCase() ?? '';
  const hostname = firstHost.replace(/:\d+$/, '').replace(/\.$/, '');
  if (!hostname || hostname === 'localhost' || IPV4_RE.test(hostname) || hostname.includes(':')) {
    return null;
  }

  const normalizedBase = baseDomain?.trim().toLowerCase().replace(/^\.+|\.+$/g, '') || '';
  if (normalizedBase) {
    if (hostname === normalizedBase || hostname === `www.${normalizedBase}`) return null;
    const suffix = `.${normalizedBase}`;
    if (hostname.endsWith(suffix)) {
      const prefix = hostname.slice(0, -suffix.length);
      if (!prefix || prefix.includes('.')) return null;
      return prefix === 'www' ? null : prefix;
    }
    return null;
  }

  // Sem BASE_DOMAIN configurado: suporta subdomínio local (*.localhost, *.lvh.me).
  for (const localBase of ['.localhost', '.lvh.me']) {
    if (hostname.endsWith(localBase)) {
      const prefix = hostname.slice(0, -localBase.length);
      if (prefix && !prefix.includes('.') && prefix !== 'www') {
        return prefix;
      }
      return null;
    }
  }

  return null;
}

/** Monta a URL principal do cliente (subdomínio real quando BASE_DOMAIN existe, ou link com ?tenant=). */
export function buildTenantUrl(slug: string, baseDomain?: string, fallbackOrigin?: string): string {
  const cleanSlug = slug.trim().toLowerCase();
  const cleanBase = baseDomain?.trim().toLowerCase().replace(/^\.+|\.+$/g, '');
  if (cleanBase) {
    return `https://${cleanSlug}.${cleanBase}`;
  }
  const origin = (fallbackOrigin ?? '').replace(/\/+$/, '');
  return origin ? `${origin}/?tenant=${encodeURIComponent(cleanSlug)}` : `/?tenant=${encodeURIComponent(cleanSlug)}`;
}
