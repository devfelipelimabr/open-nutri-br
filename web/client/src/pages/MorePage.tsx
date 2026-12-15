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
import { openCookiePreferences } from '../components/CookieNotice';
import { PWAInstallButton } from '../components/PWAControls';
import { toast } from '../components/ui';
import { api, ApiError } from '../lib/api';
import { useAuth, useSettings } from '../lib/auth';
import { formatDateTimeBr } from '../lib/lgpdHelpers';
import { downloadTextFile } from '../lib/print';
import {
  clearPreviewTenantSlug,
  DEFAULT_ROOT_DOMAIN,
  getTenantShareUrl,
  normalizeSlugClient,
} from '../lib/tenantContext';
import { useTheme } from '../lib/theme';

type Section = 'perfil' | 'lgpd' | 'seguranca' | 'referencias' | 'sobre';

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

  // LGPD overview & ROPA
  const lgpdOverviewQuery = useQuery({
    queryKey: ['lgpd-overview'],
    queryFn: api.lgpdOverview,
    enabled: section === 'lgpd',
  });

  const acceptLegalMutation = useMutation({
    mutationFn: api.lgpdAcceptTerms,
    onSuccess: async () => {
      toast.show('Aceite da Política de Privacidade e DPA registrado.');
      await Promise.all([qc.invalidateQueries({ queryKey: ['lgpd-overview'] }), refresh()]);
    },
    onError: (err) => toast.error(err instanceof ApiError ? err.message : 'Não foi possível registrar o aceite.'),
  });

  const exportMyDataMutation = useMutation({
    mutationFn: api.lgpdMyData,
    onSuccess: (payload) => {
      downloadTextFile(
        `nutrivinculo-meus-dados-lgpd-${user?.subdomain || 'conta'}.json`,
        JSON.stringify(payload, null, 2),
      );
      toast.show('Relatório LGPD e ROPA exportado em JSON.');
      void qc.invalidateQueries({ queryKey: ['lgpd-overview'] });
    },
    onError: (err) => toast.error(err instanceof ApiError ? err.message : 'Erro ao exportar dados da conta.'),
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
        <button type="button" className={`tab ${section === 'lgpd' ? 'active' : ''}`} onClick={() => setSection('lgpd')}>
          LGPD e privacidade
        </button>
        <button type="button" className={`tab ${section === 'seguranca' ? 'active' : ''}`} onClick={() => setSection('seguranca')}>
          Segurança e sessões
        </button>
        <button type="button" className={`tab ${section === 'referencias' ? 'active' : ''}`} onClick={() => setSection('referencias')}>
          Referências (55)
        </button>
        <button type="button" className={`tab ${section === 'sobre' ? 'active' : ''}`} onClick={() => setSection('sobre')}>
          Sobre e créditos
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

      {section === 'lgpd' && (
        <div className="stack">
          <div className="card stack">
            <div className="row-between" style={{ gap: 10, flexWrap: 'wrap' }}>
              <div>
                <div className="card-title" style={{ margin: 0 }}>
                  Conformidade LGPD do consultório
                </div>
                <p className="muted small" style={{ margin: '4px 0 0' }}>
                  Papel: você é <strong>Controlador(a)</strong> dos prontuários · NutriVínculo atua como{' '}
                  <strong>Operador</strong> (Art. 39).
                </p>
              </div>
              {lgpdOverviewQuery.data && (
                <span
                  className={`lgpd-status-text ${
                    lgpdOverviewQuery.data.account.acceptedLatest ? 'lgpd-status-ok' : 'lgpd-status-warn'
                  }`}
                >
                  {lgpdOverviewQuery.data.account.acceptedLatest ? 'Documentos vigentes aceitos' : 'Aceite pendente'}
                </span>
              )}
            </div>

            {lgpdOverviewQuery.isLoading ? (
              <div className="muted small">Carregando painel LGPD…</div>
            ) : lgpdOverviewQuery.data ? (
              <>
                <div className="grid-2 small">
                  <div>
                    <strong>Política de Privacidade:</strong>{' '}
                    <span className="mono">
                      {lgpdOverviewQuery.data.account.privacy_policy_version ?? 'Não registrada'}
                    </span>{' '}
                    (vigente: <span className="mono">{lgpdOverviewQuery.data.policy.privacyPolicyVersion}</span>)
                  </div>
                  <div>
                    <strong>Termos e DPA:</strong>{' '}
                    <span className="mono">{lgpdOverviewQuery.data.account.terms_version ?? 'Não registrado'}</span>{' '}
                    (vigente: <span className="mono">{lgpdOverviewQuery.data.policy.termsVersion}</span>)
                  </div>
                  <div>
                    <strong>Encarregado (DPO):</strong> {lgpdOverviewQuery.data.policy.dpoName}
                  </div>
                  <div>
                    <strong>Canal DPO:</strong>{' '}
                    <a href={`mailto:${lgpdOverviewQuery.data.policy.dpoEmail}`}>
                      {lgpdOverviewQuery.data.policy.dpoEmail}
                    </a>
                  </div>
                </div>

                <div className="row" style={{ gap: 8, flexWrap: 'wrap' }}>
                  {!lgpdOverviewQuery.data.account.acceptedLatest && (
                    <button
                      type="button"
                      className="btn btn-primary btn-sm"
                      onClick={() => acceptLegalMutation.mutate()}
                      disabled={acceptLegalMutation.isPending}
                    >
                      {acceptLegalMutation.isPending
                        ? 'Registrando…'
                        : 'Aceitar Política e DPA vigentes'}
                    </button>
                  )}
                  <button
                    type="button"
                    className="btn btn-soft btn-sm"
                    onClick={() => exportMyDataMutation.mutate()}
                    disabled={exportMyDataMutation.isPending}
                  >
                    <IoCloudDownloadOutline size={16} />
                    <span>
                      {exportMyDataMutation.isPending
                        ? 'Gerando JSON…'
                        : 'Exportar meus dados e ROPA (JSON)'}
                    </span>
                  </button>
                  <Link to="/privacidade" className="btn btn-outline btn-sm">
                    Política e Canal DSAR
                  </Link>
                  <Link to="/termos" className="btn btn-outline btn-sm">
                    Termos e DPA
                  </Link>
                  <button type="button" className="btn btn-outline btn-sm" onClick={openCookiePreferences}>
                    Preferências de cookies
                  </button>
                </div>
              </>
            ) : null}
          </div>

          {lgpdOverviewQuery.data && (
            <>
              <div className="card stack">
                <div className="card-title" style={{ margin: 0 }}>
                  ROPA — Registro das Operações de Tratamento (Art. 37)
                </div>
                <p className="muted small" style={{ margin: 0 }}>
                  Inventário automático do seu banco SQLite isolado. Prazo legal de referência para prontuários:{' '}
                  <strong className="mono">{lgpdOverviewQuery.data.policy.retentionYears} anos</strong> (Lei
                  13.787/2018 / CFN).
                </p>

                <div className="lgpd-kpi-grid">
                  <div className="lgpd-kpi-box">
                    <div className="overline">Pacientes</div>
                    <div className="lgpd-kpi-num tabular">{lgpdOverviewQuery.data.ropa.totalPatients}</div>
                    <div className="small muted">
                      {lgpdOverviewQuery.data.ropa.activeConsents} regular(es) ·{' '}
                      {lgpdOverviewQuery.data.ropa.pendingConsents} pendente(s)
                    </div>
                  </div>
                  <div className="lgpd-kpi-box">
                    <div className="overline">Menores (Art. 14)</div>
                    <div className="lgpd-kpi-num tabular">{lgpdOverviewQuery.data.ropa.minorsCount}</div>
                    <div className="small muted">
                      {lgpdOverviewQuery.data.ropa.minorsPendingGuardian > 0
                        ? `${lgpdOverviewQuery.data.ropa.minorsPendingGuardian} sem responsável registrado`
                        : 'Todos com responsável'}
                    </div>
                  </div>
                  <div className="lgpd-kpi-box">
                    <div className="overline">Registros clínicos</div>
                    <div className="lgpd-kpi-num tabular">{lgpdOverviewQuery.data.ropa.totalConsultations}</div>
                    <div className="small muted">
                      {lgpdOverviewQuery.data.ropa.totalMealPlans} planos ·{' '}
                      {lgpdOverviewQuery.data.ropa.totalAttachments} anexo(s)
                    </div>
                  </div>
                  <div className="lgpd-kpi-box">
                    <div className="overline">Último backup cifrado</div>
                    <div className="lgpd-kpi-num tabular" style={{ fontSize: 15 }}>
                      {lgpdOverviewQuery.data.lastBackupAt
                        ? formatDateTimeBr(lgpdOverviewQuery.data.lastBackupAt)
                        : 'Nunca'}
                    </div>
                    <div className="small muted">
                      <Link to="/backup">Gerenciar backup AES-256 →</Link>
                    </div>
                  </div>
                </div>
              </div>

              <div className="card stack">
                <div className="card-title" style={{ margin: 0 }}>
                  Trilha de auditoria clínica (sem exposição de PII)
                </div>
                {lgpdOverviewQuery.data.recentLogs.length === 0 ? (
                  <div className="muted small">
                    Eventos relevantes (cadastro, revelação de CPF, consentimentos, exportações e backups) aparecem
                    aqui automaticamente.
                  </div>
                ) : (
                  <div className="stack" style={{ gap: 8 }}>
                    {lgpdOverviewQuery.data.recentLogs.slice(0, 20).map((log) => (
                      <div key={log.id} className="lgpd-audit-row">
                        <div>
                          <div style={{ fontWeight: 700, fontSize: 13 }}>{log.summary}</div>
                          <div className="subtle small mono">{log.action}</div>
                        </div>
                        <div className="muted small mono">{formatDateTimeBr(log.created_at)}</div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </>
          )}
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
            <div className="card-title">NutriVínculo — Plataforma Clínica Web</div>
            <p style={{ margin: 0 }}>
              Plataforma SaaS proprietária de apoio clínico para nutricionistas brasileiros. Reúne 55 calculadoras
              clínicas auditadas, a tabela TACO 4ª edição (597 alimentos), as curvas oficiais da OMS e prontuário
              eletrônico com banco isolado por consultório.
            </p>
            <div className="callout callout-info">
              <strong>Aviso clínico:</strong> As calculadoras apoiam a decisão do nutricionista e não substituem a
              avaliação e o julgamento clínico.
            </div>
          </div>

          <div className="card stack">
            <div className="card-title">Privacidade e LGPD</div>
            <p className="small" style={{ margin: 0 }}>
              Cada consultório possui seu próprio banco de dados SQLite isolado no servidor. Senhas são protegidas com
              scrypt e sessões usam cookies HttpOnly. O nutricionista é o controlador dos dados dos seus pacientes,
              podendo exportar tudo em backup cifrado (AES-256-GCM) ou excluir a conta e o banco integralmente a
              qualquer momento.
            </p>
          </div>

          <div className="card stack">
            <div className="card-title">Novidades (Changelog)</div>
            {(
              changelog as {
                version: string;
                date?: string;
                summary?: string;
                items?: string[];
                changes?: { kind: string; items: string[] }[];
              }[]
            )
              .slice(0, 5)
              .map((rel, i) => {
                const flatItems =
                  rel.items ?? (rel.changes ? rel.changes.flatMap((group) => group.items) : []);
                return (
                  <div key={i} className="stack" style={{ gap: 4 }}>
                    <div>
                      <strong>
                        v{rel.version} {rel.date ? `(${rel.date})` : ''}
                      </strong>
                      {rel.summary ? <span className="muted small"> — {rel.summary}</span> : null}
                    </div>
                    {flatItems.length > 0 && (
                      <ul className="small" style={{ margin: '4px 0 0', paddingLeft: 20 }}>
                        {flatItems.map((item, j) => (
                          <li key={j}>{item}</li>
                        ))}
                      </ul>
                    )}
                  </div>
                );
              })}
          </div>

          <div className="card stack">
            <div className="card-title">Propriedade intelectual e créditos de terceiros</div>
            <p className="small" style={{ margin: 0 }}>
              <strong>© {new Date().getFullYear()} NutriVínculo. Todos os direitos reservados.</strong> O NutriVínculo é
              um software proprietário e comercial (não open source). É proibida a cópia, redistribuição,
              sublicenciamento, modificação ou engenharia reversa sem autorização expressa do titular. Consulte os{' '}
              <Link to="/termos">Termos de Uso e DPA</Link> para detalhes da licença de uso.
            </p>
            <p className="muted small" style={{ margin: 0 }}>
              Esta plataforma incorpora componentes de software de terceiros ({(licenses as unknown[]).length} pacotes)
              e referências científicas públicas (Tabela TACO 4ª edição — NEPA/UNICAMP e padrões de crescimento da OMS),
              cujos respectivos direitos autorais pertencem aos seus autores originais.
            </p>
          </div>
        </div>
      )}
    </div>
  );
}
