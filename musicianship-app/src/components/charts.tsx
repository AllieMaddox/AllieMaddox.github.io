/**
 * Small SVG charts. One y-axis each, thin marks, hairline grid, hover tooltips, and a table view
 * so no value depends on colour or hover alone.
 */
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { daysBetween, formatShort } from '../lib/dates';
import { cx } from './ui';

function useWidth<T extends HTMLElement>() {
  const ref = useRef<T>(null);
  const [w, setW] = useState(0);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setW(el.clientWidth));
    ro.observe(el);
    setW(el.clientWidth);
    return () => ro.disconnect();
  }, []);
  return [ref, w] as const;
}

export interface Pt { date: string; value: number; source: 'measured' | 'self' | 'external'; n?: number }

const SOURCE_LABEL = { measured: 'Measured by the app', self: 'Self-assessed', external: 'External result' };

function Tooltip({ x, y, width, children }: { x: number; y: number; width: number; children: ReactNode }) {
  const left = Math.max(4, Math.min(width - 164, x - 80));
  return <div role="status" className="pointer-events-none absolute z-10 w-40 rounded-lg border border-line bg-surface px-2.5 py-1.5 text-xs shadow-md" style={{ left, top: Math.max(0, y - 58) }}>{children}</div>;
}

export function TableToggle({ show, onToggle }: { show: boolean; onToggle: () => void }) {
  return <button type="button" onClick={onToggle} className="min-h-9 rounded-lg px-2 text-xs font-medium text-accent hover:bg-accent-soft">{show ? 'Show chart' : 'Show table'}</button>;
}

