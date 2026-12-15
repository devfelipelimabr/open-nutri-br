import crypto from 'node:crypto';

const STATE_TTL_MS = 10 * 60 * 1000; // 10 minutos
const EXCHANGE_TTL_MS = 60 * 1000; // 60 segundos
const MAX_PENDING_STATES = 1000;
const MAX_EXCHANGE_CODES = 1000;

export const OAUTH_STATE_COOKIE = 'oauth_state_nonce';
export const GOOGLE_AUTHORIZE_URL = 'https://accounts.google.com/o/oauth2/v2/auth';
export const GOOGLE_TOKEN_URL = 'https://oauth2.googleapis.com/token';
export const GOOGLE_USERINFO_URL = 'https://openidconnect.googleapis.com/v1/userinfo';
export const GOOGLE_SCOPE = 'openid email profile';

export type OAuthFlowMode = 'redirect' | 'popup';

export interface PendingGoogleState {
  nonceHash: string;
  codeVerifier: string;
  tenantSlug: string | null;
  mode: OAuthFlowMode;
  pendingCode?: string;
  pendingError?: string;
  expiresAt: number;
}

export interface PendingExchangeEntry {
  userId: string;
  sessionToken: string;
  mode: OAuthFlowMode;
  expiresAt: number;
}

interface CompletedPopupEntry {
  nonceHash: string;
  exchangeCode: string;
  expiresAt: number;
}

const globalStore = globalThis as typeof globalThis & {
  __nutriGoogleOAuthStates?: Map<string, PendingGoogleState>;
  __nutriGoogleExchangeCodes?: Map<string, PendingExchangeEntry>;
  __nutriGoogleCompletedPopups?: Map<string, CompletedPopupEntry>;
};

const pendingStates = (globalStore.__nutriGoogleOAuthStates ??= new Map());
const exchangeCodes = (globalStore.__nutriGoogleExchangeCodes ??= new Map());
const completedPopups = (globalStore.__nutriGoogleCompletedPopups ??= new Map());

export function getAppUrl(override?: string): string {
  const raw = override || process.env['APP_URL'] || 'http://localhost:3000';
  return raw.replace(/\/+$/, '');
}

export function getGoogleRedirectUri(appUrlOverride?: string): string {
  return `${getAppUrl(appUrlOverride)}/auth/callback`;
}

function sha256Hex(value: string): string {
  return crypto.createHash('sha256').update(value, 'utf8').digest('hex');
}

function verifyNonceHash(expectedHash: string, nonce: string | undefined): boolean {
  if (!nonce) return false;
  const expectedBuf = Buffer.from(expectedHash, 'utf8');
  const actualBuf = Buffer.from(sha256Hex(nonce), 'utf8');
  return expectedBuf.length === actualBuf.length && crypto.timingSafeEqual(expectedBuf, actualBuf);
}

export function createPkceChallenge(verifier: string): string {
  return crypto.createHash('sha256').update(verifier, 'ascii').digest('base64url');
}

export function createGoogleOAuthState(
  tenantSlug: string | null = null,
  mode: OAuthFlowMode = 'popup',
): {
  state: string;
  nonce: string;
  codeChallenge: string;
} {
  const now = Date.now();
  for (const [key, entry] of pendingStates.entries()) {
    if (entry.expiresAt <= now) pendingStates.delete(key);
  }
  while (pendingStates.size >= MAX_PENDING_STATES) {
    const oldestKey = pendingStates.keys().next().value;
    if (!oldestKey) break;
    pendingStates.delete(oldestKey);
  }

  const state = crypto.randomBytes(32).toString('hex');
  const nonce = crypto.randomBytes(32).toString('hex');
  const codeVerifier = crypto.randomBytes(32).toString('base64url');
  const codeChallenge = createPkceChallenge(codeVerifier);

  pendingStates.set(state, {
    nonceHash: sha256Hex(nonce),
    codeVerifier,
    tenantSlug,
    mode,
    expiresAt: now + STATE_TTL_MS,
  });

  return { state, nonce, codeChallenge };
}

/** Inspeciona o modo/tenant de um `state` válido sem consumi-lo. */
export function peekGoogleOAuthState(
  incomingState: string | undefined,
): { mode: OAuthFlowMode; tenantSlug: string | null } | null {
  if (!incomingState) return null;
  const entry = pendingStates.get(incomingState);
  if (!entry) return null;
  if (entry.expiresAt <= Date.now()) {
    pendingStates.delete(incomingState);
    return null;
  }
  return { mode: entry.mode, tenantSlug: entry.tenantSlug };
}

/** Verifica se `state` existe e ainda está válido (sem consumir), usado para handoff quando cookies de 3º são bloqueados. */
export function hasValidPendingState(incomingState: string | undefined): boolean {
  return peekGoogleOAuthState(incomingState) !== null;
}

