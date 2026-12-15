import { useMemo, useState } from 'react';
import { IoSearchOutline } from 'react-icons/io5';
import { formatTacoValue, searchTaco, TACO_LEGEND, tacoGroups, type TacoFood } from '@mobile/domain/foods';
import { formatNumber } from '@mobile/lib/format';
import { Modal } from '../components/ui';

const NUTRIENT_ROWS: { key: keyof TacoFood; label: string; unit: string }[] = [
  { key: 'energy_kcal', label: 'Energia', unit: 'kcal' },
  { key: 'protein_g', label: 'Proteína', unit: 'g' },
  { key: 'carbohydrate_g', label: 'Carboidrato', unit: 'g' },
  { key: 'lipid_g', label: 'Lipídios', unit: 'g' },
  { key: 'fiber_g', label: 'Fibra alimentar', unit: 'g' },
  { key: 'cholesterol_mg', label: 'Colesterol', unit: 'mg' },
  { key: 'saturated_fat_g', label: 'Gordura saturada', unit: 'g' },
  { key: 'monounsaturated_fat_g', label: 'Gordura monoinsaturada', unit: 'g' },
  { key: 'polyunsaturated_fat_g', label: 'Gordura poli-insaturada', unit: 'g' },
  { key: 'sodium_mg', label: 'Sódio', unit: 'mg' },
  { key: 'potassium_mg', label: 'Potássio', unit: 'mg' },
  { key: 'calcium_mg', label: 'Cálcio', unit: 'mg' },
  { key: 'iron_mg', label: 'Ferro', unit: 'mg' },
  { key: 'magnesium_mg', label: 'Magnésio', unit: 'mg' },
  { key: 'phosphorus_mg', label: 'Fósforo', unit: 'mg' },
  { key: 'zinc_mg', label: 'Zinco', unit: 'mg' },
  { key: 'vitamin_c_mg', label: 'Vitamina C', unit: 'mg' },
  { key: 'vitamin_a_rae_mcg', label: 'Vitamina A (RAE)', unit: 'µg' },
  { key: 'thiamine_mg', label: 'Tiamina (B1)', unit: 'mg' },
  { key: 'riboflavin_mg', label: 'Riboflavina (B2)', unit: 'mg' },
  { key: 'niacin_mg', label: 'Niacina (B3)', unit: 'mg' },
  { key: 'pyridoxine_mg', label: 'Piridoxina (B6)', unit: 'mg' },
];

