import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useState, type FormEvent } from 'react';
import { IoAddOutline, IoRestaurantOutline } from 'react-icons/io5';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import type { MealPlanKind } from '@mobile/data/models';
import { formatDate, formatNumber } from '@mobile/lib/format';
import { EmptyState, Modal, toast } from '../components/ui';
import { api, ApiError } from '../lib/api';

export function MealPlansPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const [modalOpen, setModalOpen] = useState(searchParams.get('novo') === '1');
  const [patientId, setPatientId] = useState(searchParams.get('patientId') ?? '');
  const [kind, setKind] = useState<MealPlanKind>('plano');
  const [title, setTitle] = useState('');
  const [targetKcal, setTargetKcal] = useState('');
  const [referenceDate, setReferenceDate] = useState(new Date().toISOString().slice(0, 10));

  const navigate = useNavigate();
  const qc = useQueryClient();

  useEffect(() => {
    if (searchParams.get('novo') === '1') {
      setModalOpen(true);
      if (searchParams.get('patientId')) setPatientId(searchParams.get('patientId')!);
      searchParams.delete('novo');
      setSearchParams(searchParams, { replace: true });
    }
  }, [searchParams, setSearchParams]);

  const { data, isLoading } = useQuery({
    queryKey: ['meal-plans'],
    queryFn: () => api.listMealPlans(),
  });

  const { data: patientsData } = useQuery({
    queryKey: ['patients', ''],
    queryFn: () => api.listPatients(''),
  });

  const createPlan = useMutation({
    mutationFn: () =>
      api.createMealPlan({
        patient_id: patientId || null,
        kind,
        title: title.trim() || (kind === 'plano' ? 'Plano alimentar' : 'Recordatório 24 h'),
        target_kcal: targetKcal.trim() ? Number(targetKcal.replace(',', '.')) || null : null,
        reference_date: referenceDate || null,
      }),
    onSuccess: (res) => {
      toast.show('Plano criado.');
      setModalOpen(false);
      setTitle('');
      setTargetKcal('');
      void qc.invalidateQueries({ queryKey: ['meal-plans'] });
      navigate(`/plano/${res.id}`);
    },
    onError: (err) => toast.error(err instanceof ApiError ? err.message : 'Erro ao criar plano.'),
  });

  const plans = data?.mealPlans ?? [];

  return (
    <div className="stack" style={{ gap: 16 }}>
      <div className="page-header">
        <div>
          <h1>Planos alimentares e recordatórios</h1>
          <p>Composição nutricional com os 597 alimentos da TACO (4ª edição, NEPA-UNICAMP).</p>
        </div>
        <button type="button" className="btn btn-primary" onClick={() => setModalOpen(true)}>
          <IoAddOutline size={18} /> Novo plano / recordatório
        </button>
      </div>

      {isLoading ? (
        <div className="card muted small">Carregando planos…</div>
      ) : plans.length === 0 ? (
        <EmptyState
          title="Nenhum plano alimentar criado"
          description="Monte prescrições ou recordatórios 24 horas com cálculo automático de energia, macronutrientes, fibras e sódio."
          action={
            <button type="button" className="btn btn-primary" onClick={() => setModalOpen(true)}>
              <IoRestaurantOutline size={18} /> Criar primeiro plano
            </button>
          }
        />
      ) : (
        <div className="stack">
          {plans.map((mp) => (
            <Link key={mp.id} to={`/plano/${mp.id}`} className="list-item">
              <div>
                <div className="row">
                  <strong>{mp.title}</strong>
                  <span className={`badge ${mp.kind === 'plano' ? 'badge-primary' : 'badge-info'}`}>
                    {mp.kind === 'plano' ? 'Plano alimentar' : 'Recordatório 24h'}
                  </span>
                </div>
                <div className="muted small">
                  {mp.patient_name ? `${mp.patient_name} · ` : ''}
                  {mp.item_count} alimentos
                  {mp.target_kcal ? ` · meta ${formatNumber(Math.round(mp.target_kcal))} kcal` : ''}
                  {mp.reference_date ? ` · ${formatDate(mp.reference_date)}` : ''}
                </div>
              </div>
              <span className="badge badge-neutral">Abrir →</span>
            </Link>
          ))}
        </div>
      )}

      <Modal open={modalOpen} title="Novo plano ou recordatório" onClose={() => setModalOpen(false)}>
        <form
          onSubmit={(e: FormEvent) => {
            e.preventDefault();
            createPlan.mutate();
          }}
          className="stack"
        >
          <div className="field">
            <label>Tipo</label>
            <div className="chips">
              <button
                type="button"
                className={`chip ${kind === 'plano' ? 'selected' : ''}`}
                onClick={() => setKind('plano')}
              >
                Plano alimentar
              </button>
              <button
                type="button"
                className={`chip ${kind === 'recordatorio' ? 'selected' : ''}`}
                onClick={() => setKind('recordatorio')}
              >
                Recordatório 24 h
              </button>
            </div>
          </div>

          <div className="field">
            <label htmlFor="mp-title">Título *</label>
            <input
              id="mp-title"
              className="input"
              required
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder={kind === 'plano' ? 'Ex.: Plano de reeducação alimentar' : 'Ex.: Recordatório habitual'}
            />
          </div>

          <div className="field">
            <label htmlFor="mp-patient">Paciente (opcional)</label>
            <select
              id="mp-patient"
              className="select"
              value={patientId}
              onChange={(e) => setPatientId(e.target.value)}
            >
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
              <label htmlFor="mp-kcal">Meta diária (kcal)</label>
              <input
                id="mp-kcal"
                className="input"
                inputMode="decimal"
                value={targetKcal}
                onChange={(e) => setTargetKcal(e.target.value)}
                placeholder="Ex.: 1800"
              />
            </div>
            <div className="field">
              <label htmlFor="mp-date">Data de referência</label>
              <input
                id="mp-date"
                className="input"
                type="date"
                value={referenceDate}
                onChange={(e) => setReferenceDate(e.target.value)}
              />
            </div>
          </div>

          <div className="row" style={{ justifyContent: 'flex-end' }}>
            <button type="button" className="btn btn-outline" onClick={() => setModalOpen(false)}>
              Cancelar
            </button>
            <button type="submit" className="btn btn-primary" disabled={createPlan.isPending}>
              {createPlan.isPending ? 'Criando…' : 'Criar'}
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
