import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { CreateTenantModal, TenantInspectorModal } from '../components/AdminModals';
import { toast } from '../components/ui';
import {
  api,
  ApiError,
  type AdminTenantItem,
  type ClinicInquiryItem,
  type InquiryStatus,
  type PlanTier,
} from '../lib/api';
import {
  formatBytes,
  formatDateShortPt,
  formatDateTimePt,
  formatUptime,
  INQUIRY_STATUS_LABELS,
  PLAN_LABELS,
  ROLE_LABELS,
  STATUS_LABELS,
  summarizeUserAgent,
} from '../lib/adminFormat';
import { useAuth } from '../lib/auth';
import { normalizeRootDomain } from '../lib/tenantContext';

type AdminTab = 'overview' | 'tenants' | 'inquiries' | 'sessions' | 'settings';

export function AdminPage() {
  const { user, baseDomain, refresh: refreshAuth } = useAuth();
  const qc = useQueryClient();

  const [tab, setTab] = useState<AdminTab>('overview');
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | 'active' | 'suspended'>('all');
  const [planFilter, setPlanFilter] = useState<'all' | PlanTier>('all');

  const [selectedTenant, setSelectedTenant] = useState<AdminTenantItem | null>(null);
  const [createModalSeed, setCreateModalSeed] = useState<{
    open: boolean;
    name?: string;
    email?: string;
    clinicName?: string;
    planTier?: PlanTier;
  }>({ open: false });

  // Settings form state
  const [allowRegistration, setAllowRegistration] = useState(true);
  const [defaultPlan, setDefaultPlan] = useState<PlanTier>('autonomo');
  const [maintenanceNotice, setMaintenanceNotice] = useState('');

  const isAdmin = Boolean(user?.is_admin);

  const overviewQuery = useQuery({
    queryKey: ['admin', 'overview'],
    queryFn: api.adminOverview,
    enabled: isAdmin,
    staleTime: 15_000,
  });

  const tenantsQuery = useQuery({
    queryKey: ['admin', 'tenants', search, statusFilter, planFilter],
    queryFn: () => api.adminListTenants({ search: search.trim() || undefined, status: statusFilter, plan: planFilter }),
    enabled: isAdmin && tab === 'tenants',
    staleTime: 10_000,
  });

  const inquiriesQuery = useQuery({
    queryKey: ['admin', 'inquiries'],
    queryFn: api.adminListInquiries,
    enabled: isAdmin && tab === 'inquiries',
    staleTime: 15_000,
  });

  const sessionsQuery = useQuery({
    queryKey: ['admin', 'sessions'],
    queryFn: api.adminListSessions,
    enabled: isAdmin && tab === 'sessions',
    staleTime: 10_000,
  });

  const settingsQuery = useQuery({
    queryKey: ['admin', 'settings'],
    queryFn: api.adminGetSettings,
    enabled: isAdmin && tab === 'settings',
    staleTime: 15_000,
  });

  const auditQuery = useQuery({
    queryKey: ['admin', 'audit'],
    queryFn: api.adminListAudit,
    enabled: isAdmin && tab === 'settings',
    staleTime: 10_000,
  });

  useEffect(() => {
    if (settingsQuery.data?.settings) {
      setAllowRegistration(settingsQuery.data.settings.allowRegistration);
      setDefaultPlan(settingsQuery.data.settings.defaultPlan);
      setMaintenanceNotice(settingsQuery.data.settings.maintenanceNotice);
    }
  }, [settingsQuery.data]);

  const invalidateAdmin = async () => {
    await qc.invalidateQueries({ queryKey: ['admin'] });
  };

  const revokeSessionMutation = useMutation({
    mutationFn: (sessionId: string) => api.adminRevokeSession(sessionId),
    onSuccess: async () => {
      toast.show('Sessão encerrada com sucesso.');
      await invalidateAdmin();
    },
    onError: (err) => toast.error(err instanceof ApiError ? err.message : 'Não foi possível encerrar a sessão.'),
  });

  const updateInquiryMutation = useMutation({
    mutationFn: ({ id, status }: { id: string; status: InquiryStatus }) =>
      api.adminUpdateInquiry(id, { status }),
    onSuccess: async () => {
      toast.show('Status da solicitação atualizado.');
      await invalidateAdmin();
    },
    onError: (err) => toast.error(err instanceof ApiError ? err.message : 'Erro ao atualizar lead.'),
  });

  const saveSettingsMutation = useMutation({
    mutationFn: () =>
      api.adminUpdateSettings({
        allowRegistration,
        defaultPlan,
        maintenanceNotice,
      }),
    onSuccess: async () => {
      toast.show('Configurações globais do SaaS salvas.');
      await Promise.all([invalidateAdmin(), refreshAuth()]);
    },
    onError: (err) => toast.error(err instanceof ApiError ? err.message : 'Erro ao salvar configurações.'),
  });

  if (!isAdmin) {
    return (
      <section className="adm-restricted">
        <div className="adm-restricted-card">
          <div className="adm-breadcrumb">NutriVínculo / Administração SaaS</div>
          <h1 className="adm-title">Acesso restrito ao Owner do SaaS</h1>
          <p className="muted" style={{ margin: '8px 0 20px', maxWidth: '52ch' }}>
            Esta área é exclusiva para a conta proprietária e administradores autorizados da plataforma NutriVínculo.
            Sua conta atual ({user?.email}) possui acesso padrão de consultório.
          </p>
          <Link to="/" className="btn btn-primary btn-sm">
            Voltar para o consultório
          </Link>
        </div>
      </section>
    );
  }

  const overview = overviewQuery.data;
  const rootDomain = normalizeRootDomain(baseDomain);

  const handleSettingsSubmit = (e: FormEvent) => {
    e.preventDefault();
    saveSettingsMutation.mutate();
  };

  const openProvisionFromLead = (lead: ClinicInquiryItem) => {
    setCreateModalSeed({
      open: true,
      name: lead.contact_name,
      email: lead.contact_email,
      clinicName: lead.clinic_name,
      planTier: 'clinica',
    });
  };

  return (
    <div className="adm-root">
      {/* Cabeçalho contextual seguindo contrato de Dashboard SaaS */}
      <header className="adm-header">
        <div className="adm-header-left">
          <div className="adm-breadcrumb">
            <span>NutriVínculo</span>
            <span aria-hidden="true">/</span>
            <span>Administração SaaS</span>
          </div>
          <h1 className="adm-title">Painel Administrativo</h1>
          <p className="adm-meta-line">
            <span className="adm-meta-identity">
              <span>{ROLE_LABELS[user!.role]}</span>
              <span aria-hidden="true">·</span>
              <span>{user!.email}</span>
            </span>
            {overview && (
              <>
                <span className="adm-meta-sep" aria-hidden="true">
                  ·
                </span>
                <span className="adm-mono">{rootDomain}</span>
              </>
            )}
          </p>
        </div>

        <div className="adm-header-actions">
          <button
            type="button"
            className="btn btn-outline btn-sm"
            onClick={() => void invalidateAdmin()}
            disabled={overviewQuery.isFetching}
          >
            {overviewQuery.isFetching ? 'Atualizando…' : 'Atualizar'}
          </button>
          <button
            type="button"
            className="btn btn-primary btn-sm"
            onClick={() => setCreateModalSeed({ open: true })}
          >
            Novo consultório
          </button>
        </div>
      </header>

      {/* Navegação segmentada funcional */}
      <nav className="adm-tabs" role="tablist" aria-label="Seções do painel administrativo">
        <button
          type="button"
          role="tab"
          aria-selected={tab === 'overview'}
          className={`adm-tab ${tab === 'overview' ? 'active' : ''}`}
          onClick={() => setTab('overview')}
        >
          Visão geral
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={tab === 'tenants'}
          className={`adm-tab ${tab === 'tenants' ? 'active' : ''}`}
          onClick={() => setTab('tenants')}
        >
          Consultórios{overview ? ` (${overview.kpis.totalTenants})` : ''}
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={tab === 'inquiries'}
          className={`adm-tab ${tab === 'inquiries' ? 'active' : ''}`}
          onClick={() => setTab('inquiries')}
        >
          Leads comerciais{overview && overview.kpis.openInquiries > 0 ? ` (${overview.kpis.openInquiries})` : ''}
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={tab === 'sessions'}
          className={`adm-tab ${tab === 'sessions' ? 'active' : ''}`}
          onClick={() => setTab('sessions')}
        >
          Sessões ativas{overview ? ` (${overview.kpis.activeSessions})` : ''}
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={tab === 'settings'}
          className={`adm-tab ${tab === 'settings' ? 'active' : ''}`}
          onClick={() => setTab('settings')}
        >
          Configurações e auditoria
        </button>
      </nav>

      {/* TAB 1: VISÃO GERAL */}
      {tab === 'overview' && (
        <section className="adm-section" aria-label="Resumo executivo do SaaS">
          {overviewQuery.isLoading ? (
            <div className="adm-kpi-grid">
              {[0, 1, 2, 3].map((i) => (
                <div key={i} className="adm-kpi-card adm-skeleton" aria-hidden="true" />
              ))}
            </div>
          ) : overviewQuery.isError ? (
            <div className="callout callout-danger" role="alert">
              {overviewQuery.error instanceof ApiError
                ? overviewQuery.error.message
                : 'Não foi possível carregar os indicadores administrativos.'}
            </div>
          ) : overview ? (
            <>
              <div className="adm-kpi-grid">
                <div className="adm-kpi-card">
                  <div className="adm-kpi-label">Consultórios ativos</div>
                  <div className="adm-kpi-value adm-mono">{overview.kpis.activeTenants}</div>
                  <div className="adm-kpi-sub">
                    Total {overview.kpis.totalTenants} · +{overview.kpis.newLast7Days} nos últimos 7 dias
                    {overview.kpis.suspendedTenants > 0 ? ` · ${overview.kpis.suspendedTenants} suspenso(s)` : ''}
                  </div>
                </div>

                <div className="adm-kpi-card">
                  <div className="adm-kpi-label">Sessões ativas</div>
                  <div className="adm-kpi-value adm-mono">{overview.kpis.activeSessions}</div>
                  <div className="adm-kpi-sub">
                    Google {overview.breakdown.byProvider.google} · E-mail {overview.breakdown.byProvider.local}
                  </div>
                </div>

                <div className="adm-kpi-card">
                  <div className="adm-kpi-label">Volume clínico agregado</div>
                  <div className="adm-kpi-value adm-mono">{overview.kpis.totalPatients}</div>
                  <div className="adm-kpi-sub">
                    pacientes · {overview.kpis.totalConsultations} consultas · {overview.kpis.totalMealPlans} planos
                  </div>
                </div>

                <div className="adm-kpi-card">
                  <div className="adm-kpi-label">Armazenamento e leads</div>
                  <div className="adm-kpi-value adm-mono">{formatBytes(overview.kpis.totalStorageBytes)}</div>
                  <div className="adm-kpi-sub">
                    {overview.kpis.openInquiries} lead(s) pendente(s) · {overview.kpis.totalCalculations} cálculos
                  </div>
                </div>
              </div>

              <div className="adm-overview-split">
                <div className="adm-panel">
                  <div className="adm-panel-head">
                    <div>
                      <h2 className="adm-panel-title">Consultórios recentes</h2>
                      <p className="adm-panel-sub">Últimas contas provisionadas com banco SQLite isolado.</p>
                    </div>
                    <button type="button" className="adm-link-btn" onClick={() => setTab('tenants')}>
                      Ver todos →
                    </button>
                  </div>

                  {overview.recentTenants.length === 0 ? (
                    <div className="adm-empty">Nenhum consultório cadastrado ainda.</div>
                  ) : (
                    <div className="adm-table-wrap">
                      <table className="adm-table">
                        <thead>
                          <tr>
                            <th>Profissional / Clínica</th>
                            <th>Plano</th>
                            <th>Status</th>
                            <th className="num">Pacientes</th>
                            <th className="num">Banco</th>
                          </tr>
                        </thead>
                        <tbody>
                          {overview.recentTenants.map((t) => (
                            <tr key={t.id}>
                              <td>
                                <button
                                  type="button"
                                  className="adm-row-title-btn"
                                  onClick={() => setSelectedTenant(t)}
                                >
                                  {t.clinic_name || t.name}
                                </button>
                                <div className="adm-cell-sub adm-truncate" title={`${t.email} · ${t.subdomain}`}>
                                  {t.email} · <span className="adm-mono">{t.subdomain}</span>
                                </div>
                              </td>
                              <td>{PLAN_LABELS[t.plan_tier]}</td>
                              <td>
                                <span className={`adm-status adm-status-${t.status}`}>
                                  {STATUS_LABELS[t.status]}
                                </span>
                              </td>
                              <td className="num adm-mono">{t.metrics.patients}</td>
                              <td className="num adm-mono">{formatBytes(t.metrics.dbSizeBytes)}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>

                <div className="adm-panel">
                  <div className="adm-panel-head">
                    <div>
                      <h2 className="adm-panel-title">Distribuição e ambiente</h2>
                      <p className="adm-panel-sub">Configuração ativa do servidor multi-tenant.</p>
                    </div>
                  </div>

                  <dl className="adm-ledger">
                    <div>
                      <dt>Plano Autônomo</dt>
                      <dd className="adm-mono">{overview.breakdown.byPlan.autonomo}</dd>
                    </div>
                    <div>
                      <dt>Plano Clínica</dt>
                      <dd className="adm-mono">{overview.breakdown.byPlan.clinica}</dd>
                    </div>
                    <div>
                      <dt>Plano Enterprise</dt>
                      <dd className="adm-mono">{overview.breakdown.byPlan.enterprise}</dd>
                    </div>
                    <div>
                      <dt>Cadastros públicos</dt>
                      <dd>
                        <span
                          className={`adm-status ${overview.system.allowRegistration ? 'adm-status-active' : 'adm-status-suspended'}`}
                        >
                          {overview.system.allowRegistration ? 'Abertos' : 'Pausados'}
                        </span>
                      </dd>
                    </div>
                    <div>
                      <dt>Google OAuth 2.0</dt>
                      <dd>
                        <span
                          className={`adm-status ${overview.system.googleAuthEnabled ? 'adm-status-active' : 'adm-status-warn'}`}
                        >
                          {overview.system.googleAuthEnabled ? 'Configurado' : 'Pendente'}
                        </span>
                      </dd>
                    </div>
                    <div>
                      <dt>Owner</dt>
                      <dd className="adm-mono adm-ledger-email">{overview.ownerEmail}</dd>
                    </div>
                    <div>
                      <dt>Uptime do servidor</dt>
                      <dd className="adm-mono">{formatUptime(overview.system.uptimeSeconds)}</dd>
                    </div>
                  </dl>
                </div>
              </div>
            </>
          ) : null}
        </section>
      )}

      {/* TAB 2: CONSULTÓRIOS (TENANTS) */}
      {tab === 'tenants' && (
        <section className="adm-section" aria-label="Gestão de consultórios">
          <div className="adm-toolbar">
            <input
              type="search"
              className="input adm-search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Buscar por nome, e-mail, clínica ou subdomínio…"
              aria-label="Buscar consultórios"
            />

            <div className="adm-filter-group" role="group" aria-label="Filtrar por status">
              {(['all', 'active', 'suspended'] as const).map((st) => (
                <button
                  key={st}
                  type="button"
                  className={`adm-filter-btn ${statusFilter === st ? 'active' : ''}`}
                  onClick={() => setStatusFilter(st)}
                >
                  {st === 'all' ? 'Todos' : st === 'active' ? 'Ativos' : 'Suspensos'}
                </button>
              ))}
            </div>

            <select
              className="input adm-plan-select"
              aria-label="Filtrar por plano"
              value={planFilter}
              onChange={(e) => setPlanFilter(e.target.value as 'all' | PlanTier)}
            >
              <option value="all">Todos os planos</option>
              <option value="autonomo">Autônomo</option>
              <option value="clinica">Clínica</option>
              <option value="enterprise">Enterprise</option>
            </select>
          </div>

          <div className="adm-panel">
            {tenantsQuery.isLoading ? (
              <div className="adm-empty">Carregando consultórios…</div>
            ) : tenantsQuery.isError ? (
              <div className="callout callout-danger" role="alert">
                {tenantsQuery.error instanceof ApiError
                  ? tenantsQuery.error.message
                  : 'Não foi possível listar os consultórios.'}
              </div>
            ) : (tenantsQuery.data?.tenants.length ?? 0) === 0 ? (
              <div className="adm-empty">
                <p style={{ margin: '0 0 12px' }}>Nenhum consultório encontrado com os filtros atuais.</p>
                <button
                  type="button"
                  className="btn btn-outline btn-sm"
                  onClick={() => {
                    setSearch('');
                    setStatusFilter('all');
                    setPlanFilter('all');
                  }}
                >
                  Limpar filtros
                </button>
              </div>
            ) : (
              <div className="adm-table-wrap">
                <table className="adm-table">
                  <thead>
                    <tr>
                      <th>Consultório / Profissional</th>
                      <th>Plano / Papel</th>
                      <th>Status</th>
                      <th className="num">Uso clínico</th>
                      <th className="num">Sessões / Cadastro</th>
                      <th className="num">Ações</th>
                    </tr>
                  </thead>
                  <tbody>
                    {tenantsQuery.data!.tenants.map((t) => (
                      <tr key={t.id}>
                        <td>
                          <div className="adm-cell-primary">{t.clinic_name || t.name}</div>
                          <div className="adm-cell-sub adm-truncate" title={`${t.email} · ${t.subdomain}`}>
                            {t.email} · <span className="adm-mono">{t.subdomain}</span>
                          </div>
                        </td>
                        <td>
                          <div className="adm-cell-primary">{PLAN_LABELS[t.plan_tier]}</div>
                          <div className="adm-cell-sub">{ROLE_LABELS[t.role]}</div>
                        </td>
                        <td>
                          <span className={`adm-status adm-status-${t.status}`}>{STATUS_LABELS[t.status]}</span>
                        </td>
                        <td className="num adm-mono">
                          {t.metrics.patients} pac · {formatBytes(t.metrics.dbSizeBytes)}
                        </td>
                        <td className="num">
                          <div className="adm-mono">{t.active_sessions} ativa(s)</div>
                          <div className="adm-cell-sub adm-mono">{formatDateShortPt(t.created_at)}</div>
                        </td>
                        <td className="num">
                          <button
                            type="button"
                            className="adm-link-btn"
                            onClick={() => setSelectedTenant(t)}
                          >
                            Gerenciar
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </section>
      )}

      {/* TAB 3: LEADS COMERCIAIS (LANDING PAGE) */}
      {tab === 'inquiries' && (
        <section className="adm-section" aria-label="Solicitações comerciais de clínicas">
          <div className="adm-panel">
            <div className="adm-panel-head">
              <div>
                <h2 className="adm-panel-title">Leads de clínicas multiprofissionais</h2>
                <p className="adm-panel-sub">
                  Contatos enviados pelo formulário da landing page pública do NutriVínculo.
                </p>
              </div>
            </div>

            {inquiriesQuery.isLoading ? (
              <div className="adm-empty">Carregando solicitações…</div>
            ) : (inquiriesQuery.data?.inquiries.length ?? 0) === 0 ? (
              <div className="adm-empty">
                Nenhuma solicitação comercial recebida ainda. Quando uma clínica preencher o formulário na página
                inicial, o contato aparecerá aqui automaticamente.
              </div>
            ) : (
              <div className="adm-table-wrap">
                <table className="adm-table">
                  <thead>
                    <tr>
                      <th>Clínica / Responsável</th>
                      <th>Equipe</th>
                      <th>Recebido em</th>
                      <th>Status</th>
                      <th className="num">Ação</th>
                    </tr>
                  </thead>
                  <tbody>
                    {inquiriesQuery.data!.inquiries.map((lead) => (
                      <tr key={lead.id}>
                        <td>
                          <div className="adm-cell-primary">{lead.clinic_name}</div>
                          <div className="adm-cell-sub">
                            {lead.contact_name} · {lead.contact_email}
                          </div>
                        </td>
                        <td className="adm-mono">{lead.team_size} prof.</td>
                        <td className="adm-mono">{formatDateTimePt(lead.created_at)}</td>
                        <td>
                          <select
                            className="input adm-inline-select"
                            aria-label={`Status do lead ${lead.clinic_name}`}
                            value={lead.status}
                            disabled={updateInquiryMutation.isPending}
                            onChange={(e) =>
                              updateInquiryMutation.mutate({
                                id: lead.id,
                                status: e.target.value as InquiryStatus,
                              })
                            }
                          >
                            {(Object.keys(INQUIRY_STATUS_LABELS) as InquiryStatus[]).map((st) => (
                              <option key={st} value={st}>
                                {INQUIRY_STATUS_LABELS[st]}
                              </option>
                            ))}
                          </select>
                        </td>
                        <td className="num">
                          <button
                            type="button"
                            className="adm-link-btn"
                            onClick={() => openProvisionFromLead(lead)}
                          >
                            Provisionar
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </section>
      )}

      {/* TAB 4: SESSÕES ATIVAS */}
      {tab === 'sessions' && (
        <section className="adm-section" aria-label="Sessões autenticadas na plataforma">
          <div className="adm-panel">
            <div className="adm-panel-head">
              <div>
                <h2 className="adm-panel-title">Sessões autenticadas</h2>
                <p className="adm-panel-sub">
                  Monitore e encerre remotamente acessos ativos em qualquer consultório.
                </p>
              </div>
            </div>

            {sessionsQuery.isLoading ? (
              <div className="adm-empty">Carregando sessões…</div>
            ) : (sessionsQuery.data?.sessions.length ?? 0) === 0 ? (
              <div className="adm-empty">Nenhuma sessão ativa registrada.</div>
            ) : (
              <div className="adm-table-wrap">
                <table className="adm-table">
                  <thead>
                    <tr>
                      <th>Usuário</th>
                      <th>Subdomínio</th>
                      <th>Dispositivo</th>
                      <th className="num">Última atividade</th>
                      <th className="num">Expira em</th>
                      <th className="num">Ação</th>
                    </tr>
                  </thead>
                  <tbody>
                    {sessionsQuery.data!.sessions.map((s) => (
                      <tr key={s.id}>
                        <td>
                          <div className="adm-cell-primary">{s.user_name}</div>
                          <div className="adm-cell-sub">{s.user_email}</div>
                        </td>
                        <td className="adm-mono">{s.subdomain || '—'}</td>
                        <td>{summarizeUserAgent(s.user_agent)}</td>
                        <td className="num adm-mono">{formatDateTimePt(s.last_seen_at)}</td>
                        <td className="num adm-mono">{formatDateShortPt(s.expires_at)}</td>
                        <td className="num">
                          <button
                            type="button"
                            className="adm-link-btn adm-link-danger"
                            disabled={revokeSessionMutation.isPending}
                            onClick={() => revokeSessionMutation.mutate(s.id)}
                          >
                            Revogar
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </section>
      )}

      {/* TAB 5: CONFIGURAÇÕES E AUDITORIA */}
      {tab === 'settings' && (
        <section className="adm-section adm-settings-split" aria-label="Configurações globais e auditoria">
          <div className="adm-panel">
            <div className="adm-panel-head">
              <div>
                <h2 className="adm-panel-title">Controles globais do SaaS</h2>
                <p className="adm-panel-sub">
                  Alterações entram em vigor imediatamente para toda a plataforma.
                </p>
              </div>
            </div>

            <form onSubmit={handleSettingsSubmit} className="stack" style={{ gap: 16 }}>
              <label className="adm-toggle-row">
                <div>
                  <div style={{ fontWeight: 800, fontSize: 14 }}>Permitir novos cadastros públicos</div>
                  <div className="muted small">
                    Controla o cadastro pela página inicial, tela de login e criação automática via Google OAuth.
                  </div>
                </div>
                <input
                  type="checkbox"
                  checked={allowRegistration}
                  onChange={(e) => setAllowRegistration(e.target.checked)}
                />
              </label>

              <div className="field">
                <label htmlFor="adm-default-plan">Plano padrão para novas contas</label>
                <select
                  id="adm-default-plan"
                  className="input"
                  value={defaultPlan}
                  onChange={(e) => setDefaultPlan(e.target.value as PlanTier)}
                >
                  <option value="autonomo">Autônomo</option>
                  <option value="clinica">Clínica</option>
                  <option value="enterprise">Enterprise</option>
                </select>
              </div>

              <div className="field">
                <label htmlFor="adm-maintenance-notice">Aviso operacional global (opcional)</label>
                <textarea
                  id="adm-maintenance-notice"
                  className="input"
                  rows={2}
                  maxLength={240}
                  value={maintenanceNotice}
                  onChange={(e) => setMaintenanceNotice(e.target.value)}
                  placeholder="Deixe em branco quando não houver avisos de manutenção programada."
                />
              </div>

              <div>
                <button
                  type="submit"
                  className="btn btn-primary btn-sm"
                  disabled={saveSettingsMutation.isPending}
                >
                  {saveSettingsMutation.isPending ? 'Salvando…' : 'Salvar configurações'}
                </button>
              </div>
            </form>
          </div>

          <div className="adm-panel">
            <div className="adm-panel-head">
              <div>
                <h2 className="adm-panel-title">Registro de auditoria</h2>
                <p className="adm-panel-sub">Histórico imutável de ações administrativas realizadas no SaaS.</p>
              </div>
            </div>

            {auditQuery.isLoading ? (
              <div className="adm-empty">Carregando histórico…</div>
            ) : (auditQuery.data?.logs.length ?? 0) === 0 ? (
              <div className="adm-empty">
                Nenhuma ação administrativa registrada ainda. Alterações de planos, status ou configurações serão
                auditadas aqui.
              </div>
            ) : (
              <div className="adm-table-wrap">
                <table className="adm-table">
                  <thead>
                    <tr>
                      <th>Ação / Responsável</th>
                      <th className="num">Data</th>
                    </tr>
                  </thead>
                  <tbody>
                    {auditQuery.data!.logs.map((log) => (
                      <tr key={log.id}>
                        <td>
                          <div className="adm-cell-primary">{log.summary}</div>
                          <div className="adm-cell-sub">
                            Por {log.actor_email}
                            {log.target_email ? ` · Alvo: ${log.target_email}` : ''}
                          </div>
                        </td>
                        <td className="num adm-mono">{formatDateTimePt(log.created_at)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </section>
      )}

      {/* Modais de inspeção e provisionamento */}
      {selectedTenant && user && (
        <TenantInspectorModal
          tenant={selectedTenant}
          actorRole={user.role}
          actorId={user.id}
          baseDomain={baseDomain}
          onClose={() => setSelectedTenant(null)}
          onChanged={() => void invalidateAdmin()}
        />
      )}

      {createModalSeed.open && (
        <CreateTenantModal
          baseDomain={baseDomain}
          initialValues={createModalSeed}
          onClose={() => setCreateModalSeed({ open: false })}
          onCreated={() => void invalidateAdmin()}
        />
      )}
    </div>
  );
}
