import { useMemo, useState } from 'react';
import { IoArrowBackOutline, IoSearchOutline } from 'react-icons/io5';
import { Link } from 'react-router-dom';
import { HELP_ARTICLES, searchCalculators, searchHelp } from '@mobile/domain/help/search';

export function HelpPage() {
  const [term, setTerm] = useState('');
  const [selectedSlug, setSelectedSlug] = useState<string | null>(null);

  const articleMatches = useMemo(() => searchHelp(term), [term]);
  const calcMatches = useMemo(() => (term.trim() ? searchCalculators(term).slice(0, 8) : []), [term]);
  const activeArticle = selectedSlug ? HELP_ARTICLES.find((a) => a.slug === selectedSlug) : null;

  if (activeArticle) {
    return (
      <div className="stack" style={{ gap: 16 }}>
        <div>
          <button type="button" className="btn btn-outline btn-sm" onClick={() => setSelectedSlug(null)}>
            <IoArrowBackOutline size={16} /> Voltar aos guias
          </button>
        </div>

        <article className="card stack">
          <h1 style={{ margin: 0, fontSize: 24, fontWeight: 900 }}>{activeArticle.title}</h1>
          {activeArticle.summary && <p className="muted">{activeArticle.summary}</p>}
          {activeArticle.blocks.map((block, bIdx) => {
            if (block.type === 'h2') {
              return (
                <h2 key={bIdx} style={{ margin: '12px 0 0', fontSize: 18, fontWeight: 900 }}>
                  {block.text}
                </h2>
              );
            }
            if (block.type === 'h3') {
              return (
                <h3 key={bIdx} style={{ margin: '8px 0 0', fontSize: 15, fontWeight: 800 }}>
                  {block.text}
                </h3>
              );
            }
            if (block.type === 'p') {
              return (
                <p key={bIdx} style={{ margin: 0 }}>
                  {block.text}
                </p>
              );
            }
            if (block.type === 'li') {
              return (
                <div key={bIdx} style={{ paddingLeft: 14 }}>
                  {block.ordinal !== undefined ? `${block.ordinal}. ` : '• '}
                  {block.text}
                </div>
              );
            }
            if (block.type === 'note') {
              return (
                <div key={bIdx} className="callout callout-info">
                  {block.text}
                </div>
              );
            }
            return null;
          })}
        </article>
      </div>
    );
  }

  return (
    <div className="stack" style={{ gap: 16 }}>
      <div className="page-header">
        <div>
          <h1>Central de ajuda</h1>
          <p>Guias de uso, privacidade, acessibilidade e busca nas 55 calculadoras.</p>
        </div>
      </div>

      <div className="card">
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
            placeholder="Buscar nos guias e nas calculadoras..."
            aria-label="Buscar na central de ajuda"
          />
        </div>
      </div>

      {calcMatches.length > 0 && (
        <div className="card stack">
          <div className="overline">Calculadoras relacionadas</div>
          <div className="grid-2">
            {calcMatches.map((entry) => (
              <Link key={entry.slug} to={`/calculadora/${entry.slug}`} className="list-item">
                <div>
                  <strong>{entry.name}</strong>
                  <div className="muted small">{entry.short_description}</div>
                </div>
              </Link>
            ))}
          </div>
        </div>
      )}

      <div className="stack">
        {(term.trim()
          ? articleMatches.map((hit) => ({ article: hit.article, subtitle: hit.snippet || hit.article.summary }))
          : HELP_ARTICLES.map((article) => ({ article, subtitle: article.summary }))
        ).map(({ article, subtitle }) => (
          <button
            key={article.slug}
            type="button"
            className="list-item"
            style={{ width: '100%', textAlign: 'left' }}
            onClick={() => setSelectedSlug(article.slug)}
          >
            <div style={{ minWidth: 0, flex: 1 }}>
              <div style={{ fontWeight: 800 }}>{article.title}</div>
              <div className="muted small">{subtitle}</div>
            </div>
            <span className="badge badge-neutral" style={{ whiteSpace: 'nowrap', flexShrink: 0 }}>
              Ler →
            </span>
          </button>
        ))}
      </div>
    </div>
  );
}
