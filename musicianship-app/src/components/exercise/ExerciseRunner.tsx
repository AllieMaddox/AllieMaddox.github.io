import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import type { ExerciseItem, ItemScore } from '../../exercises/types';
import { scoreResponse } from '../../exercises/scoring';
import { audioSupported } from '../../lib/audio/engine';
import { Notation } from '../notation/Notation';
import { AudioButton } from './AudioButton';
import { AccidentalsInput, ChoiceInput, NoteNameInput, SelfInput, SequenceInput } from './inputs';
import { TapInput } from './TapInput';
import { PerformanceFlow, type PerformanceValue } from './PerformanceFlow';
import { Badge, Button, Card, cx, Notice, pct, ProgressBar } from '../ui';
import { Icon } from '../Icon';

export interface RunResult {
  items: ExerciseItem[];
  scores: (ItemScore | null)[];
  values: unknown[];
  responseMs: number[];
  correct: number;
  total: number;
  accuracy: number;
  medianMs?: number;
  scoringSource: 'auto' | 'self';
  assisted: boolean;
  retries: number;
  skipped: number;
  performance: PerformanceValue[];
}

interface Saved { i: number; scores: (ItemScore | null)[]; values: unknown[]; ms: number[]; assisted: boolean; retries: number; ids: string[] }

export function median(xs: number[]): number | undefined {
  if (!xs.length) return undefined;
  const s = [...xs].sort((a, b) => a - b);
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m] : Math.round((s[m - 1] + s[m]) / 2);
}

export function summarize(items: ExerciseItem[], scores: (ItemScore | null)[], values: unknown[], ms: number[], assisted: boolean, retries: number): RunResult {
  const done = scores.map((s, i) => ({ s, i })).filter((x): x is { s: ItemScore; i: number } => !!x.s);
  const total = done.length;
  const sum = done.reduce((a, x) => a + x.s.score, 0);
  const timed = done.filter((x) => items[x.i].timed && x.s.correct).map((x) => ms[x.i]);
  const selfScored = done.some((x) => ['self', 'performance'].includes(items[x.i].input.kind));
  return {
    items, scores, values, responseMs: ms,
    correct: done.filter((x) => x.s.correct).length,
    total,
    accuracy: total ? sum / total : 0,
    medianMs: median(timed),
    scoringSource: selfScored ? 'self' : 'auto',
    assisted, retries,
    skipped: scores.length - total,
    performance: done.filter((x) => items[x.i].input.kind === 'performance').map((x) => values[x.i] as PerformanceValue),
  };
}