export function FoodsPage() {
  const [term, setTerm] = useState('');
  const [group, setGroup] = useState('');
  const [selected, setSelected] = useState<TacoFood | null>(null);
  const [portion, setPortion] = useState('100');

  const groups = useMemo(() => tacoGroups(), []);
  const results = useMemo(() => searchTaco(term, group || undefined), [term, group]);
  const portionNum = Number(portion.replace(',', '.')) || 100;
  const factor = portionNum / 100;

  return (
    <div className="stack" style={{ gap: 16 }}>
      <div className="page-header page-header-compact">
        <div>
          <h1>Tabela TACO (4ª edição)</h1>
          <p>
            NEPA-UNICAMP (2011) com valores por 100 g e conversão de porção{' '}
            <span className="meta-sep" aria-hidden="true">·</span>{' '}
            <strong className="tabular">{results.length} alimentos</strong>
          </p>
        </div>
      </div>

      <div className="card stack">
        <div className="grid-2">
          <div style={{ position: 'relative' }}>
            <IoSearchOutline
              size={18}
              style={{ position: 'absolute', left: 13, top: '50%', transform: 'translateY(-50%)', color: 'var(--text-subtle)' }}
            />
            <input
              type="search"
              className="input"
              style={{ paddingLeft: 38 }}
              value={term}
              onChange={(e) => setTerm(e.target.value)}
              placeholder="Buscar alimento (ex.: arroz, banana, feijao carioca)..."
              aria-label="Buscar alimento na TACO"
            />
          </div>

          <select className="select" value={group} onChange={(e) => setGroup(e.target.value)} aria-label="Grupo alimentar">
            <option value="">Todos os grupos</option>
            {groups.map((g) => (
              <option key={g.name} value={g.name}>
                {g.name} ({g.count})
              </option>
            ))}
          </select>
        </div>
      </div>

      <div className="card table-wrap taco-desktop-table" style={{ padding: 0 }}>
        <table className="data-table">
          <thead>
            <tr>
              <th>Alimento</th>
              <th>Energia</th>
              <th>Prot.</th>
              <th>Carb.</th>
              <th>Lip.</th>
              <th>Fibra</th>
            </tr>
          </thead>
          <tbody>
            {results.slice(0, 120).map((f) => (
              <tr
                key={f.id}
                style={{ cursor: 'pointer' }}
                onClick={() => {
                  setSelected(f);
                  setPortion('100');
                }}
              >
                <td>
                  <strong>{f.name}</strong>
                  <div className="subtle" style={{ fontSize: 12 }}>
                    {f.group}
                  </div>
                </td>
                <td className="tabular nowrap">{formatTacoValue(f.energy_kcal)} kcal</td>
                <td className="tabular nowrap">{formatTacoValue(f.protein_g)} g</td>
                <td className="tabular nowrap">{formatTacoValue(f.carbohydrate_g)} g</td>
                <td className="tabular nowrap">{formatTacoValue(f.lipid_g)} g</td>
                <td className="tabular nowrap">{formatTacoValue(f.fiber_g)} g</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <div className="taco-mobile-list" role="list" aria-label="Alimentos da Tabela TACO">
        {results.slice(0, 120).map((f) => (
          <button
            key={f.id}
            type="button"
            className="taco-mobile-card"
            onClick={() => {
              setSelected(f);
              setPortion('100');
            }}
          >
            <div className="taco-mobile-head">
              <strong className="taco-mobile-name">{f.name}</strong>
              <span className="taco-mobile-kcal tabular">{formatTacoValue(f.energy_kcal)} kcal</span>
            </div>
            <div className="taco-mobile-group">{f.group}</div>
            <div className="taco-mobile-macros tabular">
              <span>P {formatTacoValue(f.protein_g)} g</span>
              <span aria-hidden="true">·</span>
              <span>C {formatTacoValue(f.carbohydrate_g)} g</span>
              <span aria-hidden="true">·</span>
              <span>L {formatTacoValue(f.lipid_g)} g</span>
              <span aria-hidden="true">·</span>
              <span>Fibra {formatTacoValue(f.fiber_g)} g</span>
            </div>
          </button>
        ))}
      </div>
      {results.length > 120 && (
        <p className="muted small">Mostrando os primeiros 120 de {results.length} resultados. Digite mais para filtrar.</p>
      )}
      <p className="subtle small">{TACO_LEGEND}</p>

      <Modal open={!!selected} title={selected?.name ?? ''} onClose={() => setSelected(null)}>
        {selected && (
          <div className="stack">
            <div className="row-between">
              <span className="badge badge-primary">{selected.group}</span>
              <div className="row">
                <label htmlFor="taco-portion" className="small">
                  Porção (g):
                </label>
                <input
                  id="taco-portion"
                  className="input"
                  style={{ width: 96, minHeight: 36 }}
                  inputMode="decimal"
                  value={portion}
                  onChange={(e) => setPortion(e.target.value)}
                />
              </div>
            </div>

            <div className="table-wrap">
              <table className="data-table">
                <thead>
                  <tr>
                    <th>Nutriente</th>
                    <th>Por {formatNumber(portionNum)} g</th>
                  </tr>
                </thead>
                <tbody>
                  {NUTRIENT_ROWS.map((row) => {
                    const raw = selected[row.key] as TacoFood['energy_kcal'];
                    const display =
                      typeof raw === 'number'
                        ? `${formatNumber(raw * factor)} ${row.unit}`
                        : formatTacoValue(raw);
                    return (
                      <tr key={String(row.key)}>
                        <td>{row.label}</td>
                        <td className="tabular">{display}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
            <p className="subtle small">{TACO_LEGEND}</p>
          </div>
        )}
      </Modal>
    </div>
  );
}
