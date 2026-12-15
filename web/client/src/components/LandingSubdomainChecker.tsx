import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { api } from '../lib/api';
import { normalizeRootDomain, normalizeSlugClient } from '../lib/tenantContext';

interface LandingSubdomainCheckerProps {
  baseDomain: string | null;
}

export function LandingSubdomainChecker({ baseDomain }: LandingSubdomainCheckerProps) {
  const navigate = useNavigate();
  const [slug, setSlug] = useState('clinica-raiz');
  const [status, setStatus] = useState<{
    checking: boolean;
    available: boolean | null;
    error: string | null;
  }>({ checking: false, available: null, error: null });

  const suffix = `.${normalizeRootDomain(baseDomain)}`;

  useEffect(() => {
    const clean = slug.trim().toLowerCase();
    if (!clean) {
      setStatus({ checking: false, available: null, error: null });
      return;
    }
    if (clean.length < 3) {
      setStatus({ checking: false, available: false, error: 'Use ao menos 3 caracteres.' });
      return;
    }
    let cancelled = false;
    setStatus({ checking: true, available: null, error: null });
    const timer = window.setTimeout(async () => {
      try {
        const res = await api.checkSubdomain(clean);
        if (!cancelled) {
          setStatus({ checking: false, available: res.available, error: res.error });
        }
      } catch {
        if (!cancelled) {
          setStatus({ checking: false, available: null, error: null });
        }
      }
    }, 320);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [slug]);

  const handleReserve = () => {
    const clean = slug.trim().toLowerCase();
    const qs = new URLSearchParams({ modo: 'cadastro' });
    if (clean.length >= 3 && status.available !== false) {
      qs.set('subdominio', clean);
    }
    navigate(`/entrar?${qs.toString()}`);
  };

  return (
    <div className="lp-subdomain-widget">
      <label htmlFor="lp-subdomain-input" className="lp-subdomain-label">
        Teste o endereço da sua clínica agora
      </label>
      <div className="lp-subdomain-field">
        <input
          id="lp-subdomain-input"
          type="text"
          value={slug}
          maxLength={40}
          onChange={(e) => setSlug(normalizeSlugClient(e.target.value))}
          placeholder="sua-clinica"
          className="lp-subdomain-input"
          aria-describedby="lp-subdomain-feedback"
        />
        <span className="lp-subdomain-suffix" title={suffix}>
          {suffix}
        </span>
      </div>
      <div id="lp-subdomain-feedback" className="lp-subdomain-feedback" aria-live="polite">
        {status.checking
          ? 'Verificando disponibilidade…'
          : status.available === true
            ? `Disponível: ${slug}${suffix}`
            : status.error
              ? status.error
              : 'Cada profissional recebe banco SQLite próprio e isolado.'}
      </div>
      <button
        type="button"
        className="lp-btn lp-btn-light"
        onClick={handleReserve}
        disabled={status.available === false}
      >
        Reservar este endereço
      </button>
    </div>
  );
}
