import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { IoAddOutline, IoChevronBack, IoChevronForward, IoTrashOutline } from 'react-icons/io5';
import { useSearchParams } from 'react-router-dom';
import type { AppointmentStatus } from '@mobile/data/models';
import type { AppointmentWithPatient } from '@mobile/data/repositories/appointments';
import { formatMonth, formatTime, isSameDay, toDateOnly } from '@mobile/lib/format';
import { EmptyState, Modal, toast } from '../components/ui';
import { api, ApiError } from '../lib/api';

const WEEKDAYS = ['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb'];
const STATUS_LABELS: Record<AppointmentStatus, string> = {
  agendado: 'Agendado',
  realizado: 'Realizado',
  cancelado: 'Cancelado',
  faltou: 'Faltou',
};

function toLocalDateTime(date: Date): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

export function AgendaPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const qc = useQueryClient();

  const today = useMemo(() => new Date(), []);
  const [cursor, setCursor] = useState(() => new Date(today.getFullYear(), today.getMonth(), 1));
  const [selectedDay, setSelectedDay] = useState<Date>(today);
  const [modal, setModal] = useState<AppointmentWithPatient | 'new' | null>(null);

  const monthStart = new Date(cursor.getFullYear(), cursor.getMonth(), 1);
  const monthEnd = new Date(cursor.getFullYear(), cursor.getMonth() + 1, 1);

  const { data } = useQuery({
    queryKey: ['appointments', monthStart.toISOString(), monthEnd.toISOString()],
    queryFn: () => api.listAppointments({ from: monthStart.toISOString(), to: monthEnd.toISOString() }),
  });

  const { data: patientsData } = useQuery({
    queryKey: ['patients', ''],
    queryFn: () => api.listPatients(''),
  });

  // Form state
  const [title, setTitle] = useState('');
  const [patientId, setPatientId] = useState('');
  const [startsAt, setStartsAt] = useState('');
  const [duration, setDuration] = useState('60');
  const [location, setLocation] = useState('');
  const [notes, setNotes] = useState('');

  const openModal = (item: AppointmentWithPatient | 'new') => {
    if (item === 'new') {
      const base = new Date(selectedDay);
      base.setHours(9, 0, 0, 0);
      setTitle('');
      setPatientId('');
      setStartsAt(toLocalDateTime(base));
      setDuration('60');
      setLocation('');
      setNotes('');
    } else {
      setTitle(item.title);
      setPatientId(item.patient_id ?? '');
      setStartsAt(toLocalDateTime(new Date(item.starts_at)));
      setDuration(String(item.duration_minutes));
      setLocation(item.location ?? '');
      setNotes(item.notes ?? '');
    }
    setModal(item);
  };

  useEffect(() => {
    if (searchParams.get('novo') === '1') {
      openModal('new');
      searchParams.delete('novo');
      setSearchParams(searchParams, { replace: true });
    }
  }, [searchParams, setSearchParams]);

  const saveAppointment = useMutation({
    mutationFn: async () => {
      const payload = {
        title: title.trim(),
        patient_id: patientId || null,
        starts_at: new Date(startsAt).toISOString(),
        duration_minutes: Number(duration) || 60,
        location: location.trim() || null,
        notes: notes.trim() || null,
      };
      if (modal && modal !== 'new') await api.updateAppointment(modal.id, payload);
      else await api.createAppointment(payload);
    },
    onSuccess: () => {
      toast.show('Compromisso salvo.');
      setModal(null);
      void qc.invalidateQueries({ queryKey: ['appointments'] });
      void qc.invalidateQueries({ queryKey: ['dashboard'] });
    },
    onError: (err) => toast.error(err instanceof ApiError ? err.message : 'Erro ao salvar compromisso.'),
  });

  const setStatus = useMutation({
    mutationFn: ({ id, status }: { id: string; status: AppointmentStatus }) => api.setAppointmentStatus(id, status),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ['appointments'] });
      void qc.invalidateQueries({ queryKey: ['dashboard'] });
    },
  });

  const remove = useMutation({
    mutationFn: (id: string) => api.deleteAppointment(id),
    onSuccess: () => {
      toast.show('Compromisso excluído.');
      void qc.invalidateQueries({ queryKey: ['appointments'] });
      void qc.invalidateQueries({ queryKey: ['dashboard'] });
    },
  });

  const appointments = data?.appointments ?? [];
  const daysWithEvents = useMemo(() => new Set(appointments.map((a) => toDateOnly(new Date(a.starts_at)))), [appointments]);

  const calendarDays = useMemo(() => {
    const firstWeekday = monthStart.getDay();
    const start = new Date(monthStart);
    start.setDate(start.getDate() - firstWeekday);
    return Array.from({ length: 42 }, (_, i) => {
      const d = new Date(start);
      d.setDate(start.getDate() + i);
      return d;
    });
  }, [cursor]);

  const dayEvents = appointments.filter((a) => isSameDay(new Date(a.starts_at), selectedDay));

  return (
    <div className="stack" style={{ gap: 16 }}>
      <div className="page-header">
        <div>
          <h1>Agenda</h1>
          <p>Consultas, retornos e compromissos clínicos.</p>
        </div>
        <button type="button" className="btn btn-primary" onClick={() => openModal('new')}>
          <IoAddOutline size={18} /> Novo compromisso
        </button>
      </div>

      <div className="grid-2" style={{ alignItems: 'start' }}>
        {/* Calendário mensal */}
        <div className="card stack">
          <div className="row-between">
            <button
              type="button"
              className="btn btn-outline btn-icon"
              aria-label="Mês anterior"
              onClick={() => setCursor(new Date(cursor.getFullYear(), cursor.getMonth() - 1, 1))}
            >
              <IoChevronBack size={18} />
            </button>
            <strong style={{ fontSize: 16 }}>{formatMonth(cursor)}</strong>
            <button
              type="button"
              className="btn btn-outline btn-icon"
              aria-label="Próximo mês"
              onClick={() => setCursor(new Date(cursor.getFullYear(), cursor.getMonth() + 1, 1))}
            >
              <IoChevronForward size={18} />
            </button>
          </div>

          <div className="cal-grid">
            {WEEKDAYS.map((w) => (
              <div key={w} className="subtle" style={{ textAlign: 'center', fontSize: 12, fontWeight: 800, padding: 4 }}>
                {w}
              </div>
            ))}
            {calendarDays.map((d) => {
              const outside = d.getMonth() !== cursor.getMonth();
              const isToday = isSameDay(d, today);
              const isSelected = isSameDay(d, selectedDay);
              const hasDot = daysWithEvents.has(toDateOnly(d));
              return (
                <button
                  key={d.toISOString()}
                  type="button"
                  className={`cal-day ${outside ? 'outside' : ''} ${isToday ? 'today' : ''} ${isSelected ? 'selected' : ''}`}
                  onClick={() => setSelectedDay(d)}
                >
                  <span>{d.getDate()}</span>
                  {hasDot && <span className="cal-dot" />}
                </button>
              );
            })}
          </div>
        </div>

        {/* Compromissos do dia selecionado */}
        <div className="stack">
          <div className="row-between">
            <h2 style={{ margin: 0, fontSize: 17, fontWeight: 900 }}>
              {selectedDay.toLocaleDateString('pt-BR', { weekday: 'long', day: 'numeric', month: 'long' })}
            </h2>
            <span className="subtle small tabular" style={{ fontWeight: 700 }}>
              {dayEvents.length === 1 ? '1 compromisso' : `${dayEvents.length} compromissos`}
            </span>
          </div>

          {dayEvents.length === 0 ? (
            <EmptyState
              title="Agenda livre neste dia"
              action={
                <button type="button" className="btn btn-soft btn-sm" onClick={() => openModal('new')}>
                  <IoAddOutline size={16} /> Agendar neste dia
                </button>
              }
            />
          ) : (
            dayEvents.map((a) => (
              <div key={a.id} className="card stack" style={{ gap: 10 }}>
                <div className="row-between">
                  <div>
                    <strong>{a.title}</strong>
                    <div className="muted small">
                      {formatTime(a.starts_at)} · {a.duration_minutes} min
                      {a.patient_name ? ` · ${a.patient_name}` : ''}
                      {a.location ? ` · ${a.location}` : ''}
                    </div>
                  </div>
                  <div className="row">
                    <button type="button" className="btn btn-outline btn-sm" onClick={() => openModal(a)}>
                      Editar
                    </button>
                    <button
                      type="button"
                      className="btn btn-danger-soft btn-sm"
                      onClick={() => {
                        if (window.confirm('Excluir compromisso?')) remove.mutate(a.id);
                      }}
                    >
                      <IoTrashOutline size={15} />
                    </button>
                  </div>
                </div>

                {a.notes && <div className="small muted">{a.notes}</div>}

                <div className="chips">
                  {(['agendado', 'realizado', 'cancelado', 'faltou'] as AppointmentStatus[]).map((st) => (
                    <button
                      key={st}
                      type="button"
                      className={`chip ${a.status === st ? 'selected' : ''}`}
                      onClick={() => setStatus.mutate({ id: a.id, status: st })}
                    >
                      {STATUS_LABELS[st]}
                    </button>
                  ))}
                </div>
              </div>
            ))
          )}
        </div>
      </div>

      <Modal
        open={modal !== null}
        title={modal === 'new' ? 'Novo compromisso' : 'Editar compromisso'}
        onClose={() => setModal(null)}
      >
        <form
          onSubmit={(e: FormEvent) => {
            e.preventDefault();
            saveAppointment.mutate();
          }}
          className="stack"
        >
          <div className="field">
            <label>Título *</label>
            <input
              className="input"
              required
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="Ex.: Consulta inicial, Retorno..."
            />
          </div>

          <div className="field">
            <label>Paciente (opcional)</label>
            <select className="select" value={patientId} onChange={(e) => setPatientId(e.target.value)}>
              <option value="">Sem vínculo com paciente</option>
              {(patientsData?.patients ?? []).map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </select>
          </div>

          <div className="grid-2">
            <div className="field">
              <label>Data e hora *</label>
              <input
                className="input"
                type="datetime-local"
                required
                value={startsAt}
                onChange={(e) => setStartsAt(e.target.value)}
              />
            </div>
            <div className="field">
              <label>Duração (minutos)</label>
              <input
                className="input"
                type="number"
                min={5}
                max={720}
                value={duration}
                onChange={(e) => setDuration(e.target.value)}
              />
            </div>
          </div>

          <div className="field">
            <label>Local / link da teleconsulta</label>
            <input className="input" value={location} onChange={(e) => setLocation(e.target.value)} />
          </div>

          <div className="field">
            <label>Observações</label>
            <textarea className="textarea" value={notes} onChange={(e) => setNotes(e.target.value)} />
          </div>

          <div className="row" style={{ justifyContent: 'flex-end' }}>
            <button type="button" className="btn btn-outline" onClick={() => setModal(null)}>
              Cancelar
            </button>
            <button type="submit" className="btn btn-primary" disabled={saveAppointment.isPending}>
              Salvar
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
