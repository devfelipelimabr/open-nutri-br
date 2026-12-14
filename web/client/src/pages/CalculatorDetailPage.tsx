import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useMemo, useState } from 'react';
import {
  IoArrowBackOutline,
  IoBookOutline,
  IoCheckmarkCircle,
  IoPersonOutline,
  IoSaveOutline,
  IoSparklesOutline,
  IoStar,
  IoStarOutline,
} from 'react-icons/io5';
import { Link, useParams, useSearchParams } from 'react-router-dom';
import { autofillFromPatient } from '@mobile/domain/autofill';
import { IncompleteInputsError } from '@mobile/domain/calculators/types';
import { catalogEntry, classificationTone, moduleInfo } from '@mobile/domain/catalog';
import { computeLocally } from '@mobile/domain/computeCalculation';
import {
  classificationLabel,
  fieldHint,
  fieldLabel,
  formatFieldValue,
  optionLabel,
} from '@mobile/domain/forms/fieldLabels';
import { missingFieldsMessage, parseCalculatorForm } from '@mobile/domain/forms/parseForm';
import { isFieldActive, schemaToFields } from '@mobile/domain/forms/schemaToFields';
import { AUDIT_STATUS_LABELS, EVIDENCE_LABELS } from '@mobile/domain/methodAudit';
import { formatAge } from '@mobile/lib/format';
import { toast } from '../components/ui';
import { api, ApiError } from '../lib/api';
import { useSettings } from '../lib/auth';

