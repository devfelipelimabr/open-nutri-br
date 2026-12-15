import { Router, type Request, type Response } from 'express';
import type { ServerConfig } from '../config';
import type { AuthStore, User } from '../db/authStore';
import type { UserDatabases } from '../db/userDb';
import {
  attachPendingCallbackCode,
  attachPendingCallbackError,
  buildGoogleAuthorizeUrl,
  consumeGoogleOAuthState,
  consumeOAuthExchangeCode,
  createGoogleOAuthState,
  createOAuthExchangeCode,
  getAppUrl,
  getGoogleRedirectUri,
  GOOGLE_TOKEN_URL,
  GOOGLE_USERINFO_URL,
  hasValidPendingState,
  OAUTH_STATE_COOKIE,
  peekGoogleOAuthState,
  pollGoogleOAuthState,
  renderOAuthCallbackHtml,
  storeCompletedPopupExchange,
} from '../lib/googleOAuth';
import { getAllCookieValues, isHttpsRequest, requireCsrfHeader, setSessionCookie } from '../middleware/auth';
import { settingsRepository } from '../shared';

export type FetchLike = typeof fetch;

interface GoogleTokenResponse {
  access_token?: string;
  error?: string;
  error_description?: string;
}

interface GoogleUserInfo {
  sub?: string;
  email?: string;
  email_verified?: boolean;
  name?: string;
  picture?: string;
}

async function safeParseJson<T>(resp: globalThis.Response): Promise<T | null> {
  try {
    return (await resp.json()) as T;
  } catch {
    return null;
  }
}

function getGoogleCredentials(config: ServerConfig): { clientId?: string; clientSecret?: string } {
  return {
    clientId: config.googleClientId || process.env['GOOGLE_CLIENT_ID']?.trim() || undefined,
    clientSecret: config.googleClientSecret || process.env['GOOGLE_CLIENT_SECRET']?.trim() || undefined,
  };
}

export function isGoogleAuthConfigured(config: ServerConfig): boolean {
  const { clientId, clientSecret } = getGoogleCredentials(config);
  return Boolean(clientId && clientSecret);
}

function stateCookieOptions(req: Request, config: ServerConfig, sameSiteOverride?: 'lax' | 'none') {
  const https = isHttpsRequest(req, config);
  const sameSite: 'lax' | 'none' = sameSiteOverride ?? (https ? 'none' : 'lax');
  return {
    httpOnly: true,
    secure: https,
    sameSite,
    path: '/auth/callback',
  };
}

function clearStateCookies(req: Request, res: Response, config: ServerConfig) {
  res.clearCookie(OAUTH_STATE_COOKIE, stateCookieOptions(req, config, 'lax'));
  if (isHttpsRequest(req, config)) {
    res.clearCookie(OAUTH_STATE_COOKIE, stateCookieOptions(req, config, 'none'));
  }
}

type ExchangeOutcome =
  | { ok: true; user: User; token: string; expires: Date }
  | { ok: false; status: number; message: string };

