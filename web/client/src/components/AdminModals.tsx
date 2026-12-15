import { useEffect, useState, type FormEvent } from 'react';
import {
  api,
  ApiError,
  type AccountStatus,
  type AdminTenantItem,
  type PlanTier,
  type UserRole,
} from '../lib/api';
import { formatBytes, formatDateTimePt, ROLE_LABELS } from '../lib/adminFormat';
import { normalizeRootDomain, normalizeSlugClient } from '../lib/tenantContext';
import { toast } from './ui';

interface TenantInspectorModalProps {
  tenant: AdminTenantItem;
  actorRole: UserRole;
  actorId: string;
  baseDomain: string | null;
  onClose: () => void;
  onChanged: () => void;
}

export function TenantInspectorModal({
  tenant,
  actorRole,
  actorId,
  baseDomain,
  onClose,
  onChanged,
}: TenantInspectorModalProps) {
  const [planTier, setPlanTier] = useState<PlanTier>(tenant.plan_tier);
  const [role, setRole] = useState<UserRole>(tenant.role);
  const [status, setStatus] = useState<AccountStatus>(tenant.status);
  const [clinicName, setClinicName] = useState(tenant.clinic_name ?? '');
  const [adminNotes, setAdminNotes] = useState(tenant.admin_notes ?? '');
  const [saving, setSaving] = useState(false);
  const [revoking, setRevoking] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const isOwnerTarget = tenant.role === 'owner';
  const isSelf = tenant.id === actorId;
  const canEditRole = actorRole === 'owner' && !isOwnerTarget && !isSelf;
  const canSuspendOrDelete = !isOwnerTarget && !isSelf && (actorRole === 'owner' || tenant.role === 'member');
  const rootDomain = normalizeRootDomain(baseDomain);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const handleSave = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setSaving(true);
    try {
      await api.adminUpdateTenant(tenant.id, {
        plan_tier: planTier,
        ...(canEditRole ? { role } : {}),
        ...(canSuspendOrDelete ? { status } : {}),
        clinic_name: clinicName.trim() || null,
        admin_notes: adminNotes.trim() || null,
      });
      toast.show(`Consultório ${tenant.subdomain} atualizado.`);
      onChanged();
      onClose();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Não foi possível salvar as alterações.');
    } finally {
      setSaving(false);
    }
  };

  const handleRevokeSessions = async () => {
    setError(null);
    setRevoking(true);
    try {
      const res = await api.adminRevokeTenantSessions(tenant.id);
      toast.show(
        res.revoked > 0
          ? `${res.revoked} sessão(ões) encerrada(s) para ${tenant.email}.`
          : 'Nenhuma sessão ativa encontrada para esta conta.',
      );
      onChanged();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Falha ao revogar sessões.');
    } finally {
      setRevoking(false);
    }
  };

  const handleDelete = async () => {
    setError(null);
    setDeleting(true);
    try {
      await api.adminDeleteTenant(tenant.id);
      toast.show(`Consultório ${tenant.subdomain} excluído permanentemente.`);
      onChanged();
      onClose();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Não foi possível excluir a conta.');
      setDeleting(false);
    }
  };

  return (
    <div
      className="modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-labelledby="adm-inspector-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="modal adm-modal">
        <div className="adm-modal-head">
          <div>
            <div className="adm-meta-line">
              <span>{ROLE_LABELS[tenant.role]}</span>
              <span aria-hidden="true">·</span>
              <span className="adm-mono">{tenant.subdomain}.{rootDomain}</span>
            </div>
            <h2 id="adm-inspector-title" className="adm-modal-title">
              {tenant.clinic_name || tenant.name}
            </h2>
            <p className="muted small" style={{ margin: '2px 0 0' }}>
              {tenant.name} · {tenant.email}
            </p>
          </div>
          <button type="button" className="btn btn-outline btn-sm" onClick={onClose}>
            Fechar
          </button>
        </div>

        <dl className="adm-metrics-strip">
          <div>
            <dt>Pacientes</dt>
            <dd className="adm-mono">{tenant.metrics.patients}</dd>
          </div>
          <div>
            <dt>Consultas</dt>
            <dd className="adm-mono">{tenant.metrics.consultations}</dd>
          </div>
          <div>
            <dt>Planos</dt>
            <dd className="adm-mono">{tenant.metrics.mealPlans}</dd>
          </div>
          <div>
            <dt>Cálculos</dt>
            <dd className="adm-mono">{tenant.metrics.calculations}</dd>
          </div>
          <div>
            <dt>SQLite</dt>
            <dd className="adm-mono">{formatBytes(tenant.metrics.dbSizeBytes)}</dd>
          </div>
        </dl>

        <div className="adm-meta-line" style={{ marginBottom: 16 }}>
          <span>Cadastro: {formatDateTimePt(tenant.created_at)}</span>
          <span aria-hidden="true">·</span>
          <span>Último acesso: {formatDateTimePt(tenant.last_seen_at)}</span>
          <span aria-hidden="true">·</span>
          <span>Sessões ativas: {tenant.active_sessions}</span>
        </div>

        <form onSubmit={handleSave} className="stack" style={{ gap: 14 }}>
          <div className="adm-form-grid">
            <div className="field">
              <label htmlFor="adm-edit-plan">Plano do consultório</label>
              <select
                id="adm-edit-plan"
                className="input"
                value={planTier}
                onChange={(e) => setPlanTier(e.target.value as PlanTier)}
              >
                <option value="autonomo">Autônomo</option>
                <option value="clinica">Clínica</option>
                <option value="enterprise">Enterprise</option>
              </select>
            </div>

            <div className="field">
              <label htmlFor="adm-edit-status">Status de acesso</label>
              <select
                id="adm-edit-status"
                className="input"
                value={status}
                disabled={!canSuspendOrDelete}
                onChange={(e) => setStatus(e.target.value as AccountStatus)}
              >
                <option value="active">Ativo</option>
                <option value="suspended">Suspenso (revoga sessões)</option>
              </select>
            </div>
          </div>

          <div className="adm-form-grid">
            <div className="field">
              <label htmlFor="adm-edit-role">Papel na plataforma</label>
              <select
                id="adm-edit-role"
                className="input"
                value={role}
                disabled={!canEditRole}
                onChange={(e) => setRole(e.target.value as UserRole)}
              >
                {isOwnerTarget ? (
                  <option value="owner">Owner (proprietário do SaaS)</option>
                ) : (
                  <>
                    <option value="member">Profissional (padrão)</option>
                    <option value="admin">Administrador do SaaS</option>
                  </>
                )}
              </select>
            </div>

            <div className="field">
              <label htmlFor="adm-edit-clinic">Nome da clínica</label>
              <input
                id="adm-edit-clinic"
                className="input"
                type="text"
                maxLength={80}
                value={clinicName}
                onChange={(e) => setClinicName(e.target.value)}
                placeholder="Nome comercial opcional"
              />
            </div>
          </div>

          <div className="field">
            <label htmlFor="adm-edit-notes">Observações internas (visível apenas para administração)</label>
            <textarea
              id="adm-edit-notes"
              className="input"
              rows={2}
              maxLength={500}
              value={adminNotes}
              onChange={(e) => setAdminNotes(e.target.value)}
              placeholder="Ex.: migração assistida concluída, contrato anual, contato preferencial..."
            />
          </div>

          {error && (
            <div className="callout callout-danger" role="alert">
              {error}
            </div>
          )}

          <div className="adm-modal-actions">
            <button
              type="button"
              className="btn btn-outline btn-sm"
              onClick={handleRevokeSessions}
              disabled={revoking || saving}
            >
              {revoking ? 'Encerrando…' : 'Encerrar sessões'}
            </button>
            <button type="submit" className="btn btn-primary btn-sm" disabled={saving}>
              {saving ? 'Salvando…' : 'Salvar alterações'}
            </button>
          </div>
        </form>

        {canSuspendOrDelete && (
          <div className="adm-danger-zone">
            {!confirmDelete ? (
              <div className="row-between" style={{ gap: 12, flexWrap: 'wrap' }}>
                <div>
                  <div style={{ fontWeight: 800, fontSize: 13.5 }}>Exclusão definitiva do consultório</div>
                  <div className="muted small">
                    Remove a conta e apaga permanentemente o arquivo SQLite isolado deste profissional.
                  </div>
                </div>
                <button
                  type="button"
                  className="btn btn-outline btn-sm adm-btn-danger-outline"
                  onClick={() => setConfirmDelete(true)}
                >
                  Excluir consultório
                </button>
              </div>
            ) : (
              <div className="stack" style={{ gap: 10 }}>
                <div style={{ fontWeight: 800, fontSize: 13.5, color: 'var(--danger)' }}>
                  Confirmar exclusão permanente de {tenant.email}? Esta ação não pode ser desfeita.
                </div>
                <div className="row" style={{ gap: 8 }}>
                  <button
                    type="button"
                    className="btn btn-sm adm-btn-danger"
                    disabled={deleting}
                    onClick={handleDelete}
                  >
                    {deleting ? 'Excluindo…' : 'Sim, excluir permanentemente'}
                  </button>
                  <button
                    type="button"
                    className="btn btn-outline btn-sm"
                    disabled={deleting}
                    onClick={() => setConfirmDelete(false)}
                  >
                    Cancelar
                  </button>
                </div>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}

interface CreateTenantModalProps {
  baseDomain: string | null;
  initialValues?: { name?: string; email?: string; clinicName?: string; planTier?: PlanTier };
  onClose: () => void;
  onCreated: () => void;
}

export function CreateTenantModal({
  baseDomain,
  initialValues,
  onClose,
  onCreated,
}: CreateTenantModalProps) {
  const [name, setName] = useState(initialValues?.name ?? '');
  const [email, setEmail] = useState(initialValues?.email ?? '');
  const [password, setPassword] = useState('');
  const [clinicName, setClinicName] = useState(initialValues?.clinicName ?? '');
  const [subdomain, setSubdomain] = useState(() =>
    initialValues?.clinicName ? normalizeSlugClient(initialValues.clinicName).replace(/-+$/, '') : '',
  );
  const [planTier, setPlanTier] = useState<PlanTier>(initialValues?.planTier ?? 'clinica');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const suffix = `.${normalizeRootDomain(baseDomain)}`;

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      const res = await api.adminCreateTenant({
        name: name.trim(),
        email: email.trim(),
        password,
        clinicName: clinicName.trim() || undefined,
        subdomain: subdomain.trim() || undefined,
        planTier,
      });
      toast.show(`Consultório ${res.tenant.subdomain} provisionado com sucesso.`);
      onCreated();
      onClose();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Não foi possível criar o consultório.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      className="modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-labelledby="adm-create-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="modal adm-modal">
        <div className="adm-modal-head">
          <div>
            <h2 id="adm-create-title" className="adm-modal-title">
              Provisionar novo consultório
            </h2>
            <p className="muted small" style={{ margin: '2px 0 0' }}>
              Cria a conta, reserva o subdomínio e inicializa o banco SQLite isolado do cliente.
            </p>
          </div>
          <button type="button" className="btn btn-outline btn-sm" onClick={onClose}>
            Fechar
          </button>
        </div>

        <form onSubmit={handleSubmit} className="stack" style={{ gap: 14 }}>
          <div className="adm-form-grid">
            <div className="field">
              <label htmlFor="adm-new-name">Nome do profissional</label>
              <input
                id="adm-new-name"
                className="input"
                type="text"
                required
                minLength={2}
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Ex.: Dra. Mariana Costa"
              />
            </div>
            <div className="field">
              <label htmlFor="adm-new-email">E-mail de acesso</label>
              <input
                id="adm-new-email"
                className="input"
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="mariana@clinica.com.br"
              />
            </div>
          </div>

          <div className="adm-form-grid">
            <div className="field">
              <label htmlFor="adm-new-clinic">Nome da clínica (opcional)</label>
              <input
                id="adm-new-clinic"
                className="input"
                type="text"
                maxLength={80}
                value={clinicName}
                onChange={(e) => setClinicName(e.target.value)}
                placeholder="Ex.: Instituto Raiz"
              />
            </div>
            <div className="field">
              <label htmlFor="adm-new-plan">Plano inicial</label>
              <select
                id="adm-new-plan"
                className="input"
                value={planTier}
                onChange={(e) => setPlanTier(e.target.value as PlanTier)}
              >
                <option value="autonomo">Autônomo</option>
                <option value="clinica">Clínica</option>
                <option value="enterprise">Enterprise</option>
              </select>
            </div>
          </div>

          <div className="field">
            <label htmlFor="adm-new-subdomain">Subdomínio exclusivo (opcional — gerado se vazio)</label>
            <div className="subdomain-group">
              <input
                id="adm-new-subdomain"
                className="input"
                type="text"
                maxLength={40}
                value={subdomain}
                onChange={(e) => setSubdomain(normalizeSlugClient(e.target.value))}
                placeholder="instituto-raiz"
              />
              <span className="subdomain-suffix">{suffix}</span>
            </div>
          </div>

          <div className="field">
            <label htmlFor="adm-new-password">Senha inicial provisória (mínimo 8 caracteres)</label>
            <input
              id="adm-new-password"
              className="input"
              type="password"
              required
              minLength={8}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="Mínimo 8 caracteres"
            />
          </div>

          {error && (
            <div className="callout callout-danger" role="alert">
              {error}
            </div>
          )}

          <div className="adm-modal-actions">
            <button type="button" className="btn btn-outline btn-sm" onClick={onClose}>
              Cancelar
            </button>
            <button type="submit" className="btn btn-primary btn-sm" disabled={submitting}>
              {submitting ? 'Provisionando…' : 'Criar consultório'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
