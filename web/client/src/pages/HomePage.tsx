import { useQuery } from '@tanstack/react-query';
import {
  IoCalendarOutline,
  IoCheckboxOutline,
  IoCloudUploadOutline,
  IoPersonAddOutline,
  IoRestaurantOutline,
  IoStar,
} from 'react-icons/io5';
import { Link } from 'react-router-dom';
import { backupOverdue } from '@mobile/data/services/backupService';
import { CATALOG, catalogEntry, MODULES } from '@mobile/domain/catalog';
import { formatAge, formatTime, formatWeekday, initials } from '@mobile/lib/format';
import { api } from '../lib/api';
import { useAuth } from '../lib/auth';

function greeting(now: Date): string {
  const h = now.getHours();
  if (h < 12) return 'Bom dia';
  if (h < 18) return 'Boa tarde';
  return 'Boa noite';
}

const HONORIFICS = /^(dr\.?|dra\.?|prof\.?|profa\.?|nut\.?|nutri)$/i;

function firstNameOf(fullName: string): string {
  const parts = fullName.trim().split(/\s+/).filter(Boolean);
  if (parts.length > 1 && HONORIFICS.test(parts[0])) return parts[1];
  return parts[0] ?? '';
}

export function HomePage() {
  const { user } = useAuth();
  const { data, isLoading } = useQuery({
    queryKey: ['dashboard'],
    queryFn: api.dashboard,
  });

  const now = new Date();
  const firstName = firstNameOf(data?.settings.profile.name || user?.name || '');
  const needsBackup = data ? backupOverdue(data.settings.last_backup_at, now) : false;

  const quickSlugs = Array.from(new Set([...(data?.favorites ?? []), ...(data?.mostUsedSlugs ?? [])]))
    .map((slug) => catalogEntry(slug))
    .filter((entry): entry is NonNullable<typeof entry> => !!entry)
    .slice(0, 6);

  return (
    <div className="stack" style={{ gap: 18 }}>
      <div className="hero">
        <div>
          <h1>
            {greeting(now)}
            {firstName ? `, ${firstName}!` : '!'}
          </h1>
          <div className="hero-sub">{formatWeekday(now)}</div>
        </div>
        <div className="row">
          <div
            style={{
              background: 'rgba(255,255,255,0.16)',
              borderRadius: 14,
              padding: '10px 16px',
              textAlign: 'center',
              minWidth: 96,
            }}
          >
            <div style={{ fontSize: 22, fontWeight: 900 }} className="tabular">
              {data?.todayAppointments.length ?? '–'}
            </div>
            <div style={{ fontSize: 12, opacity: 0.9 }}>hoje</div>
          </div>
          <div
            style={{
              background: 'rgba(255,255,255,0.16)',
              borderRadius: 14,
              padding: '10px 16px',
              textAlign: 'center',
              minWidth: 96,
            }}
          >
            <div style={{ fontSize: 22, fontWeight: 900 }} className="tabular">
              {data?.openTasksCount ?? '–'}
            </div>
            <div style={{ fontSize: 12, opacity: 0.9 }}>tarefas</div>
          </div>
          <div
            style={{
              background: 'rgba(255,255,255,0.16)',
              borderRadius: 14,
              padding: '10px 16px',
              textAlign: 'center',
              minWidth: 96,
            }}
          >
            <div style={{ fontSize: 22, fontWeight: 900 }} className="tabular">
              {data?.patientCount ?? '–'}
            </div>
            <div style={{ fontSize: 12, opacity: 0.9 }}>pacientes</div>
          </div>
        </div>
      </div>

      {needsBackup && (
        <Link to="/backup" className="callout callout-warning" style={{ textDecoration: 'none' }}>
          <IoCloudUploadOutline size={22} style={{ flexShrink: 0, marginTop: 2 }} />
          <div>
            <strong>Faça um backup dos seus dados</strong>
            <div className="small">
              Exporte uma cópia cifrada (AES-256-GCM) compatível com o aplicativo Android/iOS.
            </div>
          </div>
        </Link>
      )}

      {/* Ações rápidas */}
      <div className="grid-4">
        <Link to="/pacientes?novo=1" className="list-item">
          <span className="row" style={{ fontWeight: 800 }}>
            <IoPersonAddOutline size={20} color="var(--primary)" /> Novo paciente
          </span>
        </Link>
        <Link to="/agenda?novo=1" className="list-item">
          <span className="row" style={{ fontWeight: 800 }}>
            <IoCalendarOutline size={20} color="var(--primary)" /> Agendar
          </span>
        </Link>
        <Link to="/tarefas?novo=1" className="list-item">
          <span className="row" style={{ fontWeight: 800 }}>
            <IoCheckboxOutline size={20} color="var(--primary)" /> Nova tarefa
          </span>
        </Link>
        <Link to="/planos?novo=1" className="list-item">
          <span className="row" style={{ fontWeight: 800 }}>
            <IoRestaurantOutline size={20} color="var(--primary)" /> Novo plano
          </span>
        </Link>
      </div>

      {/* Áreas de cálculo */}
      <section className="stack">
        <div className="row-between">
          <div>
            <h2 style={{ margin: 0, fontSize: 18, fontWeight: 900 }}>Calcular por área</h2>
            <div className="muted small">55 métodos científicos auditados em 4 áreas</div>
          </div>
          <Link to="/calculadoras" className="btn btn-soft btn-sm">
            Ver todas
          </Link>
        </div>

        <div className="grid-4">
          {MODULES.map((mod) => {
            const count = CATALOG.filter((c) => c.module === mod.key).length;
            return (
              <Link
                key={mod.key}
                to={`/calculadoras?area=${mod.key}`}
                className={`area-tile ${mod.colorKey}`}
              >
                <h3>{mod.label}</h3>
                <span>{count} métodos</span>
              </Link>
            );
          })}
        </div>
      </section>

      {quickSlugs.length > 0 && (
        <section className="card">
          <div className="card-title">
            <span>Acesso rápido (favoritas e mais usadas)</span>
            <Link to="/calculadoras" className="small">
              Todas →
            </Link>
          </div>
          <div className="grid-2">
            {quickSlugs.map((entry) => (
              <Link key={entry.slug} to={`/calculadora/${entry.slug}`} className="list-item">
                <div>
                  <div style={{ fontWeight: 800 }}>{entry.name}</div>
                  <div className="muted small">{entry.short_description}</div>
                </div>
                {data?.favorites.includes(entry.slug) && <IoStar size={16} color="var(--warning)" />}
              </Link>
            ))}
          </div>
        </section>
      )}

      <div className="grid-2">
        {/* Próximos atendimentos */}
        <section className="card">
          <div className="card-title">
            <span>Agenda de hoje e próximos</span>
            <Link to="/agenda" className="small">
              Abrir agenda →
            </Link>
          </div>
          {isLoading ? (
            <p className="muted small">Carregando…</p>
          ) : data?.upcomingAppointments.length ? (
            <div className="stack">
              {data.upcomingAppointments.map((a) => (
                <Link key={a.id} to="/agenda" className="list-item">
                  <div>
                    <div style={{ fontWeight: 800 }}>{a.title}</div>
                    <div className="muted small">
                      {formatTime(a.starts_at)} · {a.duration_minutes} min
                      {a.patient_name ? ` · ${a.patient_name}` : ''}
                    </div>
                  </div>
                  <span className="badge badge-primary">{a.status}</span>
                </Link>
              ))}
            </div>
          ) : (
            <p className="muted small">Agenda livre: nenhum compromisso futuro agendado.</p>
          )}
        </section>

        {/* Tarefas pendentes */}
        <section className="card">
          <div className="card-title">
            <span>Tarefas pendentes</span>
            <Link to="/tarefas" className="small">
              Ver todas →
            </Link>
          </div>
          {isLoading ? (
            <p className="muted small">Carregando…</p>
          ) : data?.openTasks.length ? (
            <div className="stack">
              {data.openTasks.map((t) => (
                <Link key={t.id} to="/tarefas" className="list-item">
                  <div>
                    <div style={{ fontWeight: 700 }}>{t.title}</div>
                    {t.notes && <div className="muted small">{t.notes}</div>}
                  </div>
                </Link>
              ))}
            </div>
          ) : (
            <p className="muted small">Nenhuma tarefa pendente.</p>
          )}
        </section>
      </div>

      {/* Pacientes recentes */}
      {data && data.recentPatients.length > 0 && (
        <section className="card">
          <div className="card-title">
            <span>Pacientes recentes</span>
            <Link to="/pacientes" className="small">
              Ver todos →
            </Link>
          </div>
          <div className="grid-2">
            {data.recentPatients.map((p) => (
              <Link key={p.id} to={`/paciente/${p.id}`} className="list-item">
                <div className="row">
                  <span className="avatar">{initials(p.name)}</span>
                  <div>
                    <div style={{ fontWeight: 800 }}>{p.name}</div>
                    <div className="muted small">
                      {formatAge(p.birth_date)} · {p.sex === 'female' ? 'Feminino' : 'Masculino'}
                    </div>
                  </div>
                </div>
              </Link>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
