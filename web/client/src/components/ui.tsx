import { useEffect, useState, type ReactNode } from 'react';
import { formatDate, formatNumber } from '@mobile/lib/format';

// ── Toast bus ───────────────────────────────────────────────────────────────
interface ToastItem {
  id: number;
  message: string;
  kind: 'info' | 'error';
}

type ToastListener = (items: ToastItem[]) => void;
let toasts: ToastItem[] = [];
let nextToastId = 1;
const toastListeners = new Set<ToastListener>();

function emitToasts() {
  for (const listener of toastListeners) listener([...toasts]);
}

export const toast = {
  show(message: string, kind: 'info' | 'error' = 'info') {
    const id = nextToastId++;
    toasts = [...toasts, { id, message, kind }];
    emitToasts();
    setTimeout(() => {
      toasts = toasts.filter((t) => t.id !== id);
      emitToasts();
    }, 3400);
  },
  error(message: string) {
    this.show(message, 'error');
  },
};

export function ToastHost() {
  const [items, setItems] = useState<ToastItem[]>([]);
  useEffect(() => {
    toastListeners.add(setItems);
    return () => {
      toastListeners.delete(setItems);
    };
  }, []);
  if (!items.length) return null;
  return (
    <div className="toast-host" role="status" aria-live="polite">
      {items.map((item) => (
        <div key={item.id} className={`toast ${item.kind === 'error' ? 'error' : ''}`}>
          {item.message}
        </div>
      ))}
    </div>
  );
}

// ── Modal ───────────────────────────────────────────────────────────────────
export function Modal({
  open,
  title,
  onClose,
  children,
}: {
  open: boolean;
  title: string;
  onClose: () => void;
  children: ReactNode;
}) {
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!open) return null;
  return (
    <div className="modal-backdrop" onClick={onClose} role="dialog" aria-modal="true" aria-label={title}>
      <div className="modal" onClick={(e) => e.stopPropagation()}>
        <div className="modal-handle" aria-hidden="true" />
        <div className="row-between modal-header">
          <h2 style={{ margin: 0, fontSize: 18, fontWeight: 900 }}>{title}</h2>
          <button type="button" className="btn btn-outline btn-sm" onClick={onClose} aria-label="Fechar">
            Fechar
          </button>
        </div>
        {children}
      </div>
    </div>
  );
}

// ── EmptyState ──────────────────────────────────────────────────────────────
export function EmptyState({
  title,
  description,
  action,
}: {
  title: string;
  description?: string;
  action?: ReactNode;
}) {
  return (
    <div className="card" style={{ textAlign: 'center', padding: '32px 20px' }}>
      <div style={{ fontWeight: 800, fontSize: 16 }}>{title}</div>
      {description && (
        <p className="muted small" style={{ margin: '6px auto 14px', maxWidth: 420 }}>
          {description}
        </p>
      )}
      {action}
    </div>
  );
}

// ── SVG Line Chart (com tabela acessível para evolução do paciente) ─────────
export function EvolutionChart({
  series,
  unit,
  label,
}: {
  series: { occurred_at: string; value: number }[];
  unit: string;
  label: string;
}) {
  const [showTable, setShowTable] = useState(false);

  if (series.length === 0) {
    return <p className="muted small">Nenhum registro de {label.toLowerCase()} ainda.</p>;
  }

  const values = series.map((p) => p.value);
  const min = Math.min(...values);
  const max = Math.max(...values);
  const span = max - min || 1;
  const W = 560;
  const H = 170;
  const padX = 44;
  const padY = 20;

  const points = series.map((p, i) => {
    const x = series.length === 1 ? W / 2 : padX + (i / (series.length - 1)) * (W - padX * 2);
    const y = padY + (1 - (p.value - min) / span) * (H - padY * 2);
    return { ...p, x, y };
  });

  const polyline = points.map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(' ');
  const delta = series.length >= 2 ? series[series.length - 1].value - series[0].value : null;

  return (
    <div className="stack">
      <div className="row-between">
        <div className="meta-inline">
          <strong className="tabular">
            Último: {formatNumber(series[series.length - 1].value)} {unit}
          </strong>
          {delta !== null && (
            <>
              <span aria-hidden="true">·</span>
              <span className="tabular">
                Variação: {delta > 0 ? '+' : ''}
                {formatNumber(delta)} {unit}
              </span>
            </>
          )}
        </div>
        <button type="button" className="btn btn-outline btn-sm" onClick={() => setShowTable((v) => !v)}>
          {showTable ? 'Ver gráfico' : 'Ver em tabela'}
        </button>
      </div>

      {showTable ? (
        <div className="table-wrap">
          <table className="data-table">
            <thead>
              <tr>
                <th>Data</th>
                <th>{label}</th>
              </tr>
            </thead>
            <tbody>
              {[...series].reverse().map((p) => (
                <tr key={p.occurred_at}>
                  <td>{formatDate(p.occurred_at)}</td>
                  <td className="tabular">
                    {formatNumber(p.value)} {unit}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <svg
          viewBox={`0 0 ${W} ${H}`}
          role="img"
          aria-label={`Evolução de ${label}: ${series.length} medidas`}
          style={{ width: '100%', height: 180, display: 'block' }}
        >
          <line x1={padX} y1={padY} x2={W - padX} y2={padY} stroke="var(--border)" strokeDasharray="3 3" />
          <line x1={padX} y1={H - padY} x2={W - padX} y2={H - padY} stroke="var(--border)" strokeDasharray="3 3" />
          <text x={4} y={padY + 4} fill="var(--text-subtle)" fontSize="11">
            {formatNumber(max)}
          </text>
          <text x={4} y={H - padY + 4} fill="var(--text-subtle)" fontSize="11">
            {formatNumber(min)}
          </text>
          {series.length > 1 && (
            <polyline fill="none" stroke="var(--primary)" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" points={polyline} />
          )}
          {points.map((p) => (
            <g key={p.occurred_at}>
              <circle cx={p.x} cy={p.y} r="5" fill="var(--primary)" stroke="var(--surface)" strokeWidth="2" />
              <title>
                {formatDate(p.occurred_at)}: {formatNumber(p.value)} {unit}
              </title>
            </g>
          ))}
        </svg>
      )}
    </div>
  );
}