async function exchangeGoogleCodeForSession(params: {
  code: string;
  codeVerifier: string;
  tenantSlug: string | null;
  userAgent: string | undefined;
  auth: AuthStore;
  userDbs: UserDatabases;
  config: ServerConfig;
  fetchImpl: FetchLike;
}): Promise<ExchangeOutcome> {
  const { clientId, clientSecret } = getGoogleCredentials(params.config);
  if (!clientId || !clientSecret) {
    return { ok: false, status: 500, message: 'Credenciais do Google OAuth não configuradas no servidor.' };
  }

  const tokenResp = await params.fetchImpl(GOOGLE_TOKEN_URL, {
    method: 'POST',
    headers: {
      Accept: 'application/json',
      'Content-Type': 'application/x-www-form-urlencoded',
    },
    body: new URLSearchParams({
      grant_type: 'authorization_code',
      client_id: clientId,
      client_secret: clientSecret,
      code: params.code,
      code_verifier: params.codeVerifier,
      redirect_uri: getGoogleRedirectUri(params.config.appUrl),
    }),
  });

  const tokenData = await safeParseJson<GoogleTokenResponse>(tokenResp);
  if (!tokenResp.ok || !tokenData?.access_token) {
    console.error('[nutrivinculo-google-oauth] token_exchange_failed:', tokenData?.error || tokenResp.status);
    return {
      ok: false,
      status: 400,
      message: 'Não foi possível validar o retorno do Google. Tente entrar novamente.',
    };
  }

  const userInfoResp = await params.fetchImpl(GOOGLE_USERINFO_URL, {
    headers: {
      Authorization: `Bearer ${tokenData.access_token}`,
      Accept: 'application/json',
    },
  });
  const profile = await safeParseJson<GoogleUserInfo>(userInfoResp);
  if (!userInfoResp.ok || !profile?.sub || !profile.email || !profile.email_verified) {
    return {
      ok: false,
      status: 400,
      message: 'Sua conta Google precisa ter um e-mail verificado para acessar o NutriVínculo.',
    };
  }

  let user = params.auth.findByGoogleSub(profile.sub);
  let isNewUser = false;

  if (!user) {
    const byEmail = params.auth.findByEmail(profile.email);
    if (byEmail) {
      user = params.auth.linkGoogleAccount(byEmail.id, profile.sub, profile.picture ?? null);
    }
  }

  if (user) {
    if (user.status === 'suspended') {
      return {
        ok: false,
        status: 403,
        message: 'Esta conta está suspensa. Entre em contato com o suporte do NutriVínculo.',
      };
    }
    if (params.tenantSlug && user.subdomain !== params.tenantSlug) {
      return {
        ok: false,
        status: 403,
        message: `Esta conta Google pertence ao subdomínio "${user.subdomain}". Acesse o endereço da sua clínica.`,
      };
    }
  } else {
    if (!params.auth.getPlatformSettings(params.config.allowRegistration).allowRegistration) {
      return {
        ok: false,
        status: 403,
        message: 'O cadastro de novas contas está desativado neste servidor.',
      };
    }
    if (params.tenantSlug && params.auth.findBySubdomain(params.tenantSlug)) {
      return {
        ok: false,
        status: 403,
        message: `O subdomínio "${params.tenantSlug}" já pertence a outra clínica. Crie sua conta no endereço principal.`,
      };
    }

    user = params.auth.createGoogleUser({
      googleSub: profile.sub,
      name: profile.name || profile.email.split('@')[0] || 'Profissional',
      email: profile.email,
      avatarUrl: profile.picture ?? null,
      preferredSubdomain: params.tenantSlug,
    });
    isNewUser = true;
  }

  if (!user) {
    return { ok: false, status: 500, message: 'Não foi possível carregar os dados da conta.' };
  }

  if (isNewUser) {
    await params.userDbs.run(user.id, async (db) => {
      const settings = settingsRepository(db);
      const current = await settings.all();
      await settings.set('profile', { ...current.profile, name: user!.name });
      await settings.set('onboarding_done', true);
    });
  }

  const { token, expires } = params.auth.createSession(user.id, params.userAgent);
  return { ok: true, user, token, expires };
}

