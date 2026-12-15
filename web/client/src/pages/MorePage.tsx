import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useState, type FormEvent } from 'react';
import {
  IoBookOutline,
  IoCheckboxOutline,
  IoChevronForward,
  IoCloudDownloadOutline,
  IoLogOutOutline,
  IoNutritionOutline,
  IoRestaurantOutline,
  IoShieldCheckmarkOutline,
} from 'react-icons/io5';
import { Link, useNavigate } from 'react-router-dom';
import changelog from '@mobile/data/changelog.json';
import licenses from '@mobile/data/licenses.json';
import type { ThemePreference } from '@mobile/data/repositories/settings';
import { CATALOG } from '@mobile/domain/catalog';
import { AUDIT_STATUS_LABELS } from '@mobile/domain/methodAudit';
import { formatDateTime } from '@mobile/lib/format';
import { PWAInstallButton } from '../components/PWAControls';
import { toast } from '../components/ui';
import { api, ApiError } from '../lib/api';
import { useAuth, useSettings } from '../lib/auth';
import {
  clearPreviewTenantSlug,
  DEFAULT_ROOT_DOMAIN,
  getTenantShareUrl,
  normalizeSlugClient,
} from '../lib/tenantContext';
import { useTheme } from '../lib/theme';

type Section = 'perfil' | 'seguranca' | 'referencias' | 'sobre';