export function CalculatorDetailPage() {
  const { slug = '' } = useParams();
  const [searchParams, setSearchParams] = useSearchParams();
  const initialPatientId = searchParams.get('patientId') ?? '';

  const entry = catalogEntry(slug);
  const mod = entry ? moduleInfo(entry.module) : undefined;
  const qc = useQueryClient();

  const { data: settingsData } = useSettings();
  const isFav = settingsData?.favorites.includes(slug) ?? false;

  const { data: patientsData } = useQuery({
    queryKey: ['patients', ''],
    queryFn: () => api.listPatients(''),
  });

  const [selectedPatientId, setSelectedPatientId] = useState(initialPatientId);
  const { data: patientDetail } = useQuery({
    queryKey: ['patient', selectedPatientId],
    queryFn: () => api.getPatient(selectedPatientId),
    enabled: !!selectedPatientId,
  });

  const fields = useMemo(() => (entry ? schemaToFields(entry.input_schema) : []), [entry]);
  const [raw, setRaw] = useState<Record<string, string>>({});
  const [savedId, setSavedId] = useState<string | null>(null);
  const [showAudit, setShowAudit] = useState(false);

  // Reinicia ao trocar de calculadora.
  useEffect(() => {
    setRaw({});
    setSavedId(null);
    setShowAudit(false);
  }, [slug]);

  // Preenche automaticamente idade, sexo e últimas medidas uma única vez por (calculadora, paciente).
  const [autofilledKey, setAutofilledKey] = useState('');
  useEffect(() => {
    if (!patientDetail || !entry || !selectedPatientId) return;
    const key = `${entry.slug}:${selectedPatientId}`;
    if (autofilledKey === key) return;
    const filled = autofillFromPatient(entry.input_schema, patientDetail.patient, patientDetail.latestMeasurements);
    setRaw((prev) => ({ ...prev, ...filled }));
    setAutofilledKey(key);
    setSavedId(null);
  }, [patientDetail, entry, selectedPatientId, autofilledKey]);

  const parsed = useMemo(() => parseCalculatorForm(fields, raw), [fields, raw]);

  const { outcome, problem } = useMemo(() => {
    if (!entry || !parsed.complete) return { outcome: null, problem: null };
    try {
      return { outcome: computeLocally(entry.slug, parsed.inputs), problem: null };
    } catch (error) {
      return {
        outcome: null,
        problem: error instanceof IncompleteInputsError ? error.message : 'Confira os dados digitados.',
      };
    }
  }, [entry, parsed]);

  const missing = useMemo(() => missingFieldsMessage(fields, parsed.inputs), [fields, parsed.inputs]);

  const toggleFav = useMutation({
    mutationFn: () => api.toggleFavorite(slug),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ['settings'] });
      void qc.invalidateQueries({ queryKey: ['dashboard'] });
    },
  });

  const saveCalc = useMutation({
    mutationFn: () =>
      api.saveCalculation({
        patient_id: selectedPatientId || null,
        calculator_slug: slug,
        inputs: parsed.inputs,
      }),
    onSuccess: (res) => {
      setSavedId(res.id);
      toast.show(selectedPatientId ? 'Cálculo salvo na ficha do paciente.' : 'Cálculo salvo no histórico.');
      void qc.invalidateQueries({ queryKey: ['calculations'] });
      void qc.invalidateQueries({ queryKey: ['dashboard'] });
      if (selectedPatientId) {
        void qc.invalidateQueries({ queryKey: ['patient', selectedPatientId] });
      }
    },
    onError: (err) => {
      toast.error(err instanceof ApiError ? err.message : 'Não foi possível salvar.');
    },
  });

  if (!entry) {
    return (
      <div className="card">
        <h1>Calculadora não encontrada</h1>
        <Link to="/calculadoras" className="btn btn-primary">
          Voltar para calculadoras
        </Link>
      </div>
    );
  }

  const updateField = (name: string, value: string) => {
    setRaw((prev) => ({ ...prev, [name]: value }));
    setSavedId(null);
  };

  const loadWorkedExample = () => {
    const example = entry.audit?.example?.inputs;
    if (!example) return;
    const next: Record<string, string> = {};
    for (const [k, v] of Object.entries(example)) {
      next[k] = typeof v === 'number' ? String(v).replace('.', ',') : String(v);
    }
    setRaw(next);
    setSavedId(null);
    toast.show('Exemplo científico preenchido.');
  };

  const handlePatientChange = (id: string) => {
    setSelectedPatientId(id);
    const params = new URLSearchParams(searchParams);
    if (id) params.set('patientId', id);
    else params.delete('patientId');
    setSearchParams(params, { replace: true });
  };

  const tone = outcome?.classification ? classificationTone(outcome.classification) : 'neutral';
  const resultEntries = outcome ? Object.entries(outcome.values) : [];

  return (
    <div className="stack" style={{ gap: 16 }}>
      <div className={`hero area-${mod?.colorKey ?? 'coral'}`}>
        <div style={{ flex: 1, minWidth: 200 }}>
          <div className="row" style={{ marginBottom: 6 }}>
            <Link
              to="/calculadoras"
              style={{
                color: 'inherit',
                opacity: 0.9,
                fontWeight: 700,
                fontSize: 13,
                display: 'inline-flex',
                alignItems: 'center',
                gap: 4,
              }}
            >
              <IoArrowBackOutline size={15} /> {mod?.label ?? 'Calculadoras'}
            </Link>
          </div>
          <h1>{entry.name}</h1>
          <div className="hero-sub">{entry.short_description}</div>
        </div>
        <button
          type="button"
          className="btn"
          style={{ background: 'rgba(255,255,255,0.2)', color: 'inherit' }}
          onClick={() => toggleFav.mutate()}
        >
          {isFav ? <IoStar size={18} /> : <IoStarOutline size={18} />}
          <span>{isFav ? 'Favorita' : 'Favoritar'}</span>
        </button>
      </div>

      {/* Vínculo com paciente (auto-preenchimento) */}
      <div className="card">
        <div className="row-between">
          <div className="row" style={{ flex: 1, minWidth: 240 }}>
            <IoPersonOutline size={20} color="var(--primary)" />
            <div style={{ flex: 1 }}>
              <label htmlFor="calc-patient" className="overline" style={{ display: 'block', marginBottom: 4 }}>
                Calcular para um paciente cadastrado (opcional)
              </label>
              <select
                id="calc-patient"
                className="select"
                value={selectedPatientId}
                onChange={(e) => handlePatientChange(e.target.value)}
              >
                <option value="">Cálculo avulso (sem paciente)</option>
                {(patientsData?.patients ?? []).map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name} — {formatAge(p.birth_date)} ({p.sex === 'female' ? 'F' : 'M'})
                  </option>
                ))}
              </select>
            </div>
          </div>

          {selectedPatientId && (
            <Link to={`/paciente/${selectedPatientId}`} className="btn btn-soft btn-sm">
              Abrir ficha
            </Link>
          )}
        </div>
      </div>

      {/* Formulário dinâmico */}
      <div className="card stack" style={{ gap: 14 }}>
        <div className="row-between">
          <h2 style={{ margin: 0, fontSize: 17, fontWeight: 900 }}>Dados do cálculo</h2>
          <div className="row">
            {entry.audit?.example?.inputs && (
              <button type="button" className="btn btn-soft btn-sm" onClick={loadWorkedExample}>
                <IoSparklesOutline size={15} /> Usar exemplo
              </button>
            )}
            <button
              type="button"
              className="btn btn-outline btn-sm"
              onClick={() => {
                setRaw({});
                setSavedId(null);
              }}
            >
              Limpar
            </button>
          </div>
        </div>

        <div className="grid-2">
          {fields.map((field) => {
            if (!isFieldActive(field, raw)) return null;
            const label = fieldLabel(field.name);
            const hint = fieldHint(field.name);
            const error = parsed.errors[field.name];
            const val = raw[field.name] ?? '';

            if (field.type === 'boolean') {
              return (
                <div key={field.name} className="field">
                  <label>
                    {label} {field.required && '*'}
                  </label>
                  <div className="chips">
                    <button
                      type="button"
                      className={`chip ${val === 'true' ? 'selected' : ''}`}
                      onClick={() => updateField(field.name, 'true')}
                    >
                      Sim
                    </button>
                    <button
                      type="button"
                      className={`chip ${val === 'false' ? 'selected' : ''}`}
                      onClick={() => updateField(field.name, 'false')}
                    >
                      Não
                    </button>
                  </div>
                  {hint && <span className="hint">{hint}</span>}
                  {error && <span className="error">{error}</span>}
                </div>
              );
            }

            if (field.type === 'select' && field.options) {
              const useChips = field.options.length <= 4;
              return (
                <div key={field.name} className="field" style={!useChips ? undefined : { gridColumn: 'span 1' }}>
                  <label htmlFor={`f-${field.name}`}>
                    {label} {field.required && '*'}
                  </label>
                  {useChips ? (
                    <div className="chips">
                      {field.options.map((opt) => (
                        <button
                          key={opt}
                          type="button"
                          className={`chip ${val === opt ? 'selected' : ''}`}
                          onClick={() => updateField(field.name, opt)}
                        >
                          {optionLabel(opt)}
                        </button>
                      ))}
                    </div>
                  ) : (
                    <select
                      id={`f-${field.name}`}
                      className={`select ${error ? 'invalid' : ''}`}
                      value={val}
                      onChange={(e) => updateField(field.name, e.target.value)}
                    >
                      <option value="">Selecione…</option>
                      {field.options.map((opt) => (
                        <option key={opt} value={opt}>
                          {optionLabel(opt)}
                        </option>
                      ))}
                    </select>
                  )}
                  {hint && <span className="hint">{hint}</span>}
                  {error && <span className="error">{error}</span>}
                </div>
              );
            }

            return (
              <div key={field.name} className="field">
                <label htmlFor={`f-${field.name}`}>
                  {label} {field.required && '*'}
                </label>
                <input
                  id={`f-${field.name}`}
                  className={`input ${error ? 'invalid' : ''}`}
                  type="text"
                  inputMode={field.type === 'number' ? 'decimal' : 'text'}
                  value={val}
                  onChange={(e) => updateField(field.name, e.target.value)}
                  placeholder={
                    field.min !== undefined && field.max !== undefined
                      ? `${String(field.min).replace('.', ',')} a ${String(field.max).replace('.', ',')}`
                      : ''
                  }
                />
                {hint && <span className="hint">{hint}</span>}
                {error && <span className="error">{error}</span>}
              </div>
            );
          })}
        </div>
      </div>

      {/* Resultado em tempo real */}
      {problem && <div className="callout callout-warning">{problem}</div>}

      {!outcome && !problem && missing && (
        <div className="card muted small">{missing}</div>
      )}

      {outcome && (
        <div className={`result-box tone-${tone} stack`}>
          <div className="row-between">
            <div className="overline">Resultado</div>
            <span className="badge badge-neutral">Fórmula {outcome.formulaVersion}</span>
          </div>

          <div className="row" style={{ gap: 24, alignItems: 'baseline' }}>
            {resultEntries.map(([key, value], idx) => (
              <div key={key}>
                {resultEntries.length > 1 && <div className="small muted">{fieldLabel(key)}</div>}
                <div className={idx === 0 ? 'metric-value' : 'tabular'} style={idx > 0 ? { fontSize: 22, fontWeight: 900 } : undefined}>
                  {formatFieldValue(key, value)}
                </div>
              </div>
            ))}
          </div>

          {outcome.classification && (
            <div>
              <span className={`badge badge-${tone}`} style={{ fontSize: 14, padding: '6px 14px' }}>
                {classificationLabel(outcome.classification)}
              </span>
            </div>
          )}

          <div className="row-between" style={{ paddingTop: 6, borderTop: '1px solid var(--border)' }}>
            <span className="small muted">
              {selectedPatientId
                ? `Será salvo na ficha de ${patientDetail?.patient.name ?? 'paciente'}.`
                : 'Será salvo no histórico avulso.'}
            </span>
            <button
              type="button"
              className="btn btn-primary"
              disabled={saveCalc.isPending || !!savedId}
              onClick={() => saveCalc.mutate()}
            >
              {savedId ? <IoCheckmarkCircle size={18} /> : <IoSaveOutline size={18} />}
              <span>{savedId ? 'Salvo' : saveCalc.isPending ? 'Salvando…' : 'Salvar cálculo'}</span>
            </button>
          </div>
        </div>
      )}

      {/* Auditoria científica e referências */}
      <div className="card stack">
        <button
          type="button"
          className="row-between"
          style={{ background: 'none', border: 'none', padding: 0, width: '100%', textAlign: 'left' }}
          onClick={() => setShowAudit((v) => !v)}
          aria-expanded={showAudit}
        >
          <span className="row" style={{ fontWeight: 800 }}>
            <IoBookOutline size={19} color="var(--primary)" />
            Sobre o método e referência científica
          </span>
          <span className="badge badge-primary">
            {entry.audit ? AUDIT_STATUS_LABELS[entry.audit.status] : 'Referência'}
          </span>
        </button>

        {showAudit && (
          <div className="stack" style={{ paddingTop: 10, borderTop: '1px solid var(--border)' }}>
            <div>
              <div className="overline">Referência principal</div>
              <p style={{ margin: '4px 0 0' }}>{entry.formula_reference}</p>
            </div>

            {entry.audit && (
              <>
                {entry.audit.summary && (
                  <div>
                    <div className="overline">Resumo da conferência</div>
                    <p style={{ margin: '4px 0 0' }}>{entry.audit.summary}</p>
                  </div>
                )}

                {entry.audit.formula && (
                  <div>
                    <div className="overline">Fórmula</div>
                    <p style={{ margin: '4px 0 0', fontFamily: 'monospace', fontSize: 13 }}>{entry.audit.formula}</p>
                  </div>
                )}

                {entry.audit.notes && entry.audit.notes.length > 0 && (
                  <div>
                    <div className="overline">Notas e ressalvas</div>
                    <ul style={{ margin: '4px 0 0', paddingLeft: 20 }}>
                      {entry.audit.notes.map((c, i) => (
                        <li key={i}>{c}</li>
                      ))}
                    </ul>
                  </div>
                )}

                {entry.audit.sources && entry.audit.sources.length > 0 && (
                  <div>
                    <div className="overline">Fontes conferidas</div>
                    <ul style={{ margin: '4px 0 0', paddingLeft: 20 }}>
                      {entry.audit.sources.map((s, i) => (
                        <li key={i}>
                          {s.citation} <span className="muted small">({EVIDENCE_LABELS[s.evidence]})</span>
                        </li>
                      ))}
                    </ul>
                  </div>
                )}

                {entry.audit.example && (
                  <div className="callout callout-info">
                    <div>
                      <strong>Exemplo resolvido:</strong> {entry.audit.example.calculation}
                    </div>
                  </div>
                )}
              </>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