/** Anexa o `code` retornado pelo Google a um `state` pendente (sem criar sessão) para conclusão via `handshakeNonce`. */
export function attachPendingCallbackCode(incomingState: string | undefined, code: string): boolean {
  if (!incomingState || !code) return false;
  const entry = pendingStates.get(incomingState);
  if (!entry || entry.expiresAt <= Date.now()) return false;
  entry.pendingCode = code;
  return true;
}

/** Anexa um erro de retorno do Google para que o polling do iframe encerre imediatamente com a mensagem correta. */
export function attachPendingCallbackError(incomingState: string | undefined, error: string): boolean {
  if (!incomingState || !error) return false;
  const entry = pendingStates.get(incomingState);
  if (!entry || entry.expiresAt <= Date.now()) return false;
  entry.pendingError = error;
  return true;
}

export function consumeGoogleOAuthState(
  incomingState: string | undefined,
  nonceOrNonces: string | string[] | undefined,
): { codeVerifier: string; tenantSlug: string | null; mode: OAuthFlowMode; nonceHash: string } | null {
  const candidates = Array.isArray(nonceOrNonces)
    ? nonceOrNonces.filter((v) => v.length > 0)
    : nonceOrNonces
      ? [nonceOrNonces]
      : [];
  if (!incomingState || candidates.length === 0) return null;
  const entry = pendingStates.get(incomingState);
  if (!entry) return null;
  pendingStates.delete(incomingState); // Uso único
  if (entry.expiresAt <= Date.now()) return null;

  const matched = candidates.some((candidate) => verifyNonceHash(entry.nonceHash, candidate));
  if (!matched) {
    return null;
  }

  return {
    codeVerifier: entry.codeVerifier,
    tenantSlug: entry.tenantSlug,
    mode: entry.mode,
    nonceHash: entry.nonceHash,
  };
}

/** Cria um código de troca de uso único (60s) para concluir a sessão via primeira parte sem expor tokens em URL/postMessage. */
export function createOAuthExchangeCode(
  userId: string,
  sessionToken: string,
  mode: OAuthFlowMode = 'popup',
): string {
  const now = Date.now();
  for (const [key, entry] of exchangeCodes.entries()) {
    if (entry.expiresAt <= now) exchangeCodes.delete(key);
  }
  while (exchangeCodes.size >= MAX_EXCHANGE_CODES) {
    const oldestKey = exchangeCodes.keys().next().value;
    if (!oldestKey) break;
    exchangeCodes.delete(oldestKey);
  }
  const code = crypto.randomBytes(32).toString('hex');
  exchangeCodes.set(code, { userId, sessionToken, mode, expiresAt: now + EXCHANGE_TTL_MS });
  return code;
}

export function consumeOAuthExchangeCode(code: string | undefined): PendingExchangeEntry | null {
  if (!code) return null;
  const entry = exchangeCodes.get(code);
  if (!entry) return null;
  exchangeCodes.delete(code); // Uso único
  if (entry.expiresAt <= Date.now()) return null;
  return entry;
}

/** Associa o `exchangeCode` ao `state` por 60s para permitir conclusão via polling caso `window.opener` seja cortado. */
export function storeCompletedPopupExchange(state: string, nonceHash: string, exchangeCode: string): void {
  const now = Date.now();
  for (const [key, entry] of completedPopups.entries()) {
    if (entry.expiresAt <= now) completedPopups.delete(key);
  }
  while (completedPopups.size >= MAX_EXCHANGE_CODES) {
    const oldestKey = completedPopups.keys().next().value;
    if (!oldestKey) break;
    completedPopups.delete(oldestKey);
  }
  completedPopups.set(state, { nonceHash, exchangeCode, expiresAt: now + EXCHANGE_TTL_MS });
}

export type PollOAuthResult =
  | { status: 'pending' }
  | { status: 'invalid' }
  | { status: 'error'; error: string }
  | { status: 'exchange'; exchangeCode: string }
  | { status: 'code'; code: string; codeVerifier: string; tenantSlug: string | null };

/**
 * Consulta segura de conclusão OAuth pelo iframe, sempre exigindo prova em tempo constante do `handshakeNonce`.
 * Mantém proteção contra Login CSRF mesmo sem cookies de terceiros ou `window.opener`.
 */
