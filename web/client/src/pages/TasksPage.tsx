import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useState, type FormEvent } from 'react';
import { IoAddOutline, IoCheckmarkCircle, IoEllipseOutline, IoTrashOutline } from 'react-icons/io5';
import { useSearchParams } from 'react-router-dom';
import type { Task } from '@mobile/data/models';
import type { TaskFilter } from '@mobile/data/repositories/tasks';
import { formatDate } from '@mobile/lib/format';
import { EmptyState, Modal, toast } from '../components/ui';
import { api, ApiError } from '../lib/api';

export function TasksPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const [filter, setFilter] = useState<TaskFilter>('pendentes');
  const [modal, setModal] = useState<Task | 'new' | null>(null);
  const qc = useQueryClient();

  const { data, isLoading } = useQuery({
    queryKey: ['tasks', filter],
    queryFn: () => api.listTasks(filter),
  });

  const { data: patientsData } = useQuery({
    queryKey: ['patients', ''],
    queryFn: () => api.listPatients(''),
  });

  const [title, setTitle] = useState('');
  const [notes, setNotes] = useState('');
  const [dueAt, setDueAt] = useState('');
  const [patientId, setPatientId] = useState('');

  const openModal = (item: Task | 'new') => {
    if (item === 'new') {
      setTitle('');
      setNotes('');
      setDueAt('');
      setPatientId('');
    } else {
      setTitle(item.title);
      setNotes(item.notes ?? '');
      setDueAt(item.due_at ? item.due_at.slice(0, 10) : '');
      setPatientId(item.patient_id ?? '');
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

  const saveTask = useMutation({
    mutationFn: () => {
      const payload = {
        title: title.trim(),
        notes: notes.trim() || null,
        due_at: dueAt ? `${dueAt}T12:00:00.000Z` : null,
        patient_id: patientId || null,
      };
      if (modal && modal !== 'new') return api.updateTask(modal.id, payload);
      return api.createTask(payload);
    },
    onSuccess: () => {
      toast.show('Tarefa salva.');
      setModal(null);
      void qc.invalidateQueries({ queryKey: ['tasks'] });
      void qc.invalidateQueries({ queryKey: ['dashboard'] });
    },
    onError: (err) => toast.error(err instanceof ApiError ? err.message : 'Erro ao salvar tarefa.'),
  });

  const toggleDone = useMutation({
    mutationFn: ({ id, done }: { id: string; done: boolean }) => api.setTaskDone(id, done),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ['tasks'] });
      void qc.invalidateQueries({ queryKey: ['dashboard'] });
    },
  });

  const removeTask = useMutation({
    mutationFn: (id: string) => api.deleteTask(id),
    onSuccess: () => {
      toast.show('Tarefa excluída.');
      void qc.invalidateQueries({ queryKey: ['tasks'] });
      void qc.invalidateQueries({ queryKey: ['dashboard'] });
    },
  });

  const tasks = data?.tasks ?? [];

  return (
    <div className="stack" style={{ gap: 16 }}>
      <div className="page-header">
        <div>
          <h1>Tarefas</h1>
          <p>Pendências do consultório, retornos e entregas de planos.</p>
        </div>
        <button type="button" className="btn btn-primary" onClick={() => openModal('new')}>
          <IoAddOutline size={18} /> Nova tarefa
        </button>
      </div>

      <div className="tabs">
        {(['pendentes', 'concluidas', 'todas'] as TaskFilter[]).map((f) => (
          <button key={f} type="button" className={`tab ${filter === f ? 'active' : ''}`} onClick={() => setFilter(f)}>
            {f === 'pendentes' ? 'Pendentes' : f === 'concluidas' ? 'Concluídas' : 'Todas'}
          </button>
        ))}
      </div>

      {isLoading ? (
        <div className="card muted small">Carregando tarefas…</div>
      ) : tasks.length === 0 ? (
        <EmptyState
          title={filter === 'pendentes' ? 'Nenhuma tarefa pendente' : 'Nenhuma tarefa nesta lista'}
          action={
            filter === 'pendentes' && (
              <button type="button" className="btn btn-primary" onClick={() => openModal('new')}>
                <IoAddOutline size={18} /> Criar tarefa
              </button>
            )
          }
        />
      ) : (
        <div className="stack">
          {tasks.map((t) => (
            <div key={t.id} className="list-item">
              <div className="row" style={{ flex: 1 }}>
                <button
                  type="button"
                  className="btn btn-ghost btn-icon"
                  aria-label={t.done ? 'Reabrir tarefa' : 'Concluir tarefa'}
                  onClick={() => toggleDone.mutate({ id: t.id, done: !t.done })}
                >
                  {t.done ? <IoCheckmarkCircle size={22} color="var(--success)" /> : <IoEllipseOutline size={22} />}
                </button>
                <div style={{ flex: 1, cursor: 'pointer' }} onClick={() => openModal(t)}>
                  <div
                    style={{
                      fontWeight: 800,
                      textDecoration: t.done ? 'line-through' : 'none',
                      opacity: t.done ? 0.65 : 1,
                    }}
                  >
                    {t.title}
                  </div>
                  <div className="muted small">
                    {t.due_at ? `Prazo: ${formatDate(t.due_at)}` : 'Sem prazo'}
                    {t.notes ? ` · ${t.notes}` : ''}
                  </div>
                </div>
              </div>
              <button
                type="button"
                className="btn btn-danger-soft btn-icon"
                aria-label="Excluir tarefa"
                onClick={() => {
                  if (window.confirm('Excluir tarefa?')) removeTask.mutate(t.id);
                }}
              >
                <IoTrashOutline size={16} />
              </button>
            </div>
          ))}
        </div>
      )}

      <Modal
        open={modal !== null}
        title={modal === 'new' ? 'Nova tarefa' : 'Editar tarefa'}
        onClose={() => setModal(null)}
      >
        <form
          onSubmit={(e: FormEvent) => {
            e.preventDefault();
            saveTask.mutate();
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
              placeholder="Ex.: Enviar plano alimentar revisado"
            />
          </div>
          <div className="grid-2">
            <div className="field">
              <label>Prazo (opcional)</label>
              <input className="input" type="date" value={dueAt} onChange={(e) => setDueAt(e.target.value)} />
            </div>
            <div className="field">
              <label>Paciente (opcional)</label>
              <select className="select" value={patientId} onChange={(e) => setPatientId(e.target.value)}>
                <option value="">Sem vínculo</option>
                {(patientsData?.patients ?? []).map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
              </select>
            </div>
          </div>
          <div className="field">
            <label>Notas</label>
            <textarea className="textarea" value={notes} onChange={(e) => setNotes(e.target.value)} />
          </div>
          <div className="row" style={{ justifyContent: 'flex-end' }}>
            <button type="button" className="btn btn-outline" onClick={() => setModal(null)}>
              Cancelar
            </button>
            <button type="submit" className="btn btn-primary" disabled={saveTask.isPending}>
              Salvar
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
