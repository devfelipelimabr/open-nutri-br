import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useState, type FormEvent } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import changelog from '@mobile/data/changelog.json';
import licenses from '@mobile/data/licenses.json';
import type { ThemePreference } from '@mobile/data/repositories/settings';
import { CATALOG } from '@mobile/domain/catalog';
import { AUDIT_STATUS_LABELS } from '@mobile/domain/methodAudit';
import { formatDateTime } from '@mobile/lib/format';
import { toast } from '../components/ui';
import { api, ApiError } from '../lib/api';
import { useAuth, useSettings } from '../lib/auth';
import { useTheme } from '../lib/theme';

type Section = 'perfil' | 'seguranca' | 'referencias' | 'sobre';

export function MorePage() {
  const { user, logout, refresh } = useAuth();
  const { data: settingsData } = useSettings();
  const { preference, setPreference } = useTheme();
  const qc = useQueryClient();
  const navigate = useNavigate();

  const [section, setSection] = useState<Section>('perfil');

  // Profile form
  const [name, setName] = useState('');
  const [crnNumber, setCrnNumber] = useState('');
  const [crnState, setCrnState] = useState('');
  const [specialty, setSpecialty] = useState('');

  useEffect(() => {
    const p = settingsData?.settings.profile;
    if (!p) return;
    setName(p.name || user?.name || '');
    setCrnNumber(p.crn_number || '');
    setCrnState(p.crn_state || '');
    setSpecialty(p.specialty || '');
  }, [settingsData, user]);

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
  const [delPass, setDelPass] = useState('');

  const changePassword = useMutation({
    mutationFn: () => api.changePassword(currPass, newPass),
    onSuccess: () => {
      setCurrPass('');
      setNewPass('');
      toast.show('Senha alterada. Outras sessões foram encerradas.');
      void qc.invalidateQueries({ queryKey: ['sessions'] });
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
    mutationFn: () => api.deleteAccount(delPass),
    onSuccess: async () => {
      toast.show('Conta e banco de dados excluídos.');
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
      </div>

      {/* Atalhos extras no mobile */}
      <div className="chips">
        <Link to="/planos" className="chip">Planos alimentares</Link>
        <Link to="/alimentos" className="chip">Tabela TACO</Link>
        <Link to="/tarefas" className="chip">Tarefas</Link>
        <Link to="/ajuda" className="chip">Central de ajuda</Link>
        <Link to="/backup" className="chip">Backup cifrado</Link>
      </div>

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
        </div>
      )}

      {section === 'seguranca' && (
        <div className="stack">
          <form
            onSubmit={(e: FormEvent) => {
              e.preventDefault();
              changePassword.mutate();
            }}
            className="card stack"
          >
            <div className="card-title">Alterar senha</div>
            <div className="grid-2">
              <div className="field">
                <label>Senha atual</label>
                <input
                  className="input"
                  type="password"
                  required
                  value={currPass}
                  onChange={(e) => setCurrPass(e.target.value)}
                />
              </div>
              <div className="field">
                <label>Nova senha (mín. 8 caracteres)</label>
                <input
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
                Atualizar senha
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
                type="password"
                required
                placeholder="Confirme sua senha"
                value={delPass}
                onChange={(e) => setDelPass(e.target.value)}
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
            <div className="card-title">OpenNutri BR — Versão Web</div>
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
              OpenNutri BR é distribuído sob licença GNU GPL v3.0 ou posterior.
            </p>
          </div>
        </div>
      )}
    </div>
  );
}
