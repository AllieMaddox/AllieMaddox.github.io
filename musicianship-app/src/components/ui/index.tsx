import type { ButtonHTMLAttributes, InputHTMLAttributes, ReactNode, SelectHTMLAttributes, TextareaHTMLAttributes } from 'react';
import { Link } from 'react-router-dom';
import { STAGES, type TrackId } from '../../db/schema';
import { TRACKS } from '../../engine/curriculum';

export function cx(...c: (string | false | null | undefined)[]) {
  return c.filter(Boolean).join(' ');
}

type Variant = 'primary' | 'secondary' | 'ghost' | 'danger';
const VARIANTS: Record<Variant, string> = {
  primary: 'bg-accent text-on-accent hover:opacity-90',
  secondary: 'bg-surface text-ink border border-line hover:bg-surface-2',
  ghost: 'text-accent hover:bg-accent-soft',
  danger: 'bg-bad text-white hover:opacity-90',
};

export function Button({ variant = 'primary', size = 'md', className, ...p }: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: Variant; size?: 'sm' | 'md' | 'lg' }) {
  const sz = size === 'sm' ? 'min-h-9 px-3 text-sm' : size === 'lg' ? 'min-h-13 px-5 text-base' : 'min-h-11 px-4 text-[15px]';
  return <button type="button" {...p} className={cx('inline-flex items-center justify-center gap-2 rounded-xl font-medium transition disabled:cursor-not-allowed disabled:opacity-40', sz, VARIANTS[variant], className)} />;
}

export function LinkButton({ to, variant = 'primary', className, children }: { to: string; variant?: Variant; className?: string; children: ReactNode }) {
  return <Link to={to} className={cx('inline-flex min-h-11 items-center justify-center gap-2 rounded-xl px-4 text-[15px] font-medium transition', VARIANTS[variant], className)}>{children}</Link>;
}

export function Card({ className, children, as: As = 'section' }: { className?: string; children: ReactNode; as?: 'section' | 'div' | 'article' }) {
  return <As className={cx('rounded-2xl border border-line bg-surface p-4 sm:p-5', className)}>{children}</As>;
}

export function PageHeader({ title, subtitle, actions, eyebrow }: { title: string; subtitle?: ReactNode; actions?: ReactNode; eyebrow?: ReactNode }) {
  return (
    <header className="mb-5 flex items-end justify-between gap-3">
      <div className="min-w-0">
        {eyebrow && <div className="mb-1 text-xs font-medium uppercase tracking-wider text-muted">{eyebrow}</div>}
        <h1 className="text-[28px] leading-tight sm:text-3xl">{title}</h1>
        {subtitle && <div className="mt-1 text-[15px] text-muted">{subtitle}</div>}
      </div>
      {actions && <div className="flex shrink-0 gap-2">{actions}</div>}
    </header>
  );
}

export function SectionTitle({ children, action }: { children: ReactNode; action?: ReactNode }) {
  return (
    <div className="mb-3 flex items-center justify-between gap-2">
      <h2 className="text-lg">{children}</h2>
      {action}
    </div>
  );
}

export function Badge({ children, tone = 'neutral', className }: { children: ReactNode; tone?: 'neutral' | 'accent' | 'good' | 'warn' | 'bad'; className?: string }) {
  const t = { neutral: 'bg-surface-2 text-muted', accent: 'bg-accent-soft text-accent', good: 'bg-good-soft text-good', warn: 'bg-warn-soft text-warn', bad: 'bg-bad-soft text-bad' }[tone];
  return <span className={cx('inline-flex items-center rounded-full px-2 py-0.5 text-xs font-medium', t, className)}>{children}</span>;
}

const TRACK_BG: Record<TrackId, string> = { A: 'bg-track-a', B: 'bg-track-b', C: 'bg-track-c', D: 'bg-track-d', E: 'bg-track-e', F: 'bg-track-f' };
export function TrackDot({ track, className }: { track: TrackId; className?: string }) {
  return <span aria-hidden className={cx('inline-block size-2.5 shrink-0 rounded-full', TRACK_BG[track], className)} />;
}
export function TrackLabel({ track }: { track: TrackId }) {
  return <span className="inline-flex items-center gap-1.5 text-xs font-medium text-muted"><TrackDot track={track} />{TRACKS[track].name}</span>;
}

export function StageBadge({ stage }: { stage: number }) {
  const tone = stage >= 5 ? 'good' : stage >= 3 ? 'accent' : stage >= 1 ? 'warn' : 'neutral';
  return <Badge tone={tone}>{STAGES[stage]}</Badge>;
}