export function createGoogleAuthRouter(
  auth: AuthStore,
  userDbs: UserDatabases,
  config: ServerConfig,
  fetchImpl: FetchLike = fetch,
): Router {
  const router = Router();

  // 1a. Início nativo por redirecionamento 302 (navegação direta / Discloud / mobile):
  // usa SameSite=Lax first-party, imune a bloqueios de pop-up e bloqueadores de cookies de terceiros.
  router.get('/auth/google', (req: Request, res: Response) => {
    const { clientId, clientSecret } = getGoogleCredentials(config);
    const redirectUri = getGoogleRedirectUri(config.appUrl);
    if (!clientId || !clientSecret) {
      res.redirect(
        302,
        `/entrar?auth_error=${encodeURIComponent('O login com Google ainda não foi configurado neste servidor.')}`,
      );
      return;
    }

    const { state, nonce, codeChallenge } = createGoogleOAuthState(req.tenant?.slug ?? null, 'redirect');
    res.cookie(OAUTH_STATE_COOKIE, nonce, {
      ...stateCookieOptions(req, config, 'lax'),
      maxAge: 10 * 60 * 1000,
    });

    const url = buildGoogleAuthorizeUrl({
      clientId,
      redirectUri,
      state,
      codeChallenge,
    });
    console.info('[nutrivinculo-google-oauth] start_redirect');
    res.redirect(302, url);
  });

  // 1b. Gera URL de autorização para modo popup/iframe + PKCE S256 + handshakeNonce em memória.
  router.get('/api/auth/google/url', (req: Request, res: Response) => {
    const { clientId, clientSecret } = getGoogleCredentials(config);
    const redirectUri = getGoogleRedirectUri(config.appUrl);
    if (!clientId || !clientSecret) {
      res.status(503).json({
        error:
          'O login com Google ainda não foi configurado neste servidor. Defina GOOGLE_CLIENT_ID e GOOGLE_CLIENT_SECRET em Settings > Secrets.',
        redirectUri,
      });
      return;
    }

    const { state, nonce, codeChallenge } = createGoogleOAuthState(req.tenant?.slug ?? null, 'popup');
    res.cookie(OAUTH_STATE_COOKIE, nonce, {
      ...stateCookieOptions(req, config),
      maxAge: 10 * 60 * 1000,
    });

    const url = buildGoogleAuthorizeUrl({
      clientId,
      redirectUri,
      state,
      codeChallenge,
    });
    res.json({ url, redirectUri, state, handshakeNonce: nonce });
  });

  // 2. Callback OAuth do Google (registra com e sem barra final).
  router.get(['/auth/callback', '/auth/callback/'], async (req: Request, res: Response) => {
    const error = typeof req.query['error'] === 'string' ? req.query['error'] : undefined;
    const code = typeof req.query['code'] === 'string' ? req.query['code'] : undefined;
    const state = typeof req.query['state'] === 'string' ? req.query['state'] : undefined;
    const stateNonces = getAllCookieValues(req, OAUTH_STATE_COOKIE);
    const pendingInfo = peekGoogleOAuthState(state);
    const isRedirectFlow = pendingInfo?.mode === 'redirect';

    const appBaseUrl = getAppUrl(config.appUrl);
    const postLoginUrl = appBaseUrl;

    clearStateCookies(req, res, config);

    const respondError = (status: number, msg: string) => {
      if (state && pendingInfo?.mode === 'popup') {
        attachPendingCallbackError(state, msg);
      }
      if (isRedirectFlow) {
        res.redirect(302, `${appBaseUrl}/entrar?auth_error=${encodeURIComponent(msg)}`);
        return;
      }
      res.status(status).type('html').send(renderOAuthCallbackHtml(false, msg));
    };

    if (error) {
      const msg =
        error === 'access_denied'
          ? 'Acesso cancelado na conta Google.'
          : 'O Google recusou a autenticação. Tente novamente.';
      console.warn('[nutrivinculo-google-oauth] provider_error:', error);
      respondError(400, msg);
      return;
    }

    if (!code || !state) {
      respondError(400, 'Parâmetros de retorno do Google ausentes. Tente novamente.');
      return;
    }

    // No modo popup/iframe: se o navegador bloqueou/particionou o cookie, delega a conclusão ao opener/poll (que prova posse do handshakeNonce em memória).
    if (stateNonces.length === 0 && hasValidPendingState(state)) {
      if (isRedirectFlow) {
        console.warn('[nutrivinculo-google-oauth] redirect_missing_state_cookie');
        respondError(
          400,
          'Seu navegador não enviou o cookie de verificação do login. Verifique se cookies estão habilitados para este site e tente novamente.',
        );
        return;
      }
      attachPendingCallbackCode(state, code);
      console.info('[nutrivinculo-google-oauth] popup_handoff_pending');
      res
        .status(200)
        .type('html')
        .send(renderOAuthCallbackHtml(true, undefined, { type: 'OAUTH_AUTH_HANDOFF', code, state }));
      return;
    }

    const consumed = consumeGoogleOAuthState(state, stateNonces);
    if (!consumed) {
      console.warn('[nutrivinculo-google-oauth] state_validation_failed', {
        cookieCount: stateNonces.length,
      });
      respondError(400, 'Sessão de autenticação expirada ou inválida. Tente entrar novamente.');
      return;
    }

    try {
      const outcome = await exchangeGoogleCodeForSession({
        code,
        codeVerifier: consumed.codeVerifier,
        tenantSlug: consumed.tenantSlug,
        userAgent: req.get('user-agent'),
        auth,
        userDbs,
        config,
        fetchImpl,
      });

      if (!outcome.ok) {
        console.warn('[nutrivinculo-google-oauth] exchange_rejected:', outcome.status);
        respondError(outcome.status, outcome.message);
        return;
      }

      if (consumed.mode === 'redirect') {
        // Dupla garantia: grava o cookie HttpOnly SameSite=Lax (limpando qualquer cookie legado Partitioned)
        // E envia um código de troca de uso único (60s) no fragmento `#` (nunca enviado a proxies/logs),
        // que a SPA troca via POST first-party para garantir sessão mesmo em navegadores restritivos.
        setSessionCookie(req, res, outcome.token, outcome.expires, config, { sameSite: 'lax' });
        const exchangeCode = createOAuthExchangeCode(outcome.user.id, outcome.token, 'redirect');
        console.info('[nutrivinculo-google-oauth] login_ok_redirect');
        res.redirect(302, `${postLoginUrl}/#oauth_exchange=${encodeURIComponent(exchangeCode)}`);
        return;
      }

      setSessionCookie(req, res, outcome.token, outcome.expires, config, { sameSite: 'none' });
      const exchangeCode = createOAuthExchangeCode(outcome.user.id, outcome.token, 'popup');
      storeCompletedPopupExchange(state, consumed.nonceHash, exchangeCode);
      console.info('[nutrivinculo-google-oauth] login_ok_popup');
      res
        .status(200)
        .type('html')
        .send(renderOAuthCallbackHtml(true, undefined, { type: 'OAUTH_AUTH_SUCCESS', exchangeCode }, postLoginUrl));
    } catch (err) {
      console.error('[nutrivinculo-google-oauth] callback_error:', err);
      respondError(500, 'Erro ao concluir a autenticação com o Google.');
    }
  });

  // 3. Troca o código de uso único (60s) em requisição first-party (tanto no redirect quanto no iframe),
  // gravando o cookie HttpOnly não-particionado e devolvendo o token de sessão em memória.
  router.post('/api/auth/google/exchange', requireCsrfHeader, (req: Request, res: Response) => {
    const exchangeCode = typeof req.body?.exchangeCode === 'string' ? req.body.exchangeCode : '';
    const entry = consumeOAuthExchangeCode(exchangeCode);
    if (!entry) {
      res.status(400).json({ error: 'Código de sessão expirado. Tente entrar novamente.' });
      return;
    }
    const user = auth.getUser(entry.userId);
    if (!user) {
      res.status(404).json({ error: 'Conta não encontrada.' });
      return;
    }
    const expires = new Date(Date.now() + config.sessionDays * 86_400_000);
    setSessionCookie(req, res, entry.sessionToken, expires, config, {
      sameSite: entry.mode === 'redirect' ? 'lax' : 'none',
    });
    console.info(`[nutrivinculo-google-oauth] login_ok_exchange_${entry.mode}`);
    res.json({ user, sessionToken: entry.sessionToken });
  });

  // 4. Conclui o OAuth quando o navegador bloqueou o cookie oauth_state_nonce no iframe (prova posse do handshakeNonce em memória).
  router.post('/api/auth/google/complete', requireCsrfHeader, async (req: Request, res: Response) => {
    const code = typeof req.body?.code === 'string' ? req.body.code : '';
    const state = typeof req.body?.state === 'string' ? req.body.state : '';
    const handshakeNonce = typeof req.body?.handshakeNonce === 'string' ? req.body.handshakeNonce : '';

    const consumed = consumeGoogleOAuthState(state, handshakeNonce);
    if (!code || !consumed) {
      res.status(400).json({ error: 'Sessão de autenticação expirada ou inválida. Tente entrar novamente.' });
      return;
    }

    try {
      const outcome = await exchangeGoogleCodeForSession({
        code,
        codeVerifier: consumed.codeVerifier,
        tenantSlug: consumed.tenantSlug,
        userAgent: req.get('user-agent'),
        auth,
        userDbs,
        config,
        fetchImpl,
      });

      if (!outcome.ok) {
        res.status(outcome.status).json({ error: outcome.message });
        return;
      }

      setSessionCookie(req, res, outcome.token, outcome.expires, config, { sameSite: 'none' });
      console.info('[nutrivinculo-google-oauth] login_ok_complete');
      res.json({ user: outcome.user, sessionToken: outcome.token });
    } catch (err) {
      console.error('[nutrivinculo-google-oauth] complete_error:', err);
      res.status(500).json({ error: 'Erro ao concluir a autenticação com o Google.' });
    }
  });

  // 5. Polling autenticado pelo `handshakeNonce` em memória: garante login no iframe mesmo se `window.opener` for cortado no mobile.
  router.post('/api/auth/google/poll', requireCsrfHeader, async (req: Request, res: Response) => {
    const state = typeof req.body?.state === 'string' ? req.body.state : '';
    const handshakeNonce = typeof req.body?.handshakeNonce === 'string' ? req.body.handshakeNonce : '';

    const poll = pollGoogleOAuthState(state, handshakeNonce);
    if (poll.status === 'pending') {
      res.json({ status: 'pending' });
      return;
    }
    if (poll.status === 'invalid') {
      res.status(400).json({ status: 'error', error: 'Sessão de autenticação expirada. Tente entrar novamente.' });
      return;
    }
    if (poll.status === 'error') {
      res.status(400).json({ status: 'error', error: poll.error });
      return;
    }

    if (poll.status === 'exchange') {
      const entry = consumeOAuthExchangeCode(poll.exchangeCode);
      if (!entry) {
        res.status(400).json({ status: 'error', error: 'Código de sessão expirado. Tente entrar novamente.' });
        return;
      }
      const user = auth.getUser(entry.userId);
      if (!user) {
        res.status(404).json({ status: 'error', error: 'Conta não encontrada.' });
        return;
      }
      const expires = new Date(Date.now() + config.sessionDays * 86_400_000);
      setSessionCookie(req, res, entry.sessionToken, expires, config, { sameSite: 'none' });
      console.info('[nutrivinculo-google-oauth] login_ok_poll_exchange');
      res.json({ status: 'authenticated', user, sessionToken: entry.sessionToken });
      return;
    }

    try {
      const outcome = await exchangeGoogleCodeForSession({
        code: poll.code,
        codeVerifier: poll.codeVerifier,
        tenantSlug: poll.tenantSlug,
        userAgent: req.get('user-agent'),
        auth,
        userDbs,
        config,
        fetchImpl,
      });

      if (!outcome.ok) {
        res.status(outcome.status).json({ status: 'error', error: outcome.message });
        return;
      }

      setSessionCookie(req, res, outcome.token, outcome.expires, config, { sameSite: 'none' });
      console.info('[nutrivinculo-google-oauth] login_ok_poll_code');
      res.json({ status: 'authenticated', user: outcome.user, sessionToken: outcome.token });
    } catch (err) {
      console.error('[nutrivinculo-google-oauth] poll_error:', err);
      res.status(500).json({ status: 'error', error: 'Erro ao concluir a autenticação com o Google.' });
    }
  });

  return router;
}