export function ExerciseRunner({ items, runKey, assessment = false, title, onFinish, onExit, afterSummary, canSkipAll = true }: {
  items: ExerciseItem[];
  runKey: string;
  assessment?: boolean;
  title: ReactNode;
  /** Called once when every item is answered or skipped. May return messages to show. */
  onFinish: (r: RunResult) => Promise<string[] | void> | string[] | void;
  onExit: () => void;
  afterSummary?: (r: RunResult) => ReactNode;
  canSkipAll?: boolean;
}) {
  const storageKey = `mp-run:${runKey}`;
  const restored = useMemo<Saved | null>(() => {
    try {
      const s = JSON.parse(localStorage.getItem(storageKey) ?? 'null') as Saved | null;
      if (s && s.ids.join() === items.map((x) => x.id).join() && s.i < items.length) return s;
    } catch { /* ignore */ }
    return null;
  }, [storageKey, items]);
  const [i, setI] = useState(restored?.i ?? 0);
  const [scores, setScores] = useState<(ItemScore | null)[]>(restored?.scores ?? items.map(() => null));
  const [values, setValues] = useState<unknown[]>(restored?.values ?? items.map(() => undefined));
  const [ms, setMs] = useState<number[]>(restored?.ms ?? items.map(() => 0));
  const [assisted, setAssisted] = useState(restored?.assisted ?? false);
  const [retries, setRetries] = useState(restored?.retries ?? 0);
  const [answered, setAnswered] = useState<{ value: unknown } | null>(null);
  const [finished, setFinished] = useState<RunResult | null>(null);
  const [messages, setMessages] = useState<string[]>([]);
  const [saving, setSaving] = useState(false);
  const shownAt = useRef(performance.now());
  const item = items[i];

  useEffect(() => { shownAt.current = performance.now(); setAnswered(null); window.scrollTo(0, 0); }, [i]);

  const persist = (next: Saved) => { try { localStorage.setItem(storageKey, JSON.stringify(next)); } catch { /* quota */ } };

  const complete = useCallback(async (sc: (ItemScore | null)[], vals: unknown[], times: number[]) => {
    const r = summarize(items, sc, vals, times, assisted, retries);
    setFinished(r);
    setSaving(true);
    try {
      const msgs = await onFinish(r);
      if (msgs) setMessages(msgs);
      localStorage.removeItem(storageKey);
    } finally { setSaving(false); }
  }, [items, assisted, retries, onFinish, storageKey]);

  const submit = useCallback((value: unknown) => {
    if (answered) return;
    const elapsed = Math.round(performance.now() - shownAt.current);
    const s = scoreResponse(item, value);
    const sc = scores.map((x, j) => (j === i ? s : x));
    const vals = values.map((x, j) => (j === i ? value : x));
    const times = ms.map((x, j) => (j === i ? elapsed : x));
    setScores(sc); setValues(vals); setMs(times);
    setAnswered({ value });
    persist({ i: i + 1, scores: sc, values: vals, ms: times, assisted, retries, ids: items.map((x) => x.id) });
    if (assessment || item.input.kind === 'performance') {
      // No per-item feedback in assessments; performances have their own verification step.
      if (i + 1 >= items.length) void complete(sc, vals, times);
      else setI(i + 1);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [answered, item, scores, values, ms, i, assessment, items, assisted, retries, complete]);

  const advance = () => {
    if (i + 1 >= items.length) void complete(scores, values, ms);
    else setI(i + 1);
  };

  const skip = () => {
    const sc = scores.map((x, j) => (j === i ? null : x));
    persist({ i: i + 1, scores: sc, values, ms, assisted, retries, ids: items.map((x) => x.id) });
    if (i + 1 >= items.length) void complete(sc, values, ms);
    else setI(i + 1);
  };

  useEffect(() => { if (finished) window.scrollTo(0, 0); }, [finished]);

  useEffect(() => {
    if (!answered || assessment) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Enter' && !(e.target instanceof HTMLTextAreaElement)) { e.preventDefault(); advance(); } };
    const t = setTimeout(() => window.addEventListener('keydown', onKey), 150);
    return () => { clearTimeout(t); window.removeEventListener('keydown', onKey); };
  });

  if (finished) {
    return (
      <div className="space-y-4">
        <Card>
          <div className="text-xs font-medium uppercase tracking-wider text-muted">{assessment ? 'Section complete' : 'Set complete'}</div>
          <div className="mt-1 flex items-baseline gap-3">
            <div className="font-display text-4xl tabular-nums">{finished.total ? pct(finished.accuracy) : '—'}</div>
            <div className="text-sm text-muted">{finished.correct} of {finished.total} fully correct{finished.skipped ? ` · ${finished.skipped} skipped` : ''}{finished.medianMs ? ` · median ${(finished.medianMs / 1000).toFixed(1)} s` : ''}</div>
          </div>
          <div className="mt-2 flex flex-wrap gap-1.5">
            <Badge tone={finished.scoringSource === 'auto' ? 'accent' : 'warn'}>{finished.scoringSource === 'auto' ? 'Measured by the app' : 'Self-assessed'}</Badge>
            {finished.assisted && <Badge tone="warn">Assisted</Badge>}
            {finished.retries > 0 && <Badge>{finished.retries} retr{finished.retries === 1 ? 'y' : 'ies'}</Badge>}
          </div>
          {saving && <p className="mt-2 text-sm text-muted">Saving…</p>}
          {messages.length > 0 && <ul className="mt-3 space-y-1">{messages.map((m, k) => <li key={k} className="text-sm"><Icon name="check" className="mr-1 inline size-4 text-good" />{m}</li>)}</ul>}
        </Card>
        {!assessment && finished.scores.some((s, k) => s && !s.correct && finished.items[k].input.kind !== 'performance') && (
          <Card>
            <h3 className="mb-2 text-base">To review</h3>
            <ul className="space-y-2 text-sm">
              {finished.items.map((it, k) => finished.scores[k] && !finished.scores[k]!.correct && it.input.kind !== 'performance' ? (
                <li key={it.id} className="border-l-2 border-bad pl-3"><div className="font-medium">{it.prompt}</div><div className="text-muted">{finished.scores[k]!.feedback}</div></li>
              ) : null)}
            </ul>
          </Card>
        )}
        {afterSummary?.(finished)}
        <Button className="w-full" onClick={onExit} disabled={saving}>Done</Button>
      </div>
    );
  }

  const audioBlocked = item.needsAudio && !audioSupported();
  const score = scores[i];

  return (
    <div className="space-y-4">
      <div className="flex items-center gap-3">
        <button type="button" onClick={onExit} aria-label="Leave exercise (progress is kept)" className="grid size-11 place-items-center rounded-xl text-muted hover:bg-surface-2"><Icon name="x" /></button>
        <div className="min-w-0 flex-1">
          <div className="truncate text-sm font-medium">{title}</div>
          <ProgressBar value={(i + (answered ? 1 : 0)) / items.length} label="Set progress" />
        </div>
        <div className="text-sm tabular-nums text-muted">{i + 1}/{items.length}</div>
      </div>
      {restored && i === restored.i && !answered && i > 0 && <Notice>Resumed where you left off.</Notice>}

      <Card>
        <h2 className="text-[19px] leading-snug">{item.prompt}</h2>
        {item.detail && <p className="mt-1 text-sm text-muted">{item.detail}</p>}
      </Card>

      {item.notation && item.input.kind !== 'performance' && <Notation spec={item.notation} />}

      {item.audio && item.audio.length > 0 && item.input.kind !== 'performance' && (
        <div className="flex flex-wrap gap-2">
          {item.audio.map((c, k) => (
            <AudioButton key={`${item.id}-${k}`} clip={c} autoPlay={k === 0 && item.autoplay && !answered} size={k === 0 ? 'lg' : 'md'}
              onPlay={() => { if (item.type === 'rhythm-tap' && !answered) setAssisted(true); }} />
          ))}
          {item.type === 'rhythm-tap' && <span className="self-center text-xs text-muted">Hearing the rhythm first counts as assisted.</span>}
        </div>
      )}

      {audioBlocked ? (
        <Notice tone="warn">This exercise needs sound, which this browser cannot play. Skip it for now.</Notice>
      ) : (
        <div>
          {item.input.kind === 'choice' && <ChoiceInput item={item} input={item.input} answered={assessment ? null : answered} onSubmit={submit} />}
          {item.input.kind === 'note-name' && <NoteNameInput key={item.id} item={item} input={item.input} answered={assessment ? null : answered} onSubmit={submit} />}
          {item.input.kind === 'accidentals' && <AccidentalsInput key={item.id} item={item} input={item.input} answered={assessment ? null : answered} onSubmit={submit} />}
          {item.input.kind === 'sequence' && <SequenceInput key={item.id} item={item} input={item.input} answered={assessment ? null : answered} onSubmit={submit} />}
          {item.input.kind === 'tap' && <TapInput key={item.id} item={item} input={item.input} answered={answered} onSubmit={submit} onRetry={() => setRetries((r) => r + 1)} />}
          {item.input.kind === 'self' && <SelfInput key={item.id} item={item} input={item.input} answered={answered} onSubmit={submit} />}
          {item.input.kind === 'performance' && <PerformanceFlow key={item.id} item={item} input={item.input} answered={null} onSubmit={submit} onAssist={() => setAssisted(true)} />}
        </div>
      )}

      {answered && score && !assessment && item.input.kind !== 'performance' && (
        <div className={cx('rounded-2xl border p-4', score.correct ? 'border-good/40 bg-good-soft' : score.score > 0 ? 'border-warn/40 bg-warn-soft' : 'border-bad/40 bg-bad-soft')} role="status">
          <div className="font-medium">{score.correct ? 'Correct' : score.score > 0 ? `Partly correct (${pct(score.score)})` : 'Not quite'}</div>
          <p className="mt-1 text-sm">{score.feedback}</p>
          {item.reveal && <div className="mt-3"><div className="mb-1 text-xs text-muted">Answer</div><Notation spec={item.reveal} /></div>}
        </div>
      )}

      <div className="flex gap-2">
        {!answered && (canSkipAll || audioBlocked) && <Button variant="ghost" onClick={skip}>{audioBlocked ? 'Skip' : "Can't do this one now"}</Button>}
        {answered && !assessment && item.input.kind !== 'performance' && <Button className="flex-1" size="lg" onClick={advance}>{i + 1 >= items.length ? 'See results' : 'Next'}</Button>}
      </div>
    </div>
  );
}
