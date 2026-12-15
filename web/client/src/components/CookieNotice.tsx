import { useQuery } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { api, ApiError } from '../lib/api';
import { useAuth } from '../lib/auth';
import { Modal, toast } from './ui';

const COOKIE_STORAGE_KEY = 'nutrivinculo_cookie_notice_v1';
const OPEN_PREFS_EVENT = 'nutrivinculo:open-cookie-prefs';

export function openCookiePreferences(): void {
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent(OPEN_PREFS_EVENT));
  }
}

function readCookieAck(): boolean {
  try {
    return window.localStorage.getItem(COOKIE_STORAGE_KEY) !== null;
  } catch {
    return false;
  }
}

function saveCookieAck(): void {
  try {
    window.localStorage.setItem(
      COOKIE_STORAGE_KEY,
      JSON.stringify({ acknowledgedAt: new Date().toISOString(), necessaryOnly: true }),
    );
  } catch {
    // Ignora caso localStorage esteja bloqueado em navegação privada restrita.
  }
}

export function CookieNotice() {
  const [acked, setAcked] = useState<boolean>(() => (typeof window === 'undefined' ? true : readCookieAck()));
  const [prefsOpen, setPrefsOpen] = useState(false);

  const policyQuery = useQuery({
    queryKey: ['lgpd', 'policy-info'],
    queryFn: api.lgpdPolicyInfo,
    enabled: prefsOpen,
    staleTime: 5 * 60_000,
  });

  useEffect(() => {
    const onOpen = () => setPrefsOpen(true);
    window.addEventListener(OPEN_PREFS_EVENT, onOpen);
    return () => window.removeEventListener(OPEN_PREFS_EVENT, onOpen);
  }, []);

  const handleAck = () => {
    saveCookieAck();
    setAcked(true);
    setPrefsOpen(false);
  };

  return (
    <>
      {!acked && (
        <aside className="cookie-bar" role="region" aria-label="Aviso de privacidade e cookies">
          <div className="cookie-bar-copy">
            <strong>Privacidade e cookies (LGPD):</strong> usamos apenas cookies estritamente necessários para manter
            sua sessão segura, sem rastreadores ou anúncios.{' '}
            <Link to="/privacidade" className="cookie-bar-link">
              Política de Privacidade
            </Link>
          </div>
          <div className="cookie-bar-actions">
            <button type="button" className="btn btn-outline btn-sm" onClick={() => setPrefsOpen(true)}>
              Detalhes
            </button>
            <button type="button" className="btn btn-primary btn-sm" onClick={handleAck}>
              Entendi
            </button>
          </div>
        </aside>
      )}

      <Modal open={prefsOpen} onClose={() => setPrefsOpen(false)} title="Preferências de cookies e armazenamento">
        <div className="stack">
          <p className="small muted" style={{ margin: 0 }}>
            Em conformidade com a LGPD e as diretrizes da ANPD, o NutriVínculo adota o princípio da minimização: não
            ativamos cookies de marketing, analytics comportamental ou rastreamento de terceiros.
          </p>

          <div className="lgpd-cookie-card">
            <div className="row-between">
              <div>
                <strong>Cookies estritamente necessários</strong>
                <div className="small muted">Autenticação segura (HttpOnly), proteção CSRF e tema visual.</div>
              </div>
              <span className="lgpd-status-text lgpd-status-ok">Sempre ativos</span>
            </div>
          </div>

          <div className="lgpd-cookie-card">
            <div className="row-between">
              <div>
                <strong>Cookies de publicidade e rastreamento</strong>
                <div className="small muted">Não utilizados em nenhuma página da plataforma.</div>
              </div>
              <span className="lgpd-status-text muted">Desativados</span>
            </div>
          </div>

          {policyQuery.data && (
            <div className="stack" style={{ gap: 6 }}>
              <div className="small" style={{ fontWeight: 800 }}>
                Inventário técnico transparente
              </div>
              {policyQuery.data.cookiePolicy.items.map((item) => (
                <div key={item.name} className="lgpd-cookie-item">
                  <div className="row-between" style={{ gap: 8 }}>
                    <code className="small">{item.name}</code>
                    <span className="small subtle">{item.duration}</span>
                  </div>
                  <div className="small muted">{item.purpose}</div>
                </div>
              ))}
            </div>
          )}

          <div className="row-between" style={{ marginTop: 6 }}>
            <Link to="/privacidade" className="small" onClick={() => setPrefsOpen(false)}>
              Ler Política completa →
            </Link>
            <button type="button" className="btn btn-primary btn-sm" onClick={handleAck}>
              Confirmar e fechar
            </button>
          </div>
        </div>
      </Modal>
    </>
  );
}

/** Faixa exibida dentro do painel apenas quando a conta ainda não registrou aceite da versão atual da Política/DPA. */
export function LegalAcceptanceBanner() {
  const { user, lgpd, refresh } = useAuth();
  const [saving, setSaving] = useState(false);

  if (!user || !lgpd?.needsLegalAcceptance) return null;

  const handleAccept = async () => {
    setSaving(true);
    try {
      await api.lgpdAcceptTerms();
      await refresh();
      toast.show('Aceite da Política de Privacidade e DPA registrado.');
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : 'Não foi possível registrar o aceite agora.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="lgpd-reaccept-banner" role="region" aria-label="Atualização de privacidade LGPD">
      <div className="lgpd-reaccept-copy">
        <strong>Adequação LGPD ({lgpd.privacyPolicyVersion}):</strong> registre sua ciência da{' '}
        <Link to="/privacidade">Política de Privacidade</Link> e do{' '}
        <Link to="/termos">Acordo de Tratamento de Dados (DPA)</Link> para manter a trilha legal do consultório em dia.
      </div>
      <button type="button" className="btn btn-primary btn-sm" onClick={handleAccept} disabled={saving}>
        {saving ? 'Registrando…' : 'Registrar ciência e aceitar'}
      </button>
    </div>
  );
}
