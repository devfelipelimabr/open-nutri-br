import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { api, ApiError, setMemorySessionToken } from '../lib/api';
import { useAuth } from '../lib/auth';
import {
  clearPreviewTenantSlug,
  formatSubdomainLabel,
  isTrustedOAuthOrigin,
  normalizeRootDomain,
  normalizeSlugClient,
} from '../lib/tenantContext';

function isRunningInIframe(): boolean {
  try {
    return window.self !== window.top;
  } catch {
    return true;
  }
}

function GoogleMark() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true">
      <path
        fill="#4285F4"
        d="M23.49 12.27c0-.79-.07-1.54-.2-2.27H12v4.51h6.47c-.29 1.48-1.14 2.73-2.4 3.58v3h3.86c2.26-2.09 3.56-5.17 3.56-8.82z"
      />
      <path
        fill="#34A853"
        d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.86-3c-1.08.72-2.45 1.16-4.07 1.16-3.13 0-5.78-2.11-6.73-4.96H1.29v3.09C3.26 21.3 7.31 24 12 24z"
      />
      <path
        fill="#FBBC05"
        d="M5.27 14.29A7.28 7.28 0 0 1 4.89 12c0-.79.14-1.56.38-2.29V6.62H1.29A11.99 11.99 0 0 0 0 12c0 1.94.46 3.77 1.29 5.38l3.98-3.09z"
      />
      <path
        fill="#EA4335"
        d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.98 3.09c.95-2.85 3.6-4.96 6.73-4.96z"
      />
    </svg>
  );
}

