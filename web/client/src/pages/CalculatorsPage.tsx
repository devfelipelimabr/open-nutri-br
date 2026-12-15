import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useMemo, useState } from 'react';
import { IoSearchOutline, IoStar, IoStarOutline } from 'react-icons/io5';
import { Link, useSearchParams } from 'react-router-dom';
import type { LifeStage } from '@mobile/domain/calculators/types';
import { CATALOG, categoriesOf, MODULES, searchCatalog } from '@mobile/domain/catalog';
import { api } from '../lib/api';
import { useSettings } from '../lib/auth';

const AUDIENCES: { key: LifeStage | 'todos'; label: string; sub: string }[] = [
  { key: 'adulto', label: 'Adulto', sub: '20–59 anos' },
  { key: 'crianca', label: 'Criança / Adolescente', sub: '0–19 anos' },
  { key: 'idoso', label: 'Idoso', sub: '60+ anos' },
  { key: 'todos', label: 'Todos', sub: '55 métodos' },
];

export function CalculatorsPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const initialArea = searchParams.get('area') ?? 'todas';
  const patientId = searchParams.get('patientId');

  const { data: settingsData } = useSettings();
  const qc = useQueryClient();

  const [audience, setAudience] = useState<LifeStage | 'todos'>(
    (searchParams.get('publico') as LifeStage | 'todos' | null) ??
      settingsData?.settings.calculator_audience ??
      'adulto',
  );
  const [area, setArea] = useState<string>(initialArea);
  const [onlyFavorites, setOnlyFavorites] = useState(false);
  const [term, setTerm] = useState('');

  const favorites = useMemo(() => new Set(settingsData?.favorites ?? []), [settingsData?.favorites]);

  const toggleFav = useMutation({
    mutationFn: (slug: string) => api.toggleFavorite(slug),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ['settings'] });
      void qc.invalidateQueries({ queryKey: ['dashboard'] });
    },
  });

  const filtered = useMemo(() => {
    let list = searchCatalog(term, CATALOG);
    if (audience !== 'todos') list = list.filter((entry) => entry.life_stages.includes(audience));
    if (area !== 'todas') list = list.filter((entry) => entry.module === area);
    if (onlyFavorites) list = list.filter((entry) => favorites.has(entry.slug));
    return list;
  }, [term, audience, area, onlyFavorites, favorites]);

  const byArea = useMemo(() => {
    return MODULES.map((mod) => ({
      module: mod,
      categories: categoriesOf(filtered.filter((e) => e.module === mod.key)),
    })).filter((group) => group.categories.length > 0);
  }, [filtered]);

  const selectArea = (next: string) => {
    setArea(next);
    const params = new URLSearchParams(searchParams);
    if (next === 'todas') params.delete('area');
    else params.set('area', next);
    setSearchParams(params, { replace: true });
  };

  return (
    <div className="stack" style={{ gap: 16 }}>
      <div className="page-header page-header-compact">
        <div>
          <h1>Calculadoras clínicas</h1>
          <p>
            Escolha o público para ver apenas métodos validados para aquela faixa etária{' '}
            <span className="meta-sep" aria-hidden="true">·</span>{' '}
            <strong className="tabular">{filtered.length} métodos</strong>
          </p>
        </div>
      </div>

      {/* Público-primeiro */}
      <div className="card stack calc-filter-card">
        <div className="overline">Para quem é o cálculo?</div>
        <div className="chips chips-scroll" role="group" aria-label="Faixa etária">
          {AUDIENCES.map((a) => (
            <button
              key={a.key}
              type="button"
              className={`chip ${audience === a.key ? 'selected' : ''}`}
              onClick={() => setAudience(a.key)}
            >
              <span>{a.label}</span>
              <span style={{ opacity: 0.78, fontSize: 12 }}>({a.sub})</span>
            </button>
          ))}
        </div>

        <div className="calc-search-row">
          <div style={{ position: 'relative', flex: 1, minWidth: 0 }}>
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
              placeholder="Buscar método (ex.: IMC, Harris, OMS, NRS)..."
              aria-label="Buscar calculadora"
            />
          </div>

          <button
            type="button"
            className={`chip ${onlyFavorites ? 'selected' : ''}`}
            onClick={() => setOnlyFavorites((v) => !v)}
          >
            {onlyFavorites ? <IoStar size={15} /> : <IoStarOutline size={15} />}
            <span>Favoritas ({favorites.size})</span>
          </button>
        </div>

        <div className="chips chips-scroll" role="group" aria-label="Área clínica">
          <button
            type="button"
            className={`chip ${area === 'todas' ? 'selected' : ''}`}
            onClick={() => selectArea('todas')}
          >
            Todas as áreas
          </button>
          {MODULES.map((mod) => (
            <button
              key={mod.key}
              type="button"
              className={`chip ${area === mod.key ? 'selected' : ''}`}
              onClick={() => selectArea(mod.key)}
            >
              {mod.label}
            </button>
          ))}
        </div>
      </div>

      {byArea.length === 0 ? (
        <div className="card" style={{ textAlign: 'center', padding: 32 }}>
          <strong>Nenhuma calculadora encontrada</strong>
          <p className="muted small">Tente mudar o público para "Todos" ou limpar a busca.</p>
        </div>
      ) : (
        byArea.map(({ module: mod, categories }) => (
          <section key={mod.key} className="stack">
            <div className="calc-area-head">
              <h2 style={{ margin: 0, fontSize: 18, fontWeight: 900 }}>{mod.label}</h2>
              <span className="subtle small tabular">
                {categories.reduce((acc, c) => acc + c.entries.length, 0)} métodos
              </span>
            </div>

            {categories.map((cat) => (
              <div key={cat.category} className="card stack" style={{ gap: 8 }}>
                <div className="overline">{cat.label}</div>
                <div className="grid-2">
                  {cat.entries.map((entry) => {
                    const isFav = favorites.has(entry.slug);
                    const href = patientId
                      ? `/calculadora/${entry.slug}?patientId=${encodeURIComponent(patientId)}`
                      : `/calculadora/${entry.slug}`;
                    return (
                      <div key={entry.slug} className="list-item">
                        <Link to={href} style={{ flex: 1, minWidth: 0, color: 'inherit', textDecoration: 'none' }}>
                          <div style={{ fontWeight: 800 }}>{entry.name}</div>
                          <div className="muted small">{entry.short_description}</div>
                        </Link>
                        <button
                          type="button"
                          className="btn btn-ghost btn-icon"
                          onClick={() => toggleFav.mutate(entry.slug)}
                          aria-label={isFav ? `Remover ${entry.name} das favoritas` : `Favoritar ${entry.name}`}
                          title={isFav ? 'Remover das favoritas' : 'Adicionar às favoritas'}
                        >
                          {isFav ? <IoStar size={18} color="var(--warning)" /> : <IoStarOutline size={18} />}
                        </button>
                      </div>
                    );
                  })}
                </div>
              </div>
            ))}
          </section>
        ))
      )}
    </div>
  );
}