export function MorePage() {
  const { user, baseDomain, logout, refresh } = useAuth();
  const { data: settingsData } = useSettings();
  const { preference, setPreference } = useTheme();
  const qc = useQueryClient();
  const navigate = useNavigate();

  const [section, setSection] = useState<Section>('perfil');

  // Tenant / subdomain form
  const [clinicName, setClinicName] = useState('');
  const [subdomain, setSubdomain] = useState('');
  const [slugCheck, setSlugCheck] = useState<{
    checking: boolean;
    available: boolean | null;
    error: string | null;
  }>({ checking: false, available: null, error: null });

  // Profile form
  const [name, setName] = useState('');
  const [crnNumber, setCrnNumber] = useState('');
  const [crnState, setCrnState] = useState('');
  const [specialty, setSpecialty] = useState('');

  useEffect(() => {
    const p = settingsData?.settings.profile;
    if (p) {
      setName(p.name || user?.name || '');
      setCrnNumber(p.crn_number || '');
      setCrnState(p.crn_state || '');
      setSpecialty(p.specialty || '');
    }
    if (user) {
      setClinicName(user.clinic_name || '');
      setSubdomain(user.subdomain || '');
    }
  }, [settingsData, user]);

  useEffect(() => {
    const clean = subdomain.trim().toLowerCase();
    if (!clean || clean === user?.subdomain) {
      setSlugCheck({ checking: false, available: null, error: null });
      return;
    }
    let cancelled = false;
    setSlugCheck({ checking: true, available: null, error: null });
    const timer = window.setTimeout(async () => {
      try {
        const res = await api.checkSubdomain(clean);
        if (!cancelled) {
          setSlugCheck({ checking: false, available: res.available, error: res.error });
        }
      } catch {
        if (!cancelled) setSlugCheck({ checking: false, available: null, error: null });
      }
    }, 300);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [subdomain, user?.subdomain]);

  const saveTenant = useMutation({
    mutationFn: () => api.updateTenant({ subdomain: subdomain.trim(), clinicName: clinicName.trim() }),
    onSuccess: async (res) => {
      toast.show(`Subdomínio atualizado para "${res.user.subdomain}".`);
      clearPreviewTenantSlug();
      await refresh();
    },
    onError: (err) => toast.error(err instanceof ApiError ? err.message : 'Erro ao atualizar subdomínio.'),
  });

  const saveProfile = useMutation({
    mutationFn: () =>
      api.patchSettings({
        profile: {
          name: name.trim(),
          crn_number: crnNumber.trim(),
          crn_state: crnState.trim().toUpperCase(),
          specialty: specialty.trim(),
        },
      }),
    onSuccess: async () => {
      toast.show('Perfil salvo.');
      await qc.invalidateQueries({ queryKey: ['settings'] });
      await qc.invalidateQueries({ queryKey: ['dashboard'] });
      await refresh();
    },
    onError: (err) => toast.error(err instanceof ApiError ? err.message : 'Erro ao salvar perfil.'),
  });

  const saveTheme = useMutation({
    mutationFn: (theme: ThemePreference) => {
      setPreference(theme);
      return api.patchSettings({ theme });
    },
    onSuccess: () => void qc.invalidateQueries({ queryKey: ['settings'] }),
  });

  // Security & sessions
  const { data: sessionsData } = useQuery({
    queryKey: ['sessions'],
    queryFn: api.sessions,
    enabled: section === 'seguranca',
  });

  const [currPass, setCurrPass] = useState('');
  const [newPass, setNewPass] = useState('');
  const [delConfirm, setDelConfirm] = useState('');

  const changePassword = useMutation({
    mutationFn: () => api.changePassword(currPass, newPass),
    onSuccess: async () => {
      setCurrPass('');
      setNewPass('');
      toast.show(
        user?.has_password
          ? 'Senha alterada. Outras sessões foram encerradas.'
          : 'Senha local definida com sucesso.',
      );
      void qc.invalidateQueries({ queryKey: ['sessions'] });
      await refresh();
    },
    onError: (err) => toast.error(err instanceof ApiError ? err.message : 'Erro ao alterar senha.'),
  });

  const revokeOthers = useMutation({
    mutationFn: api.revokeOtherSessions,
    onSuccess: () => {
      toast.show('Outras sessões encerradas.');
      void qc.invalidateQueries({ queryKey: ['sessions'] });
    },
  });

  const deleteAccount = useMutation({
    mutationFn: () =>
      api.deleteAccount(user?.has_password ? { password: delConfirm } : { confirmEmail: delConfirm }),
    onSuccess: async () => {
      toast.show('Conta e banco de dados excluídos.');
      clearPreviewTenantSlug();
      await logout();
      navigate('/entrar', { replace: true });
    },
    onError: (err) => toast.error(err instanceof ApiError ? err.message : 'Erro ao excluir conta.'),
  });

  const auditCounts = CATALOG.reduce(
    (acc, entry) => {
      const s = entry.audit?.status ?? 'pendente';
      acc[s] = (acc[s] ?? 0) + 1;
      return acc;
    },
    {} as Record<string, number>,
  );

  return (
    <div className="stack" style={{ gap: 16 }}>
      <div className="page-header">
        <div>
          <h1>Configurações e conta</h1>
          <p>Perfil profissional (usado nos PDFs), aparência, segurança, referências e sobre o projeto.</p>
        </div>
        <button
          type="button"
          className="btn btn-outline"
          onClick={async () => {
            await logout();
            navigate('/entrar', { replace: true });
          }}
        >
          <IoLogOutOutline size={17} />
          <span>Sair da conta</span>
        </button>
      </div>

      {/* Atalhos extras no mobile — lista nativa estruturada */}
      <nav className="more-shortcuts-card" aria-label="Mais ferramentas">
        {user?.is_admin && (
          <Link to="/admin" className="more-shortcut-row">
            <span className="more-shortcut-icon more-shortcut-icon-primary" aria-hidden="true">
              <IoShieldCheckmarkOutline size={19} />
            </span>
            <span className="more-shortcut-body">
              <strong>Painel SaaS</strong>
              <span>Gestão de clínicas, planos e leads</span>
            </span>
            <IoChevronForward size={18} className="more-shortcut-chevron" aria-hidden="true" />
          </Link>
        )}
        <Link to="/planos" className="more-shortcut-row">
          <span className="more-shortcut-icon" aria-hidden="true">
            <IoRestaurantOutline size={19} />
          </span>
          <span className="more-shortcut-body">
            <strong>Planos alimentares</strong>
            <span>Cardápios, refeições e recordatórios</span>
          </span>
          <IoChevronForward size={18} className="more-shortcut-chevron" aria-hidden="true" />
        </Link>
        <Link to="/alimentos" className="more-shortcut-row">
          <span className="more-shortcut-icon" aria-hidden="true">
            <IoNutritionOutline size={19} />
          </span>
          <span className="more-shortcut-body">
            <strong>Tabela TACO</strong>
            <span>597 alimentos brasileiros e porções</span>
          </span>
          <IoChevronForward size={18} className="more-shortcut-chevron" aria-hidden="true" />
        </Link>
        <Link to="/tarefas" className="more-shortcut-row">
          <span className="more-shortcut-icon" aria-hidden="true">
            <IoCheckboxOutline size={19} />
          </span>
          <span className="more-shortcut-body">
            <strong>Tarefas clínicas</strong>
            <span>Pendências e retornos com prazo</span>
          </span>
          <IoChevronForward size={18} className="more-shortcut-chevron" aria-hidden="true" />
        </Link>
        <Link to="/backup" className="more-shortcut-row">
          <span className="more-shortcut-icon" aria-hidden="true">
            <IoCloudDownloadOutline size={19} />
          </span>
          <span className="more-shortcut-body">
            <strong>Backup cifrado</strong>
            <span>Exportação e restauração AES-256-GCM</span>
          </span>
          <IoChevronForward size={18} className="more-shortcut-chevron" aria-hidden="true" />
        </Link>
        <Link to="/ajuda" className="more-shortcut-row">
          <span className="more-shortcut-icon" aria-hidden="true">
            <IoBookOutline size={19} />
          </span>
          <span className="more-shortcut-body">
            <strong>Central de ajuda</strong>
            <span>Guias rápidos de uso e atalhos</span>
          </span>
          <IoChevronForward size={18} className="more-shortcut-chevron" aria-hidden="true" />
        </Link>
      </nav>

      <div className="tabs">
        <button type="button" className={`tab ${section === 'perfil' ? 'active' : ''}`} onClick={() => setSection('perfil')}>
          Perfil e tema
        </button>
        <button type="button" className={`tab ${section === 'seguranca' ? 'active' : ''}`} onClick={() => setSection('seguranca')}>
          Segurança e sessões
        </button>
        <button type="button" className={`tab ${section === 'referencias' ? 'active' : ''}`} onClick={() => setSection('referencias')}>
          Referências (55)
        </button>
        <button type="button" className={`tab ${section === 'sobre' ? 'active' : ''}`} onClick={() => setSection('sobre')}>
          Sobre, LGPD e licenças
        </button>
      </div>

      {section === 'perfil' && (
        <div className="stack">
          <form
            onSubmit={(e: FormEvent) => {
              e.preventDefault();
              saveProfile.mutate();
            }}
            className="card stack"
          >
            <div className="card-title">Perfil profissional</div>
            <p className="muted small" style={{ margin: 0 }}>
              Esses dados aparecem no cabeçalho das fichas e planos alimentares exportados em PDF.
            </p>
            <div className="grid-2">
              <div className="field">
                <label>Nome</label>
                <input className="input" value={name} onChange={(e) => setName(e.target.value)} />
              </div>
              <div className="field">
                <label>Especialidade</label>
                <input
                  className="input"
                  value={specialty}
                  onChange={(e) => setSpecialty(e.target.value)}
                  placeholder="Ex.: Nutrição Clínica, Materno-Infantil..."
                />
              </div>
              <div className="field">
                <label>Número do CRN</label>
                <input className="input" value={crnNumber} onChange={(e) => setCrnNumber(e.target.value)} />
              </div>
              <div className="field">
                <label>Região / UF do CRN</label>
                <input
                  className="input"
                  value={crnState}
                  onChange={(e) => setCrnState(e.target.value)}
                  placeholder="Ex.: CRN-3 ou SP"
                />
              </div>
            </div>
            <div>
              <button type="submit" className="btn btn-primary" disabled={saveProfile.isPending}>
                Salvar perfil
              </button>
            </div>
          </form>

          {user && (
            <form
              onSubmit={(e: FormEvent) => {
                e.preventDefault();
                saveTenant.mutate();
              }}
              className="card stack"
            >
              <div className="row-between">
                <div className="card-title" style={{ margin: 0 }}>
                  Subdomínio e clínica
                </div>
                <span className="tenant-pill">{user.subdomain}</span>
              </div>
              <p className="muted small" style={{ margin: 0 }}>
                Seu espaço isolado possui endereço próprio. Em produção com domínio curinga configurado, clientes
                acessam diretamente pelo subdomínio.
              </p>
              <div className="grid-2">
                <div className="field">
                  <label htmlFor="tenant-clinic-name">Nome da clínica / consultório</label>
                  <input
                    id="tenant-clinic-name"
                    className="input"
                    maxLength={80}
                    value={clinicName}
                    onChange={(e) => setClinicName(e.target.value)}
                    placeholder="Ex.: Clínica Raiz Nutrição"
                  />
                </div>
                <div className="field">
                  <label htmlFor="tenant-subdomain">Subdomínio exclusivo</label>
                  <div className="subdomain-group">
                    <input
                      id="tenant-subdomain"
                      className="input"
                      required
                      minLength={3}
                      maxLength={40}
                      value={subdomain}
                      onChange={(e) => setSubdomain(normalizeSlugClient(e.target.value))}
                    />
                    <span className="subdomain-suffix">{baseDomain ? `.${baseDomain}` : `.${DEFAULT_ROOT_DOMAIN}`}</span>
                  </div>
                  {slugCheck.checking ? (
                    <span className="muted small">Verificando…</span>
                  ) : slugCheck.available === true ? (
                    <span className="small" style={{ color: 'var(--success)', fontWeight: 700 }}>
                      Disponível
                    </span>
                  ) : slugCheck.error ? (
                    <span className="small" style={{ color: 'var(--danger)', fontWeight: 700 }}>
                      {slugCheck.error}
                    </span>
                  ) : null}
                </div>
              </div>
              <div className="row" style={{ flexWrap: 'wrap', gap: 8 }}>
                <button
                  type="submit"
                  className="btn btn-primary"
                  disabled={saveTenant.isPending || slugCheck.available === false}
                >
                  Salvar subdomínio
                </button>
                <button
                  type="button"
                  className="btn btn-outline"
                  onClick={async () => {
                    const url = getTenantShareUrl(user.subdomain, baseDomain);
                    try {
                      await navigator.clipboard.writeText(url);
                      toast.show('Endereço do subdomínio copiado.');
                    } catch {
                      toast.show(url);
                    }
                  }}
                >
                  Copiar endereço do espaço
                </button>
              </div>
            </form>
          )}

          <div className="card stack">
            <div className="card-title">Aparência</div>
            <div className="chips">
              {(
                [
                  { key: 'system', label: 'Seguir sistema' },
                  { key: 'light', label: 'Claro' },
                  { key: 'dark', label: 'Escuro' },
                ] as { key: ThemePreference; label: string }[]
              ).map((opt) => (
                <button
                  key={opt.key}
                  type="button"
                  className={`chip ${preference === opt.key ? 'selected' : ''}`}
                  onClick={() => saveTheme.mutate(opt.key)}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>

          <PWAInstallButton variant="card" />
        </div>
      )}

      {section === 'seguranca' && (
        <div className="stack">
          {user && (
            <div className="card stack">
              <div className="row-between">
                <div className="card-title" style={{ margin: 0 }}>
                  Método de acesso
                </div>
                <span className="badge badge-primary">
                  {user.auth_provider === 'google' ? 'Google Auth' : 'E-mail e senha'}
                </span>
              </div>
              <p className="muted small" style={{ margin: 0 }}>
                Conta vinculada a <strong>{user.email}</strong> no subdomínio <strong>{user.subdomain}</strong>.
              </p>
            </div>
          )}

          <form
            onSubmit={(e: FormEvent) => {
              e.preventDefault();
              changePassword.mutate();
            }}
            className="card stack"
          >
            <div className="card-title">{user?.has_password ? 'Alterar senha' : 'Definir senha local'}</div>
            <div className="grid-2">
              {user?.has_password && (
                <div className="field">
                  <label htmlFor="sec-curr-pass">Senha atual</label>
                  <input
                    id="sec-curr-pass"
                    className="input"
                    type="password"
                    required
                    value={currPass}
                    onChange={(e) => setCurrPass(e.target.value)}
                  />
                </div>
              )}
              <div className="field">
                <label htmlFor="sec-new-pass">Nova senha (mín. 8 caracteres)</label>
                <input
                  id="sec-new-pass"
                  className="input"
                  type="password"
                  required
                  minLength={8}
                  value={newPass}
                  onChange={(e) => setNewPass(e.target.value)}
                />
              </div>
            </div>
            <div>
              <button type="submit" className="btn btn-primary" disabled={changePassword.isPending}>
                {user?.has_password ? 'Atualizar senha' : 'Definir senha'}
              </button>
            </div>
          </form>

          <div className="card stack">
            <div className="row-between">
              <div className="card-title" style={{ margin: 0 }}>
                Sessões ativas
              </div>
              <button type="button" className="btn btn-outline btn-sm" onClick={() => revokeOthers.mutate()}>
                Encerrar outras sessões
              </button>
            </div>
            <div className="stack" style={{ gap: 8 }}>
              {(sessionsData?.sessions ?? []).map((s) => (
                <div key={s.id} className="list-item">
                  <div>
                    <div className="row">
                      <strong>{s.current ? 'Este navegador' : 'Outro dispositivo'}</strong>
                      {s.current && <span className="badge badge-success">Atual</span>}
                    </div>
                    <div className="muted small">
                      Último acesso: {formatDateTime(s.last_seen_at)}
                      {s.user_agent ? ` · ${s.user_agent.slice(0, 60)}` : ''}
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </div>

          <form
            onSubmit={(e: FormEvent) => {
              e.preventDefault();
              if (window.confirm('Tem certeza? Isso apagará sua conta e o seu banco SQLite permanentemente.')) {
                deleteAccount.mutate();
              }
            }}
            className="card stack"
          >
            <div className="card-title" style={{ color: 'var(--danger)' }}>
              Excluir conta e todos os dados
            </div>
            <p className="muted small" style={{ margin: 0 }}>
              Apaga sua conta e remove o arquivo SQLite exclusivo da sua conta do servidor. Faça um backup antes se
              quiser guardar seus registros.
            </p>
            <div className="row">
              <input
                className="input"
                style={{ maxWidth: 280 }}
                type={user?.has_password ? 'password' : 'email'}
                required
                placeholder={user?.has_password ? 'Confirme sua senha' : 'Digite seu e-mail para confirmar'}
                value={delConfirm}
                onChange={(e) => setDelConfirm(e.target.value)}
              />
              <button type="submit" className="btn btn-danger" disabled={deleteAccount.isPending}>
                Excluir permanentemente
              </button>
            </div>
          </form>
        </div>
      )}

      {section === 'referencias' && (
        <div className="card stack">
          <div className="card-title">Auditoria científica dos {CATALOG.length} métodos</div>
          <div className="chips">
            {Object.entries(auditCounts).map(([status, count]) => (
              <span key={status} className="badge badge-primary">
                {AUDIT_STATUS_LABELS[status as keyof typeof AUDIT_STATUS_LABELS] ?? status}: {count}
              </span>
            ))}
          </div>
          <div className="table-wrap">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Método</th>
                  <th>Status</th>
                  <th>Referência</th>
                </tr>
              </thead>
              <tbody>
                {CATALOG.map((entry) => (
                  <tr key={entry.slug}>
                    <td>
                      <Link to={`/calculadora/${entry.slug}`}>
                        <strong>{entry.name}</strong>
                      </Link>
                    </td>
                    <td>
                      <span className="badge badge-neutral">
                        {entry.audit ? AUDIT_STATUS_LABELS[entry.audit.status] : '—'}
                      </span>
                    </td>
                    <td className="small">{entry.formula_reference}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {section === 'sobre' && (
        <div className="stack">
          <div className="card stack">
            <div className="card-title">NutriVínculo — Versão Web</div>
            <p style={{ margin: 0 }}>
              Software livre (GPL-3.0-or-later) de apoio clínico para nutricionistas brasileiros. Reaproveita
              diretamente as 55 calculadoras auditadas, a tabela TACO 4ª edição (597 alimentos), as curvas oficiais da
              OMS e o mesmo esquema SQLite do aplicativo móvel.
            </p>
            <div className="callout callout-info">
              <strong>Aviso clínico:</strong> As calculadoras apoiam a decisão do nutricionista e não substituem a
              avaliação e o julgamento clínico.
            </div>
          </div>

          <div className="card stack">
            <div className="card-title">Privacidade e LGPD</div>
            <p className="small" style={{ margin: 0 }}>
              Nesta versão web com Node.js e SQLite, cada conta possui seu próprio arquivo SQLite isolado no servidor.
              Senhas são protegidas com scrypt e sessões usam cookies HttpOnly. O nutricionista é o controlador dos
              dados dos seus pacientes, podendo exportar tudo em backup cifrado (AES-256-GCM) ou excluir a conta e o
              banco integralmente a qualquer momento.
            </p>
          </div>

          <div className="card stack">
            <div className="card-title">Novidades (Changelog)</div>
            {(changelog as { version: string; date?: string; items?: string[] }[]).slice(0, 5).map((rel, i) => (
              <div key={i}>
                <strong>
                  v{rel.version} {rel.date ? `(${rel.date})` : ''}
                </strong>
                {rel.items && (
                  <ul className="small" style={{ margin: '4px 0 0', paddingLeft: 20 }}>
                    {rel.items.map((item, j) => (
                      <li key={j}>{item}</li>
                    ))}
                  </ul>
                )}
              </div>
            ))}
          </div>

          <div className="card stack">
            <div className="card-title">Licenças de código aberto ({(licenses as unknown[]).length} pacotes)</div>
            <p className="muted small" style={{ margin: 0 }}>
              NutriVínculo é distribuído sob licença GNU GPL v3.0 ou posterior.
            </p>
          </div>
        </div>
      )}
    </div>
  );
}