export function AuthPage() {
  const { login, register, refresh, allowRegistration, tenant, baseDomain } = useAuth();
  const navigate = useNavigate();

  const [mode, setMode] = useState<'login' | 'register'>(() => {
    if (typeof window === 'undefined') return 'login';
    return new URLSearchParams(window.location.search).get('modo') === 'cadastro' ? 'register' : 'login';
  });
  const [name, setName] = useState('');
  const [clinicName, setClinicName] = useState('');
  const [subdomain, setSubdomain] = useState(() => {
    if (typeof window === 'undefined') return '';
    const preset = new URLSearchParams(window.location.search).get('subdominio');
    return preset ? normalizeSlugClient(preset) : '';
  });
  const [subdomainTouched, setSubdomainTouched] = useState(() => {
    if (typeof window === 'undefined') return false;
    return Boolean(new URLSearchParams(window.location.search).get('subdominio'));
  });
  const [slugStatus, setSlugStatus] = useState<{
    checking: boolean;
    available: boolean | null;
    error: string | null;
  }>({ checking: false, available: null, error: null });

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [acceptedPrivacy, setAcceptedPrivacy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [googleConnecting, setGoogleConnecting] = useState(false);

  const popupRef = useRef<Window | null>(null);
  const pollTimerRef = useRef<number | null>(null);
  const handshakeNonceRef = useRef<string | null>(null);
  const oauthStateRef = useRef<string | null>(null);
  const completingRef = useRef(false);

  const stopPolling = () => {
    if (pollTimerRef.current !== null) {
      window.clearInterval(pollTimerRef.current);
      pollTimerRef.current = null;
    }
  };

  const resetGoogleFlow = () => {
    stopPolling();
    popupRef.current = null;
    handshakeNonceRef.current = null;
    oauthStateRef.current = null;
    completingRef.current = false;
  };

  // Exibe erros retornados pelo callback OAuth quando o login acontece por redirecionamento direto.
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const authError = params.get('auth_error');
    if (authError) {
      setError(authError);
      params.delete('auth_error');
      const nextSearch = params.toString();
      const nextUrl = `${window.location.pathname}${nextSearch ? `?${nextSearch}` : ''}${window.location.hash}`;
      window.history.replaceState({}, '', nextUrl);
    }
  }, []);

  // Auto-sugere subdomínio com base no nome da clínica ou profissional enquanto o campo não foi editado manualmente.
  useEffect(() => {
    if (mode !== 'register' || subdomainTouched) return;
    const seed = clinicName.trim() || name.trim();
    setSubdomain(seed ? normalizeSlugClient(seed).replace(/-+$/, '') : '');
  }, [clinicName, name, mode, subdomainTouched]);

  // Verifica disponibilidade do subdomínio com debounce.
  useEffect(() => {
    if (mode !== 'register') return;
    const clean = subdomain.trim().toLowerCase();
    if (!clean) {
      setSlugStatus({ checking: false, available: null, error: null });
      return;
    }
    let cancelled = false;
    setSlugStatus({ checking: true, available: null, error: null });
    const timer = window.setTimeout(async () => {
      try {
        const res = await api.checkSubdomain(clean);
        if (!cancelled) {
          setSlugStatus({ checking: false, available: res.available, error: res.error });
        }
      } catch {
        if (!cancelled) {
          setSlugStatus({ checking: false, available: null, error: null });
        }
      }
    }, 300);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [subdomain, mode]);

  // Escuta retorno do popup do Google OAuth validando origem exata (canal instantâneo, complementado pelo polling).
  useEffect(() => {
    const handleMessage = async (event: MessageEvent) => {
      if (!isTrustedOAuthOrigin(event.origin)) return;
      if (completingRef.current) return;
      if (popupRef.current && event.source && event.source !== popupRef.current) return;

      const msgType = event.data?.type;
      if (msgType === 'OAUTH_AUTH_SUCCESS') {
        completingRef.current = true;
        stopPolling();
        setError(null);
        try {
          if (typeof event.data.exchangeCode === 'string' && event.data.exchangeCode) {
            const exchanged = await api.googleExchange(event.data.exchangeCode);
            setMemorySessionToken(exchanged.sessionToken);
          }
          await refresh();
          resetGoogleFlow();
          setGoogleConnecting(false);
          navigate('/', { replace: true });
        } catch (err) {
          resetGoogleFlow();
          setGoogleConnecting(false);
          setError(err instanceof ApiError ? err.message : 'Não foi possível concluir a sessão com o Google.');
        }
      } else if (msgType === 'OAUTH_AUTH_HANDOFF') {
        const handshakeNonce = handshakeNonceRef.current ?? '';
        if (!handshakeNonce) return;
        completingRef.current = true;
        stopPolling();
        setError(null);
        try {
          const completed = await api.googleComplete({
            code: typeof event.data.code === 'string' ? event.data.code : '',
            state: typeof event.data.state === 'string' ? event.data.state : '',
            handshakeNonce,
          });
          setMemorySessionToken(completed.sessionToken);
          await refresh();
          resetGoogleFlow();
          setGoogleConnecting(false);
          navigate('/', { replace: true });
        } catch (err) {
          resetGoogleFlow();
          setGoogleConnecting(false);
          setError(err instanceof ApiError ? err.message : 'Não foi possível concluir a autenticação com o Google.');
        }
      } else if (msgType === 'OAUTH_AUTH_ERROR') {
        resetGoogleFlow();
        setGoogleConnecting(false);
        setError(typeof event.data.error === 'string' ? event.data.error : 'Falha na autenticação com o Google.');
      }
    };
    window.addEventListener('message', handleMessage);
    return () => {
      window.removeEventListener('message', handleMessage);
      stopPolling();
    };
  }, [navigate, refresh]);

  const handleGoogleLogin = async () => {
    setError(null);
    setGoogleConnecting(true);

    // Em navegação normal (ex.: Discloud no celular ou desktop), redireciona diretamente ao servidor (/auth/google):
    // fluxo 100% first-party com SameSite=Lax e redirect 302 nativo, imune a bloqueadores de pop-up e de cookies de 3º.
    if (!isRunningInIframe()) {
      const startPath = tenant?.slug ? `/auth/google?tenant=${encodeURIComponent(tenant.slug)}` : '/auth/google';
      window.location.assign(startPath);
      return;
    }

    // Dentro de um iframe (como o Preview), abre o popup SINCRONAMENTE no clique do usuário
    // antes do `await`, evitando que Chrome/Safari mobile bloqueiem a janela.
    const popup = window.open('about:blank', 'nutrivinculo_google_auth', 'width=560,height=680');
    if (!popup) {
      setGoogleConnecting(false);
      setError('Permita pop-ups neste navegador para entrar com sua conta Google.');
      return;
    }

    try {
      const { url, state, handshakeNonce } = await api.googleAuthUrl();
      oauthStateRef.current = state;
      handshakeNonceRef.current = handshakeNonce;
      popupRef.current = popup;
      completingRef.current = false;
      popup.location.href = url;

      stopPolling();
      let closedTicks = 0;
      const startedAt = Date.now();

      pollTimerRef.current = window.setInterval(async () => {
        if (completingRef.current) return;
        const activeState = oauthStateRef.current;
        const activeNonce = handshakeNonceRef.current;
        if (!activeState || !activeNonce) {
          stopPolling();
          return;
        }

        // Timeout de segurança (3 minutos).
        if (Date.now() - startedAt > 180_000) {
          resetGoogleFlow();
          setGoogleConnecting(false);
          setError('Tempo esgotado aguardando o retorno do Google. Tente entrar novamente.');
          return;
        }

        try {
          const poll = await api.googlePoll({ state: activeState, handshakeNonce: activeNonce });
          if (completingRef.current) return;

          if (poll.status === 'authenticated') {
            completingRef.current = true;
            setMemorySessionToken(poll.sessionToken);
            try {
              if (!popup.closed) popup.close();
            } catch {
              // Ignora se o navegador impedir fechar a aba.
            }
            await refresh();
            resetGoogleFlow();
            setGoogleConnecting(false);
            navigate('/', { replace: true });
            return;
          }

          if (poll.status === 'error') {
            resetGoogleFlow();
            setGoogleConnecting(false);
            setError(poll.error);
            return;
          }
        } catch (err) {
          if (completingRef.current) return;
          if (err instanceof ApiError && err.status === 400) {
            resetGoogleFlow();
            setGoogleConnecting(false);
            setError(err.message);
            return;
          }
        }

        // Se o usuário fechou o popup manualmente e após ~6s o servidor ainda está pendente, libera o botão.
        if (popup.closed) {
          closedTicks += 1;
          if (closedTicks >= 5) {
            resetGoogleFlow();
            setGoogleConnecting(false);
          }
        }
      }, 1200);
    } catch (err) {
      try {
        popup.close();
      } catch {
        // Ignora caso o navegador impeça o fechamento.
      }
      resetGoogleFlow();
      setGoogleConnecting(false);
      setError(err instanceof ApiError ? err.message : 'Não foi possível iniciar o login com o Google.');
    }
  };

  const onSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    if (mode === 'register' && !acceptedPrivacy) {
      setError('Para criar sua conta, confirme a leitura da Política de Privacidade (LGPD) e dos Termos de Uso.');
      return;
    }
    setSubmitting(true);
    try {
      if (mode === 'register') {
        await register({
          name,
          email,
          password,
          clinicName: clinicName.trim() || undefined,
          subdomain: subdomain.trim() || undefined,
          acceptedPrivacy: true,
        });
      } else {
        await login(email, password);
      }
      navigate('/', { replace: true });
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Não foi possível concluir. Tente novamente.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleLeaveTenantPreview = () => {
    clearPreviewTenantSlug();
    window.location.href = '/entrar';
  };

  const suffixDomain = `.${normalizeRootDomain(baseDomain)}`;
  const tenantTitle = tenant?.found ? tenant.clinic_name || tenant.owner_name || 'NutriVínculo' : 'NutriVínculo';

  return (
    <div className="auth-page">
      <div className="auth-card">
        <div className="auth-brand-row">
          <div className="brand-mark" style={{ width: 44, height: 44, fontSize: 18 }}>
            NV
          </div>
          <div style={{ minWidth: 0 }}>
            <h1 style={{ margin: 0, fontSize: 21, fontWeight: 900, lineHeight: 1.15 }}>{tenantTitle}</h1>
            <div className="muted small">
              {tenant?.found ? 'Ambiente exclusivo · NutriVínculo' : 'Ferramentas clínicas para nutricionistas'}
            </div>
          </div>
        </div>

        {tenant && (
          <div style={{ marginBottom: 16 }} className="stack">
            {tenant.found ? (
              <div className="row-between" style={{ gap: 8 }}>
                <span className="tenant-pill" title={formatSubdomainLabel(tenant.slug, baseDomain)}>
                  {formatSubdomainLabel(tenant.slug, baseDomain)}
                </span>
                {tenant.source !== 'host' && (
                  <button type="button" className="btn btn-outline btn-sm" onClick={handleLeaveTenantPreview}>
                    Portal principal
                  </button>
                )}
              </div>
            ) : (
              <div className="callout callout-warning" style={{ flexDirection: 'column', gap: 8 }}>
                <span>
                  O subdomínio <strong>{tenant.slug}</strong> ainda não está cadastrado.
                </span>
                {tenant.source !== 'host' && (
                  <button type="button" className="btn btn-outline btn-sm" onClick={handleLeaveTenantPreview}>
                    Voltar ao portal principal
                  </button>
                )}
              </div>
            )}
          </div>
        )}

        {allowRegistration && !tenant?.found && (
          <div className="tabs" style={{ marginBottom: 16 }}>
            <button
              type="button"
              className={`tab ${mode === 'login' ? 'active' : ''}`}
              onClick={() => {
                setMode('login');
                setError(null);
              }}
            >
              Entrar
            </button>
            <button
              type="button"
              className={`tab ${mode === 'register' ? 'active' : ''}`}
              onClick={() => {
                setMode('register');
                setError(null);
              }}
            >
              Criar conta
            </button>
          </div>
        )}

        <button
          type="button"
          className="btn-google"
          onClick={handleGoogleLogin}
          disabled={googleConnecting || submitting}
        >
          <GoogleMark />
          <span>{googleConnecting ? 'Conectando ao Google…' : 'Continuar com Google'}</span>
        </button>

        <div className="auth-divider">ou continue com e-mail</div>

        <form onSubmit={onSubmit} className="stack">
          {mode === 'register' && (
            <>
              <div className="field">
                <label htmlFor="auth-name">Nome completo</label>
                <input
                  id="auth-name"
                  className="input"
                  type="text"
                  required
                  minLength={2}
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="Ex.: Dra. Ana Silva"
                />
              </div>

              <div className="field">
                <label htmlFor="auth-clinic">Clínica ou consultório (opcional)</label>
                <input
                  id="auth-clinic"
                  className="input"
                  type="text"
                  maxLength={80}
                  value={clinicName}
                  onChange={(e) => setClinicName(e.target.value)}
                  placeholder="Ex.: Clínica Raiz Nutrição"
                />
              </div>

              <div className="field">
                <label htmlFor="auth-subdomain">Subdomínio exclusivo</label>
                <div className="subdomain-group">
                  <input
                    id="auth-subdomain"
                    className="input"
                    type="text"
                    minLength={3}
                    maxLength={40}
                    value={subdomain}
                    onChange={(e) => {
                      setSubdomainTouched(true);
                      setSubdomain(normalizeSlugClient(e.target.value));
                    }}
                    placeholder="sua-clinica"
                    aria-describedby="auth-subdomain-hint"
                  />
                  <span className="subdomain-suffix">{suffixDomain}</span>
                </div>
                <div id="auth-subdomain-hint" className="small" style={{ minHeight: 18 }}>
                  {slugStatus.checking ? (
                    <span className="muted">Verificando disponibilidade…</span>
                  ) : slugStatus.available === true ? (
                    <span style={{ color: 'var(--success)', fontWeight: 700 }}>
                      Subdomínio disponível: {subdomain}
                      {suffixDomain}
                    </span>
                  ) : slugStatus.error ? (
                    <span style={{ color: 'var(--danger)', fontWeight: 700 }}>{slugStatus.error}</span>
                  ) : (
                    <span className="subtle">Cada clínica recebe um endereço exclusivo e banco isolado.</span>
                  )}
                </div>
              </div>
            </>
          )}

          <div className="field">
            <label htmlFor="auth-email">E-mail</label>
            <input
              id="auth-email"
              className="input"
              type="email"
              required
              autoComplete="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="voce@consultorio.com.br"
            />
          </div>

          <div className="field">
            <label htmlFor="auth-password">Senha</label>
            <input
              id="auth-password"
              className="input"
              type="password"
              required
              minLength={mode === 'register' ? 8 : 1}
              autoComplete={mode === 'register' ? 'new-password' : 'current-password'}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder={mode === 'register' ? 'Mínimo 8 caracteres' : 'Sua senha'}
            />
          </div>

          {mode === 'register' && (
            <label className="lgpd-consent-check" htmlFor="auth-accept-privacy">
              <input
                id="auth-accept-privacy"
                type="checkbox"
                checked={acceptedPrivacy}
                onChange={(e) => setAcceptedPrivacy(e.target.checked)}
                required
              />
              <span>
                Li e aceito a{' '}
                <Link to="/privacidade" target="_blank" rel="noreferrer">
                  Política de Privacidade (LGPD)
                </Link>{' '}
                e os{' '}
                <Link to="/termos" target="_blank" rel="noreferrer">
                  Termos de Uso e Acordo de Tratamento de Dados (DPA)
                </Link>
                .
              </span>
            </label>
          )}

          {error && (
            <div className="callout callout-danger" role="alert">
              {error}
            </div>
          )}

          <button
            type="submit"
            className="btn btn-primary"
            disabled={submitting || googleConnecting || (mode === 'register' && slugStatus.available === false)}
            style={{ marginTop: 4 }}
          >
            {submitting ? 'Aguarde…' : mode === 'register' ? 'Criar minha conta' : 'Entrar'}
          </button>
        </form>

        <p className="subtle small" style={{ marginTop: 18, marginBottom: 0 }}>
          Cada profissional tem um subdomínio exclusivo e banco SQLite isolado no servidor. Ao continuar, aplicam-se a{' '}
          <Link to="/privacidade">Política de Privacidade (LGPD)</Link> e os{' '}
          <Link to="/termos">Termos de Uso (DPA)</Link>.
        </p>

        {!tenant && (
          <div style={{ marginTop: 14, textAlign: 'center' }}>
            <Link to="/" className="small" style={{ fontWeight: 700 }}>
              ← Voltar para a página inicial
            </Link>
          </div>
        )}
      </div>
    </div>
  );
}