export function pollGoogleOAuthState(
  incomingState: string | undefined,
  handshakeNonce: string | undefined,
): PollOAuthResult {
  if (!incomingState || !handshakeNonce) return { status: 'invalid' };

  const completed = completedPopups.get(incomingState);
  if (completed) {
    if (completed.expiresAt <= Date.now()) {
      completedPopups.delete(incomingState);
      return { status: 'invalid' };
    }
    if (!verifyNonceHash(completed.nonceHash, handshakeNonce)) {
      return { status: 'invalid' };
    }
    completedPopups.delete(incomingState);
    return { status: 'exchange', exchangeCode: completed.exchangeCode };
  }

  const entry = pendingStates.get(incomingState);
  if (!entry) return { status: 'invalid' };
  if (entry.expiresAt <= Date.now()) {
    pendingStates.delete(incomingState);
    return { status: 'invalid' };
  }
  if (!verifyNonceHash(entry.nonceHash, handshakeNonce)) {
    return { status: 'invalid' };
  }

  if (entry.pendingError) {
    pendingStates.delete(incomingState);
    return { status: 'error', error: entry.pendingError };
  }

  if (entry.pendingCode) {
    pendingStates.delete(incomingState);
    return {
      status: 'code',
      code: entry.pendingCode,
      codeVerifier: entry.codeVerifier,
      tenantSlug: entry.tenantSlug,
    };
  }

  return { status: 'pending' };
}

export function buildGoogleAuthorizeUrl(params: {
  clientId: string;
  redirectUri: string;
  state: string;
  codeChallenge: string;
}): string {
  const qs = new URLSearchParams({
    client_id: params.clientId,
    redirect_uri: params.redirectUri,
    response_type: 'code',
    scope: GOOGLE_SCOPE,
    state: params.state,
    code_challenge: params.codeChallenge,
    code_challenge_method: 'S256',
    prompt: 'select_account',
  });
  return `${GOOGLE_AUTHORIZE_URL}?${qs.toString()}`;
}

export type OAuthCallbackPayload =
  | { type: 'OAUTH_AUTH_SUCCESS'; exchangeCode?: string }
  | { type: 'OAUTH_AUTH_HANDOFF'; code: string; state: string }
  | { type: 'OAUTH_AUTH_ERROR'; error: string };

function sanitizeRedirectTarget(target: string | undefined, fallback: string): string {
  if (!target) return fallback;
  const trimmed = target.trim();
  if (trimmed.startsWith('/') && !trimmed.startsWith('//')) return trimmed;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') return parsed.toString();
  } catch {
    return fallback;
  }
  return fallback;
}

export function renderOAuthCallbackHtml(
  success: boolean,
  errorMessage?: string,
  extraPayload?: OAuthCallbackPayload,
  postLoginUrl?: string,
): string {
  const payload: OAuthCallbackPayload =
    extraPayload ??
    (success
      ? { type: 'OAUTH_AUTH_SUCCESS' }
      : { type: 'OAUTH_AUTH_ERROR', error: errorMessage || 'Falha na autenticação com o Google.' });

  const safeJson = JSON.stringify(payload).replace(/</g, '\\u003c');
  const shouldRedirectOnStandalone = payload.type !== 'OAUTH_AUTH_HANDOFF';
  const successTarget = sanitizeRedirectTarget(postLoginUrl, '/');
  const fallbackRedirect =
    payload.type === 'OAUTH_AUTH_SUCCESS'
      ? successTarget
      : `/entrar?auth_error=${encodeURIComponent(
          payload.type === 'OAUTH_AUTH_ERROR'
            ? payload.error
            : 'Volte para a aba do NutriVínculo para concluir o acesso.',
        )}`;
  const safeRedirect = JSON.stringify(fallbackRedirect).replace(/</g, '\\u003c');

  const statusText =
    payload.type === 'OAUTH_AUTH_SUCCESS'
      ? 'Autenticação concluída. Redirecionando…'
      : payload.type === 'OAUTH_AUTH_HANDOFF'
        ? 'Autenticação Google recebida! Você pode fechar esta aba e voltar para o NutriVínculo.'
        : 'Não foi possível autenticar com o Google. Redirecionando…';

  return `<!doctype html>
<html lang="pt-BR">
  <head><meta charset="utf-8" /><meta name="viewport" content="width=device-width,initial-scale=1" /><title>NutriVínculo — Google Auth</title></head>
  <body style="font-family:system-ui,-apple-system,sans-serif;padding:24px;color:#102324;max-width:460px;margin:40px auto;text-align:center;">
    <script>
      (function () {
        var msg = ${safeJson};
        if (window.opener && !window.opener.closed) {
          try {
            window.opener.postMessage(msg, window.location.origin);
            setTimeout(function () { window.close(); }, 300);
            return;
          } catch (e) {}
        }
        ${shouldRedirectOnStandalone ? `window.location.replace(${safeRedirect});` : ''}
      })();
    </script>
    <p style="font-weight:700;font-size:16px;">${statusText}</p>
    ${payload.type === 'OAUTH_AUTH_HANDOFF' ? '<p style="font-size:14px;color:#526668;">Seu acesso está sendo concluído automaticamente na aba anterior.</p>' : ''}
  </body>
</html>`;
}
