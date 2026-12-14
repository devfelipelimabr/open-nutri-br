import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useMemo, useState, type FormEvent } from 'react';
import {
  IoAddOutline,
  IoArrowBackOutline,
  IoCopyOutline,
  IoPrintOutline,
  IoSearchOutline,
  IoTrashOutline,
} from 'react-icons/io5';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { formatTacoValue, searchTaco, tacoGroups, type TacoFood } from '@mobile/domain/foods';
import { macroDistribution, MEALS } from '@mobile/domain/nutrition';
import { buildMealPlanHtml } from '@mobile/features/mealPlans/mealPlanReport';
import { itemKcal, itemsByMeal, parseKcal, planTotals } from '@mobile/features/mealPlans/planTotals';
import { formatNumber } from '@mobile/lib/format';
import { Modal, toast } from '../components/ui';
import { api, ApiError } from '../lib/api';
import { useSettings } from '../lib/auth';
import { printHtmlDocument } from '../lib/print';

export function MealPlanDetailPage() {
  const { id = '' } = useParams();
  const navigate = useNavigate();
  const qc = useQueryClient();
  const { data: settingsData } = useSettings();

  const { data, isLoading } = useQuery({
    queryKey: ['meal-plan', id],
    queryFn: () => api.getMealPlan(id),
    enabled: !!id,
  });

  const { data: patientDetail } = useQuery({
    queryKey: ['patient', data?.plan.patient_id],
    queryFn: () => api.getPatient(data!.plan.patient_id!),
    enabled: !!data?.plan.patient_id,
  });

  const [pickerMeal, setPickerMeal] = useState<string | null>(null);
  const [foodTerm, setFoodTerm] = useState('');
  const [foodGroup, setFoodGroup] = useState('');
  const [selectedFood, setSelectedFood] = useState<TacoFood | null>(null);
  const [grams, setGrams] = useState('100');
  const [measure, setMeasure] = useState('');

  const [editPlanModal, setEditPlanModal] = useState(false);
  const [editTitle, setEditTitle] = useState('');
  const [editTarget, setEditTarget] = useState('');
  const [editNotes, setEditNotes] = useState('');

  const groups = useMemo(() => tacoGroups(), []);
  const foodResults = useMemo(() => searchTaco(foodTerm, foodGroup || undefined).slice(0, 60), [foodTerm, foodGroup]);

  const addItem = useMutation({
    mutationFn: () => {
      if (!pickerMeal || !selectedFood) throw new Error('Selecione um alimento.');
      const q = Number(grams.replace(',', '.'));
      if (!Number.isFinite(q) || q <= 0) throw new Error('Quantidade em gramas inválida.');
      return api.addMealPlanItem(id, {
        meal: pickerMeal,
        food_id: selectedFood.id,
        food_name: selectedFood.name,
        quantity_g: q,
        household_measure: measure.trim() || null,
      });
    },
    onSuccess: () => {
      toast.show('Alimento adicionado.');
      setSelectedFood(null);
      setGrams('100');
      setMeasure('');
      setPickerMeal(null);
      void qc.invalidateQueries({ queryKey: ['meal-plan', id] });
      void qc.invalidateQueries({ queryKey: ['meal-plans'] });
    },
    onError: (err) => toast.error(err instanceof Error ? err.message : 'Erro ao adicionar alimento.'),
  });

  const removeItem = useMutation({
    mutationFn: (itemId: string) => api.deleteMealPlanItem(itemId),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ['meal-plan', id] });
      void qc.invalidateQueries({ queryKey: ['meal-plans'] });
    },
  });

  const updatePlan = useMutation({
    mutationFn: () =>
      api.updateMealPlan(id, {
        title: editTitle.trim(),
        target_kcal: parseKcal(editTarget),
        notes: editNotes.trim() || null,
      }),
    onSuccess: () => {
      toast.show('Plano atualizado.');
      setEditPlanModal(false);
      void qc.invalidateQueries({ queryKey: ['meal-plan', id] });
      void qc.invalidateQueries({ queryKey: ['meal-plans'] });
    },
    onError: (err) => toast.error(err instanceof ApiError ? err.message : 'Erro ao atualizar.'),
  });

  const duplicatePlan = useMutation({
    mutationFn: () => api.duplicateMealPlan(id, `${data!.plan.title} (cópia)`),
    onSuccess: (res) => {
      toast.show('Plano duplicado.');
      void qc.invalidateQueries({ queryKey: ['meal-plans'] });
      navigate(`/plano/${res.id}`);
    },
  });

  const deletePlan = useMutation({
    mutationFn: () => api.deleteMealPlan(id),
    onSuccess: () => {
      toast.show('Plano excluído.');
      void qc.invalidateQueries({ queryKey: ['meal-plans'] });
      navigate('/planos', { replace: true });
    },
  });

  if (isLoading) return <div className="card muted small">Carregando plano…</div>;
  if (!data) {
    return (
      <div className="card">
        <h1>Plano não encontrado</h1>
        <Link to="/planos" className="btn btn-primary">
          Voltar para planos
        </Link>
      </div>
    );
  }

  const { plan, items } = data;
  const totals = planTotals(items);
  const split = macroDistribution(totals.values);
  const meals = itemsByMeal(items);
  const patientWeight = patientDetail?.latestMeasurements.weight_kg ?? null;
  const proteinPerKg = patientWeight && patientWeight > 0 ? totals.values.protein_g / patientWeight : null;
  const pctTarget = plan.target_kcal ? Math.round((totals.values.energy_kcal / plan.target_kcal) * 100) : null;

  const openEditPlan = () => {
    setEditTitle(plan.title);
    setEditTarget(plan.target_kcal ? String(Math.round(plan.target_kcal)) : '');
    setEditNotes(plan.notes ?? '');
    setEditPlanModal(true);
  };

  const handlePrint = () => {
    const html = buildMealPlanHtml({
      plan,
      items,
      patientName: plan.patient_name,
      profile: settingsData?.settings.profile ?? { name: '', crn_number: '', crn_state: '', specialty: '' },
    });
    printHtmlDocument(html);
  };

  return (
    <div className="stack" style={{ gap: 16 }}>
      <div className="hero">
        <div>
          <Link
            to="/planos"
            style={{ color: 'inherit', opacity: 0.9, fontSize: 13, fontWeight: 700, display: 'inline-flex', alignItems: 'center', gap: 4 }}
          >
            <IoArrowBackOutline size={14} /> Planos alimentares
          </Link>
          <h1>{plan.title}</h1>
          <div className="hero-sub">
            {plan.kind === 'plano' ? 'Plano alimentar' : 'Recordatório 24 horas'}
            {plan.patient_name ? ` · ${plan.patient_name}` : ''}
          </div>
        </div>
        <div className="row">
          <button
            type="button"
            className="btn btn-sm"
            style={{ background: 'rgba(255,255,255,0.2)', color: '#fff' }}
            onClick={handlePrint}
          >
            <IoPrintOutline size={16} /> PDF / Imprimir
          </button>
          <button
            type="button"
            className="btn btn-sm"
            style={{ background: 'rgba(255,255,255,0.2)', color: '#fff' }}
            onClick={() => duplicatePlan.mutate()}
          >
            <IoCopyOutline size={16} /> Duplicar
          </button>
          <button
            type="button"
            className="btn btn-sm"
            style={{ background: 'rgba(255,255,255,0.2)', color: '#fff' }}
            onClick={openEditPlan}
          >
            Editar dados
          </button>
        </div>
      </div>

      {/* Totais do dia */}
      <div className="card stack">
        <div className="row-between">
          <div>
            <div className="overline">Total do dia (TACO 4ª ed.)</div>
            <div className="row" style={{ alignItems: 'baseline', gap: 12, marginTop: 4 }}>
              <span className="metric-value">{formatNumber(Math.round(totals.values.energy_kcal))} kcal</span>
              {plan.target_kcal && (
                <span className="badge badge-primary">
                  Meta: {formatNumber(Math.round(plan.target_kcal))} kcal ({pctTarget}%)
                </span>
              )}
            </div>
          </div>
          {proteinPerKg !== null && (
            <span className="badge badge-info">
              Proteína: {formatNumber(proteinPerKg)} g/kg ({formatNumber(patientWeight!)} kg)
            </span>
          )}
        </div>

        <div className="grid-4">
          <div style={{ padding: 12, borderRadius: 12, background: 'var(--surface-alt)' }}>
            <div className="overline">Proteínas</div>
            <div style={{ fontWeight: 900, fontSize: 18 }} className="tabular">
              {formatNumber(totals.values.protein_g, 1)} g
            </div>
            <div className="muted small">{formatNumber(split.protein, 0)}%</div>
          </div>
          <div style={{ padding: 12, borderRadius: 12, background: 'var(--surface-alt)' }}>
            <div className="overline">Carboidratos</div>
            <div style={{ fontWeight: 900, fontSize: 18 }} className="tabular">
              {formatNumber(totals.values.carbohydrate_g, 1)} g
            </div>
            <div className="muted small">{formatNumber(split.carbohydrate, 0)}%</div>
          </div>
          <div style={{ padding: 12, borderRadius: 12, background: 'var(--surface-alt)' }}>
            <div className="overline">Lipídios</div>
            <div style={{ fontWeight: 900, fontSize: 18 }} className="tabular">
              {formatNumber(totals.values.lipid_g, 1)} g
            </div>
            <div className="muted small">{formatNumber(split.lipid, 0)}%</div>
          </div>
          <div style={{ padding: 12, borderRadius: 12, background: 'var(--surface-alt)' }}>
            <div className="overline">Fibras / Sódio</div>
            <div style={{ fontWeight: 900, fontSize: 16 }} className="tabular">
              {formatNumber(totals.values.fiber_g, 1)} g · {formatNumber(Math.round(totals.values.sodium_mg))} mg
            </div>
            <div className="muted small">Fibras · Sódio</div>
          </div>
        </div>
      </div>

      {/* Refeições */}
      {meals.map((meal) => (
        <section key={meal.key} className="card stack" style={{ gap: 10 }}>
          <div className="row-between">
            <div>
              <strong style={{ fontSize: 16 }}>{meal.label}</strong>
              <span className="muted small" style={{ marginLeft: 10 }}>
                {formatNumber(Math.round(meal.kcal))} kcal
              </span>
            </div>
            <button
              type="button"
              className="btn btn-soft btn-sm"
              onClick={() => {
                setPickerMeal(meal.key);
                setSelectedFood(null);
                setGrams('100');
                setMeasure('');
              }}
            >
              <IoAddOutline size={16} /> Adicionar alimento
            </button>
          </div>

          {meal.items.length === 0 ? (
            <div className="subtle small">Nenhum alimento nesta refeição.</div>
          ) : (
            <div className="stack" style={{ gap: 6 }}>
              {meal.items.map((item) => (
                <div key={item.id} className="list-item" style={{ padding: '10px 12px' }}>
                  <div>
                    <div style={{ fontWeight: 700 }}>{item.food_name}</div>
                    <div className="muted small">
                      {formatNumber(item.quantity_g)} g
                      {item.household_measure ? ` (${item.household_measure})` : ''} ·{' '}
                      {formatNumber(Math.round(itemKcal(item)))} kcal
                    </div>
                  </div>
                  <button
                    type="button"
                    className="btn btn-danger-soft btn-icon"
                    aria-label={`Remover ${item.food_name}`}
                    onClick={() => removeItem.mutate(item.id)}
                  >
                    <IoTrashOutline size={16} />
                  </button>
                </div>
              ))}
            </div>
          )}
        </section>
      ))}

      {plan.notes && (
        <div className="card">
          <div className="overline">Orientações</div>
          <p style={{ margin: '6px 0 0', whiteSpace: 'pre-wrap' }}>{plan.notes}</p>
        </div>
      )}

      <div>
        <button
          type="button"
          className="btn btn-danger-soft btn-sm"
          onClick={() => {
            if (window.confirm(`Excluir "${plan.title}"?`)) deletePlan.mutate();
          }}
        >
          <IoTrashOutline size={15} /> Excluir plano
        </button>
      </div>

      {/* Modal: Selecionar alimento TACO */}
      <Modal
        open={pickerMeal !== null}
        title={`Adicionar alimento — ${MEALS.find((m) => m.key === pickerMeal)?.label ?? ''}`}
        onClose={() => setPickerMeal(null)}
      >
        {selectedFood ? (
          <form
            onSubmit={(e: FormEvent) => {
              e.preventDefault();
              addItem.mutate();
            }}
            className="stack"
          >
            <div className="callout callout-info">
              <div>
                <strong>{selectedFood.name}</strong>
                <div className="small">
                  Por 100 g: {formatTacoValue(selectedFood.energy_kcal)} kcal · P{' '}
                  {formatTacoValue(selectedFood.protein_g)} g · C {formatTacoValue(selectedFood.carbohydrate_g)} g · L{' '}
                  {formatTacoValue(selectedFood.lipid_g)} g
                </div>
              </div>
            </div>

            <div className="grid-2">
              <div className="field">
                <label htmlFor="f-grams">Quantidade (g) *</label>
                <input
                  id="f-grams"
                  className="input"
                  inputMode="decimal"
                  required
                  value={grams}
                  onChange={(e) => setGrams(e.target.value)}
                />
              </div>
              <div className="field">
                <label htmlFor="f-measure">Medida caseira (opcional)</label>
                <input
                  id="f-measure"
                  className="input"
                  value={measure}
                  onChange={(e) => setMeasure(e.target.value)}
                  placeholder="Ex.: 2 colheres de sopa"
                />
              </div>
            </div>

            <div className="row" style={{ justifyContent: 'space-between' }}>
              <button type="button" className="btn btn-outline" onClick={() => setSelectedFood(null)}>
                Trocar alimento
              </button>
              <button type="submit" className="btn btn-primary" disabled={addItem.isPending}>
                {addItem.isPending ? 'Adicionando…' : 'Adicionar'}
              </button>
            </div>
          </form>
        ) : (
          <div className="stack">
            <div style={{ position: 'relative' }}>
              <IoSearchOutline
                size={18}
                style={{ position: 'absolute', left: 13, top: '50%', transform: 'translateY(-50%)', color: 'var(--text-subtle)' }}
              />
              <input
                type="search"
                className="input"
                style={{ paddingLeft: 38 }}
                value={foodTerm}
                onChange={(e) => setFoodTerm(e.target.value)}
                placeholder="Buscar na TACO (ex.: arroz cozido, frango grelhado, feijao)..."
                autoFocus
              />
            </div>

            <select className="select" value={foodGroup} onChange={(e) => setFoodGroup(e.target.value)}>
              <option value="">Todos os grupos ({groups.reduce((s, g) => s + g.count, 0)} alimentos)</option>
              {groups.map((g) => (
                <option key={g.name} value={g.name}>
                  {g.name} ({g.count})
                </option>
              ))}
            </select>

            <div className="stack" style={{ maxHeight: 360, overflowY: 'auto', gap: 6 }}>
              {foodResults.map((food) => (
                <button
                  key={food.id}
                  type="button"
                  className="list-item"
                  style={{ width: '100%', textAlign: 'left' }}
                  onClick={() => setSelectedFood(food)}
                >
                  <div>
                    <div style={{ fontWeight: 700 }}>{food.name}</div>
                    <div className="muted small">
                      {food.group} · {formatTacoValue(food.energy_kcal)} kcal/100g
                    </div>
                  </div>
                  <span className="badge badge-primary">Escolher</span>
                </button>
              ))}
            </div>
          </div>
        )}
      </Modal>

      {/* Modal: Editar dados do plano */}
      <Modal open={editPlanModal} title="Editar plano" onClose={() => setEditPlanModal(false)}>
        <form
          onSubmit={(e: FormEvent) => {
            e.preventDefault();
            updatePlan.mutate();
          }}
          className="stack"
        >
          <div className="field">
            <label>Título *</label>
            <input className="input" required value={editTitle} onChange={(e) => setEditTitle(e.target.value)} />
          </div>
          <div className="field">
            <label>Meta diária (kcal)</label>
            <input
              className="input"
              inputMode="decimal"
              value={editTarget}
              onChange={(e) => setEditTarget(e.target.value)}
              placeholder="Vazio para sem meta"
            />
          </div>
          <div className="field">
            <label>Orientações ao paciente</label>
            <textarea className="textarea" value={editNotes} onChange={(e) => setEditNotes(e.target.value)} />
          </div>
          <div className="row" style={{ justifyContent: 'flex-end' }}>
            <button type="button" className="btn btn-outline" onClick={() => setEditPlanModal(false)}>
              Cancelar
            </button>
            <button type="submit" className="btn btn-primary" disabled={updatePlan.isPending}>
              Salvar
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
