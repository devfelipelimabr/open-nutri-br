import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { CATALOG, MODULES } from '@mobile/domain/catalog';
import {
  ACTIVITY_OPTIONS,
  computeClinicalPreview,
  type ActivityLevelKey,
} from '../lib/landingCalc';

const SHORT_AREA_LABELS: Record<string, string> = {
  hospitalar: 'Hospitalar / UTI',
  bioquimica: 'Laboratório',
};

export function LandingCalculator() {
  const [selectedArea, setSelectedArea] = useState<string>('todas');
  const [sex, setSex] = useState<'female' | 'male'>('female');
  const [ageYears, setAgeYears] = useState('32');
  const [weightKg, setWeightKg] = useState('64');
  const [heightCm, setHeightCm] = useState('165');
  const [activity, setActivity] = useState<ActivityLevelKey>('moderado');

  const visibleMethods = useMemo(() => {
    const filtered =
      selectedArea === 'todas' ? CATALOG : CATALOG.filter((item) => item.module === selectedArea);
    return filtered.slice(0, 8);
  }, [selectedArea]);

  const totalInArea = useMemo(() => {
    return selectedArea === 'todas'
      ? CATALOG.length
      : CATALOG.filter((item) => item.module === selectedArea).length;
  }, [selectedArea]);

  const result = useMemo(
    () =>
      computeClinicalPreview({
        sex,
        ageYears: Number(ageYears.replace(',', '.')),
        weightKg: Number(weightKg.replace(',', '.')),
        heightCm: Number(heightCm.replace(',', '.')),
        activity,
      }),
    [sex, ageYears, weightKg, heightCm, activity],
  );

  return (
    <div className="lp-calc-grid">
      {/* Coluna esquerda: explorador real dos 55 métodos científicos */}
      <div className="lp-calc-explorer">
        <div className="lp-segmented" role="tablist" aria-label="Filtrar calculadoras por área clínica">
          <button
            type="button"
            role="tab"
            aria-selected={selectedArea === 'todas'}
            className={`lp-seg-btn ${selectedArea === 'todas' ? 'active' : ''}`}
            onClick={() => setSelectedArea('todas')}
          >
            Todas ({CATALOG.length})
          </button>
          {MODULES.map((mod) => {
            const count = CATALOG.filter((c) => c.module === mod.key).length;
            const tabLabel = SHORT_AREA_LABELS[mod.key] ?? mod.label;
            return (
              <button
                key={mod.key}
                type="button"
                role="tab"
                aria-selected={selectedArea === mod.key}
                className={`lp-seg-btn ${selectedArea === mod.key ? 'active' : ''}`}
                onClick={() => setSelectedArea(mod.key)}
              >
                {tabLabel} ({count})
              </button>
            );
          })}
        </div>

        <ul className="lp-method-list">
          {visibleMethods.map((entry) => {
            const modLabel = MODULES.find((m) => m.key === entry.module)?.label ?? entry.module;
            return (
              <li key={entry.slug} className="lp-method-row">
                <div className="lp-method-main">
                  <div className="lp-method-name">{entry.name}</div>
                  <div className="lp-method-desc">{entry.short_description}</div>
                </div>
                <div className="lp-method-meta">
                  <span>{modLabel}</span>
                </div>
              </li>
            );
          })}
        </ul>

        <div className="lp-method-footer">
          <span>
            Exibindo {visibleMethods.length} de {totalInArea} métodos auditados nesta área
          </span>
          <Link to="/entrar?modo=cadastro" className="lp-text-link">
            Acessar catálogo completo →
          </Link>
        </div>
      </div>

      {/* Coluna direita: simulador clínico interativo ao vivo */}
      <div className="lp-calc-sim">
        <div className="lp-sim-header">
          <div className="lp-kicker">Teste ao vivo</div>
          <h3 className="lp-sim-title">Simulador IMC + Mifflin-St Jeor</h3>
          <p className="lp-sim-sub">
            Experimente a precisão clínica do motor de cálculo antes mesmo de criar sua conta.
          </p>
        </div>

        <div className="lp-sim-form">
          <div className="lp-sim-sex" role="group" aria-label="Sexo biológico">
            <button
              type="button"
              className={`lp-seg-btn ${sex === 'female' ? 'active' : ''}`}
              onClick={() => setSex('female')}
            >
              Feminino
            </button>
            <button
              type="button"
              className={`lp-seg-btn ${sex === 'male' ? 'active' : ''}`}
              onClick={() => setSex('male')}
            >
              Masculino
            </button>
          </div>

          <div className="lp-sim-inputs">
            <div className="lp-field">
              <label htmlFor="sim-age">Idade (anos)</label>
              <input
                id="sim-age"
                type="number"
                min={18}
                max={110}
                value={ageYears}
                onChange={(e) => setAgeYears(e.target.value)}
              />
            </div>
            <div className="lp-field">
              <label htmlFor="sim-weight">Peso (kg)</label>
              <input
                id="sim-weight"
                type="number"
                min={25}
                max={300}
                step="0.5"
                value={weightKg}
                onChange={(e) => setWeightKg(e.target.value)}
              />
            </div>
            <div className="lp-field">
              <label htmlFor="sim-height">Estatura (cm)</label>
              <input
                id="sim-height"
                type="number"
                min={120}
                max={230}
                value={heightCm}
                onChange={(e) => setHeightCm(e.target.value)}
              />
            </div>
          </div>

          <div className="lp-field">
            <label htmlFor="sim-activity">Fator de atividade física</label>
            <select
              id="sim-activity"
              value={activity}
              onChange={(e) => setActivity(e.target.value as ActivityLevelKey)}
            >
              {ACTIVITY_OPTIONS.map((opt) => (
                <option key={opt.key} value={opt.key}>
                  {opt.label}
                </option>
              ))}
            </select>
          </div>
        </div>

        {result.valid ? (
          <div className="lp-sim-results" aria-live="polite">
            <div className="lp-sim-metric">
              <span className="lp-sim-metric-label">IMC</span>
              <span className="lp-sim-metric-value lp-mono">{result.bmi?.toFixed(1).replace('.', ',')} kg/m²</span>
              <span className="lp-sim-metric-note">{result.bmiLabel}</span>
            </div>
            <div className="lp-sim-metric">
              <span className="lp-sim-metric-label">TMB (Mifflin-St Jeor)</span>
              <span className="lp-sim-metric-value lp-mono">{result.bmrKcal} kcal/dia</span>
              <span className="lp-sim-metric-note">Taxa metabólica basal</span>
            </div>
            <div className="lp-sim-metric">
              <span className="lp-sim-metric-label">GET estimado</span>
              <span className="lp-sim-metric-value lp-mono">{result.teeKcal} kcal/dia</span>
              <span className="lp-sim-metric-note">
                Proteína sugerida: {result.proteinRangeG?.[0]}–{result.proteinRangeG?.[1]} g/dia
              </span>
            </div>
          </div>
        ) : (
          <div className="lp-sim-warning" role="alert">
            {result.bmiLabel}
          </div>
        )}

        <Link to="/entrar?modo=cadastro" className="lp-btn lp-btn-primary lp-btn-full">
          Salvar cálculos na ficha do paciente
        </Link>
      </div>
    </div>
  );
}
