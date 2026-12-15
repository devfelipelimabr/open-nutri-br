const TENANT_STORAGE_KEY = 'nutrivinculo_preview_tenant';

/** Lê o subdomínio de preview (?tenant=slug) da URL atual para ambientes de host único. */
export function getPreviewTenantSlug(): string | null {
  if (typeof window === 'undefined') return null;
  const params = new URLSearchParams(window.location.search);
  const fromQuery = params.get('tenant')?.trim().toLowerCase();
  if (fromQuery !== undefined) {
    if (fromQuery === '') {
      sessionStorage.removeItem(TENANT_STORAGE_KEY);
      return null;
    }
    if (/^[a-z0-9-]{2,40}$/.test(fromQuery)) {
      sessionStorage.setItem(TENANT_STORAGE_KEY, fromQuery);
      return fromQuery;
    }
  }
  const saved = sessionStorage.getItem(TENANT_STORAGE_KEY);
  return saved && /^[a-z0-9-]{2,40}$/.test(saved) ? saved : null;
}

export function clearPreviewTenantSlug() {
  if (typeof window === 'undefined') return;
  sessionStorage.removeItem(TENANT_STORAGE_KEY);
}

export function normalizeSlugClient(raw: string): string {
  return raw
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9-]+/g, '-')
    .replace(/-{2,}/g, '-')
    .replace(/^-+/, '')
    .slice(0, 40);
}

export const DEFAULT_ROOT_DOMAIN = 'nutri-vinculo.discloud.dev';
export const DEFAULT_ROOT_URL = 'https://nutri-vinculo.discloud.dev';

/** Remove esquema (https://) e caminho caso baseDomain venha como URL completa. */
export function normalizeRootDomain(baseDomain: string | null | undefined): string {
  const cleaned = (baseDomain ?? '')
    .trim()
    .replace(/^https?:\/\//i, '')
    .replace(/\/.*$/, '')
    .replace(/^\.+|\.+$/g, '')
    .toLowerCase();
  return cleaned || DEFAULT_ROOT_DOMAIN;
}

export function formatSubdomainLabel(slug: string, baseDomain: string | null): string {
  return `${slug}.${normalizeRootDomain(baseDomain)}`;
}

export function getTenantShareUrl(slug: string, baseDomain: string | null): string {
  if (baseDomain) {
    return `https://${slug}.${normalizeRootDomain(baseDomain)}`;
  }
  const origin = typeof window !== 'undefined' ? window.location.origin : DEFAULT_ROOT_URL;
  return `${origin}/?tenant=${encodeURIComponent(slug)}`;
}

/** Validação estrita de mesma origem para mensagens postMessage do popup OAuth. */
export function isTrustedOAuthOrigin(origin: string): boolean {
  return typeof window !== 'undefined' && origin === window.location.origin;
}

export function isSafeAvatarUrl(url: string | null | undefined): url is string {
  if (!url) return false;
  try {
    const parsed = new URL(url);
    return parsed.protocol === 'https:';
  } catch {
    return false;
  }
}

/**
 * Extrai e remove `oauth_exchange=<hex>` do fragmento `#` retornado pelo callback OAuth,
 * preservando quaisquer outros parâmetros no hash.
 */
export function extractOAuthExchangeCodeFromHash(hash: string): { code: string | null; cleanHash: string } {
  if (!hash || !hash.includes('oauth_exchange=')) {
    return { code: null, cleanHash: hash };
  }
  const raw = hash.startsWith('#') ? hash.slice(1) : hash;
  const params = new URLSearchParams(raw);
  const candidate = params.get('oauth_exchange')?.trim() ?? '';
  if (!/^[a-f0-9]{32,128}$/i.test(candidate)) {
    params.delete('oauth_exchange');
    const rest = params.toString();
    return { code: null, cleanHash: rest ? `#${rest}` : '' };
  }
  params.delete('oauth_exchange');
  const rest = params.toString();
  return { code: candidate, cleanHash: rest ? `#${rest}` : '' };
}