/** Accuracy over time for one series (0..1). Measured points are filled, self/external points hollow. */
export function AccuracyChart({ points, color, from, to, target, label, height = 150 }: { points: Pt[]; color: string; from: string; to: string; target?: number; label: string; height?: number }) {
  const [ref, w] = useWidth<HTMLDivElement>();
  const [hover, setHover] = useState<number | null>(null);
  const [table, setTable] = useState(false);
  const padL = 34, padR = 12, padT = 10, padB = 22;
  const span = Math.max(1, daysBetween(from, to));
  const iw = Math.max(10, w - padL - padR), ih = height - padT - padB;
  const xOf = (d: string) => padL + (daysBetween(from, d) / span) * iw;
  const yOf = (v: number) => padT + (1 - v) * ih;
  const sorted = [...points].sort((a, b) => a.date.localeCompare(b.date));
  const measured = sorted.filter((p) => p.source === 'measured');
  const path = measured.map((p, i) => `${i ? 'L' : 'M'}${xOf(p.date).toFixed(1)},${yOf(p.value).toFixed(1)}`).join('');
  const onMove = (e: React.PointerEvent<SVGSVGElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    const x = e.clientX - r.left;
    let best = -1, bd = Infinity;
    sorted.forEach((p, i) => { const d = Math.abs(xOf(p.date) - x); if (d < bd) { bd = d; best = i; } });
    setHover(bd < 28 ? best : null);
  };
  const hp = hover !== null ? sorted[hover] : null;
  return (
    <figure className="relative">
      <figcaption className="mb-1 flex items-center justify-between gap-2"><span className="text-sm font-medium">{label}</span><TableToggle show={table} onToggle={() => setTable((t) => !t)} /></figcaption>
      {table ? (
        <DataTable head={['Date', 'Accuracy', 'Source']} rows={sorted.map((p) => [formatShort(p.date), `${Math.round(p.value * 100)}%`, SOURCE_LABEL[p.source]])} />
      ) : (
        <div ref={ref} className="relative" style={{ height }}>
          {w > 0 && (
            <svg width={w} height={height} role="img" aria-label={`${label}: ${sorted.length} results`} onPointerMove={onMove} onPointerLeave={() => setHover(null)} className="touch-pan-y">
              {[0, 0.5, 1].map((v) => (
                <g key={v}>
                  <line x1={padL} x2={w - padR} y1={yOf(v)} y2={yOf(v)} stroke="var(--line)" strokeWidth={1} />
                  <text x={padL - 6} y={yOf(v) + 3.5} textAnchor="end" fontSize={10} fill="var(--muted)">{v * 100}%</text>
                </g>
              ))}
              {target !== undefined && (
                <g>
                  <line x1={padL} x2={w - padR} y1={yOf(target)} y2={yOf(target)} stroke="var(--muted)" strokeWidth={1.5} strokeDasharray="6 4" />
                  <text x={w - padR} y={yOf(target) - 4} textAnchor="end" fontSize={10} fill="var(--muted)">Target {Math.round(target * 100)}%</text>
                </g>
              )}
              <text x={padL} y={height - 6} fontSize={10} fill="var(--muted)">{formatShort(from)}</text>
              <text x={w - padR} y={height - 6} textAnchor="end" fontSize={10} fill="var(--muted)">{formatShort(to)}</text>
              {path && <path d={path} fill="none" stroke={color} strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" />}
              {sorted.map((p, i) => {
                const cx2 = xOf(p.date), cy = yOf(p.value);
                if (p.source === 'measured') return <circle key={i} cx={cx2} cy={cy} r={hover === i ? 5.5 : 4} fill={color} stroke="var(--surface)" strokeWidth={2} />;
                if (p.source === 'self') return <circle key={i} cx={cx2} cy={cy} r={hover === i ? 5.5 : 4} fill="var(--surface)" stroke={color} strokeWidth={2} />;
                return <rect key={i} x={cx2 - 4} y={cy - 4} width={8} height={8} transform={`rotate(45 ${cx2} ${cy})`} fill="var(--surface)" stroke={color} strokeWidth={2} />;
              })}
              {hp && <line x1={xOf(hp.date)} x2={xOf(hp.date)} y1={padT} y2={padT + ih} stroke="var(--faint)" strokeWidth={1} />}
            </svg>
          )}
          {hp && <Tooltip x={xOf(hp.date)} y={yOf(hp.value)} width={w}><div className="font-medium">{formatShort(hp.date)} · {Math.round(hp.value * 100)}%</div><div className="text-muted">{SOURCE_LABEL[hp.source]}{hp.n ? ` · ${hp.n} items` : ''}</div></Tooltip>}
          {sorted.length === 0 && w > 0 && <div className="absolute inset-0 grid place-items-center text-sm text-muted">No results in this period</div>}
        </div>
      )}
    </figure>
  );
}

export function SourceLegend() {
  return (
    <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted">
      <span className="inline-flex items-center gap-1.5"><svg width="10" height="10"><circle cx="5" cy="5" r="4" fill="var(--muted)" /></svg>Measured by the app</span>
      <span className="inline-flex items-center gap-1.5"><svg width="10" height="10"><circle cx="5" cy="5" r="3.5" fill="none" stroke="var(--muted)" strokeWidth="1.5" /></svg>Self-assessed</span>
      <span className="inline-flex items-center gap-1.5"><svg width="10" height="10"><rect x="2" y="2" width="6" height="6" transform="rotate(45 5 5)" fill="none" stroke="var(--muted)" strokeWidth="1.5" /></svg>External</span>
    </div>
  );
}

/** Minutes per day as columns. */
export function MinutesChart({ days, height = 140, label }: { days: { date: string; minutes: number }[]; height?: number; label: string }) {
  const [ref, w] = useWidth<HTMLDivElement>();
  const [hover, setHover] = useState<number | null>(null);
  const [table, setTable] = useState(false);
  const padL = 30, padR = 6, padT = 10, padB = 22;
  const max = Math.max(30, ...days.map((d) => d.minutes));
  const top = Math.ceil(max / 15) * 15;
  const iw = Math.max(10, w - padL - padR), ih = height - padT - padB;
  const band = iw / Math.max(1, days.length);
  const bw = Math.min(24, Math.max(2, band - 2));
  const yOf = (v: number) => padT + (1 - v / top) * ih;
  const hd = hover !== null ? days[hover] : null;
  return (
    <figure>
      <figcaption className="mb-1 flex items-center justify-between gap-2"><span className="text-sm font-medium">{label}</span><TableToggle show={table} onToggle={() => setTable((t) => !t)} /></figcaption>
      {table ? <DataTable head={['Date', 'Minutes']} rows={days.filter((d) => d.minutes).map((d) => [formatShort(d.date), String(d.minutes)])} /> : (
        <div ref={ref} className="relative" style={{ height }}>
          {w > 0 && (
            <svg width={w} height={height} role="img" aria-label={label} onPointerLeave={() => setHover(null)}>
              {[0, top / 2, top].map((v) => (
                <g key={v}><line x1={padL} x2={w - padR} y1={yOf(v)} y2={yOf(v)} stroke="var(--line)" strokeWidth={1} /><text x={padL - 6} y={yOf(v) + 3.5} textAnchor="end" fontSize={10} fill="var(--muted)">{v}</text></g>
              ))}
              {days.map((d, i) => {
                const x = padL + i * band + (band - bw) / 2;
                const y = yOf(d.minutes), h = padT + ih - y;
                const r = Math.min(4, bw / 2, h);
                return (
                  <g key={d.date} onPointerEnter={() => setHover(i)}>
                    <rect x={padL + i * band} y={padT} width={band} height={ih} fill="transparent" />
                    {d.minutes > 0 && <path d={`M${x},${padT + ih}V${y + r}Q${x},${y} ${x + r},${y}H${x + bw - r}Q${x + bw},${y} ${x + bw},${y + r}V${padT + ih}Z`} fill={hover === i ? 'var(--color-accent)' : 'var(--track-a)'} />}
                  </g>
                );
              })}
              {days.length > 0 && <><text x={padL} y={height - 6} fontSize={10} fill="var(--muted)">{formatShort(days[0].date)}</text><text x={w - padR} y={height - 6} textAnchor="end" fontSize={10} fill="var(--muted)">{formatShort(days[days.length - 1].date)}</text></>}
            </svg>
          )}
          {hd && <Tooltip x={padL + hover! * band + band / 2} y={yOf(hd.minutes)} width={w}><div className="font-medium">{formatShort(hd.date)}</div><div className="text-muted">{hd.minutes} min</div></Tooltip>}
        </div>
      )}
    </figure>
  );
}

export function DataTable({ head, rows, className }: { head: string[]; rows: string[][]; className?: string }) {
  if (!rows.length) return <p className="py-4 text-center text-sm text-muted">No data.</p>;
  return (
    <div className={cx('max-h-64 overflow-auto rounded-lg border border-line', className)}>
      <table className="w-full text-left text-sm">
        <thead className="sticky top-0 bg-surface-2 text-xs text-muted"><tr>{head.map((h) => <th key={h} className="px-2 py-1.5 font-medium">{h}</th>)}</tr></thead>
        <tbody>{rows.map((r, i) => <tr key={i} className="border-t border-line">{r.map((c, j) => <td key={j} className="px-2 py-1.5 tabular-nums">{c}</td>)}</tr>)}</tbody>
      </table>
    </div>
  );
}
