import { describe, expect, it } from 'vitest';
import {
  buildGoogleAuthorizeUrl,
  consumeGoogleOAuthState,
  consumeOAuthExchangeCode,
  createGoogleOAuthState,
  createOAuthExchangeCode,
  createPkceChallenge,
  getGoogleRedirectUri,
  hasValidPendingState,
  renderOAuthCallbackHtml,
} from './googleOAuth';

describe('Google OAuth helpers', () => {
  it('enforces single-use state bound to browser nonce and preserves PKCE verifier', () => {
    const { state, nonce, codeChallenge } = createGoogleOAuthState('clinica-raiz');
    expect(hasValidPendingState(state)).toBe(true);

    // Wrong nonce fails and consumes state so replay is impossible.
    const wrong = createGoogleOAuthState('clinica-raiz');
    expect(consumeGoogleOAuthState(wrong.state, 'wrong-nonce')).toBeNull();
    expect(hasValidPendingState(wrong.state)).toBe(false);
    expect(consumeGoogleOAuthState(wrong.state, wrong.nonce)).toBeNull();

    // Valid state + nonce succeeds once and returns matching PKCE verifier.
    const consumed = consumeGoogleOAuthState(state, nonce);
    expect(consumed).not.toBeNull();
    expect(consumed!.tenantSlug).toBe('clinica-raiz');
    expect(createPkceChallenge(consumed!.codeVerifier)).toBe(codeChallenge);
    expect(hasValidPendingState(state)).toBe(false);

    // Second use of same state fails.
    expect(consumeGoogleOAuthState(state, nonce)).toBeNull();
  });

  it('mints single-use exchange codes for iframe handoff', () => {
    const code = createOAuthExchangeCode('user-1', 'session-token-abc');
    const first = consumeOAuthExchangeCode(code);
    expect(first).not.toBeNull();
    expect(first!.userId).toBe('user-1');
    expect(first!.sessionToken).toBe('session-token-abc');

    // Replay must fail.
    expect(consumeOAuthExchangeCode(code)).toBeNull();
    expect(consumeOAuthExchangeCode('nonexistent')).toBeNull();
  });

  it('builds Google authorize URL with S256 PKCE and APP_URL redirect_uri', () => {
    const redirectUri = getGoogleRedirectUri('https://example.run.app/');
    expect(redirectUri).toBe('https://example.run.app/auth/callback');

    const url = new URL(
      buildGoogleAuthorizeUrl({
        clientId: 'test-client-id',
        redirectUri,
        state: 'abc123',
        codeChallenge: 'chal456',
      }),
    );
    expect(url.origin).toBe('https://accounts.google.com');
    expect(url.searchParams.get('client_id')).toBe('test-client-id');
    expect(url.searchParams.get('redirect_uri')).toBe('https://example.run.app/auth/callback');
    expect(url.searchParams.get('code_challenge')).toBe('chal456');
    expect(url.searchParams.get('code_challenge_method')).toBe('S256');
  });

  it('escapes HTML script tags inside callback error messages and preserves error in redirect URL', () => {
    const html = renderOAuthCallbackHtml(false, '</script><script>alert(1)</script>');
    expect(html).not.toContain('</script><script>alert(1)');
    expect(html).toContain('\\u003c/script>');
    expect(html).toContain('/entrar?auth_error=');
  });

  it('renders OAUTH_AUTH_HANDOFF payload with friendly confirmation when opener is severed', () => {
    const html = renderOAuthCallbackHtml(true, undefined, {
      type: 'OAUTH_AUTH_HANDOFF',
      code: 'google-code-123',
      state: 'state-xyz',
    });
    expect(html).toContain('OAUTH_AUTH_HANDOFF');
    expect(html).toContain('google-code-123');
    expect(html).toContain('Autenticação Google recebida');
  });
});