/** Seven-segment stage meter. */
export function StageMeter({ stage, peak }: { stage: number; peak?: number }) {
  return (
    <div className="flex gap-0.5" role="img" aria-label={`Stage ${STAGES[stage]}`}>
      {[1, 2, 3, 4, 5, 6].map((i) => (
        <span key={i} className={cx('h-1.5 w-4 rounded-full', i <= stage ? 'bg-accent' : peak && i <= peak ? 'bg-accent/30' : 'bg-line')} />
      ))}
    </div>
  );
}

export function ProgressBar({ value, className, label }: { value: number; className?: string; label?: string }) {
  const v = Math.max(0, Math.min(1, value));
  return (
    <div className={cx('h-2 w-full overflow-hidden rounded-full bg-surface-2', className)} role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(v * 100)} aria-label={label}>
      <div className="h-full rounded-full bg-accent transition-all" style={{ width: `${v * 100}%` }} />
    </div>
  );
}

export function Stat({ label, value, hint }: { label: string; value: ReactNode; hint?: ReactNode }) {
  return (
    <div className="min-w-0">
      <div className="text-xs text-muted">{label}</div>
      <div className="font-display text-2xl leading-tight tabular-nums">{value}</div>
      {hint && <div className="text-xs text-faint">{hint}</div>}
    </div>
  );
}

export function Field({ label, hint, children }: { label: string; hint?: ReactNode; children: ReactNode }) {
  return (
    <label className="block">
      <span className="mb-1 block text-sm font-medium">{label}</span>
      {children}
      {hint && <span className="mt-1 block text-xs text-muted">{hint}</span>}
    </label>
  );
}

const inputCls = 'w-full rounded-xl border border-line bg-surface px-3 py-2.5 text-ink placeholder:text-faint focus:border-accent focus:outline-none';
export function Input(p: InputHTMLAttributes<HTMLInputElement>) {
  return <input {...p} className={cx(inputCls, p.className)} />;
}
export function TextArea(p: TextareaHTMLAttributes<HTMLTextAreaElement>) {
  return <textarea rows={3} {...p} className={cx(inputCls, 'leading-relaxed', p.className)} />;
}
export function Select({ className, ...p }: SelectHTMLAttributes<HTMLSelectElement>) {
  return <select {...p} className={cx(inputCls, 'appearance-none bg-[length:12px] pr-8', className)} />;
}

export function Segmented<T extends string>({ value, onChange, options, className, ariaLabel }: { value: T; onChange: (v: T) => void; options: { value: T; label: ReactNode }[]; className?: string; ariaLabel?: string }) {
  return (
    <div role="radiogroup" aria-label={ariaLabel} className={cx('flex rounded-xl bg-surface-2 p-1', className)}>
      {options.map((o) => (
        <button key={o.value} type="button" role="radio" aria-checked={value === o.value} onClick={() => onChange(o.value)}
          className={cx('min-h-9 flex-1 rounded-lg px-2 text-sm font-medium transition', value === o.value ? 'bg-surface text-ink shadow-sm' : 'text-muted')}>
          {o.label}
        </button>
      ))}
    </div>
  );
}

export function Rating({ value, onChange, max = 5, labels, ariaLabel }: { value?: number; onChange: (v: number) => void; max?: number; labels?: [string, string]; ariaLabel: string }) {
  return (
    <div>
      <div role="radiogroup" aria-label={ariaLabel} className="flex gap-1.5">
        {Array.from({ length: max }, (_, i) => i + 1).map((n) => (
          <button key={n} type="button" role="radio" aria-checked={value === n} onClick={() => onChange(n)}
            className={cx('min-h-11 flex-1 rounded-xl border text-sm font-medium', value === n ? 'border-accent bg-accent text-on-accent' : 'border-line bg-surface')}>{n}</button>
        ))}
      </div>
      {labels && <div className="mt-1 flex justify-between text-xs text-muted"><span>{labels[0]}</span><span>{labels[1]}</span></div>}
    </div>
  );
}

export function Empty({ title, children }: { title: string; children?: ReactNode }) {
  return (
    <div className="rounded-2xl border border-dashed border-line p-6 text-center">
      <div className="font-display text-lg">{title}</div>
      {children && <div className="mt-1 text-sm text-muted">{children}</div>}
    </div>
  );
}

export function Notice({ tone = 'accent', children, className }: { tone?: 'accent' | 'warn' | 'bad' | 'good'; children: ReactNode; className?: string }) {
  const t = { accent: 'bg-accent-soft text-ink border-accent/20', warn: 'bg-warn-soft text-ink border-warn/30', bad: 'bg-bad-soft text-ink border-bad/30', good: 'bg-good-soft text-ink border-good/30' }[tone];
  return <div className={cx('rounded-xl border px-3 py-2.5 text-sm', t, className)}>{children}</div>;
}

export function pct(x: number | undefined): string {
  return x === undefined ? '—' : `${Math.round(x * 100)}%`;
}
