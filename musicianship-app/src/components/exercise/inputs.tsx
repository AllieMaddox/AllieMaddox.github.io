import { useEffect, useState } from 'react';
import type { ExerciseItem, ItemInput } from '../../exercises/types';
import { LETTERS, pcName, type Letter } from '../../lib/music/pitch';
import { Button, cx } from '../ui';
import { Notation } from '../notation/Notation';
import { AudioButton } from './AudioButton';

type Answered = { value: unknown } | null;
export interface InputProps<K extends ItemInput['kind']> {
  item: ExerciseItem;
  input: Extract<ItemInput, { kind: K }>;
  answered: Answered;
  onSubmit: (value: unknown) => void;
}

const choiceTone = (state: 'idle' | 'right' | 'wrong' | 'chosen' | 'dim') => ({
  idle: 'border-line bg-surface hover:border-accent',
  chosen: 'border-accent bg-accent-soft',
  right: 'border-good bg-good-soft',
  wrong: 'border-bad bg-bad-soft',
  dim: 'border-line bg-surface opacity-50',
}[state]);

export function ChoiceInput({ input, answered, onSubmit }: InputProps<'choice'>) {
  const hasNotation = input.choices.some((c) => c.notation);
  const cols = input.columns ?? (hasNotation ? 2 : input.choices.length > 4 ? 2 : input.choices.some((c) => c.label.length > 22) ? 1 : 2);
  useEffect(() => {
    if (answered) return;
    const onKey = (e: KeyboardEvent) => {
      const n = Number(e.key);
      if (n >= 1 && n <= input.choices.length && !(e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement)) onSubmit(input.choices[n - 1].id);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [answered, input, onSubmit]);
  return (
    <div className={cx('grid gap-2', cols === 1 ? 'grid-cols-1' : cols === 3 ? 'grid-cols-3' : 'grid-cols-2')}>
      {input.choices.map((c) => {
        const picked = answered?.value === c.id;
        const state = !answered ? 'idle' : c.id === input.answer ? 'right' : picked ? 'wrong' : 'dim';
        return (
          <button key={c.id} type="button" disabled={!!answered} onClick={() => onSubmit(c.id)}
            className={cx('min-h-13 rounded-xl border-2 px-3 py-2 text-left text-[15px] font-medium transition', choiceTone(state))}>
            {c.notation ? <Notation spec={c.notation} className="pointer-events-none" /> : null}
            <span className={c.notation ? 'mt-1 block text-center text-sm' : ''}>{c.label}</span>
          </button>
        );
      })}
    </div>
  );
}

const ACC_LABEL: Record<number, string> = { [-2]: '𝄫', [-1]: '♭', 0: '♮', 1: '♯', 2: '𝄪' };

export function NoteNameInput({ input, answered, onSubmit }: InputProps<'note-name'>) {
  const [acc, setAcc] = useState(0);
  const accs = input.allowAccidentals ? [-1, 0, 1] : [];
  const v = answered?.value as { letter: Letter; acc: number } | undefined;
  return (
    <div className="space-y-3">
      {accs.length > 0 && (
        <div className="flex justify-center gap-2" role="radiogroup" aria-label="Accidental">
          {accs.map((a) => (
            <button key={a} type="button" role="radio" aria-checked={acc === a} disabled={!!answered} onClick={() => setAcc(a)}
              className={cx('min-h-11 min-w-14 rounded-xl border-2 text-lg', acc === a ? 'border-accent bg-accent-soft' : 'border-line bg-surface')}>{ACC_LABEL[a]}</button>
          ))}
        </div>
      )}
      <div className="grid grid-cols-7 gap-1.5">
        {LETTERS.map((l) => {
          const state = !answered ? 'idle' : l === input.answer.letter ? 'right' : v?.letter === l ? 'wrong' : 'dim';
          return (
            <button key={l} type="button" disabled={!!answered} onClick={() => onSubmit({ letter: l, acc: input.allowAccidentals ? acc : 0 })}
              className={cx('min-h-14 rounded-xl border-2 font-display text-xl', choiceTone(state))}>{l}</button>
          );
        })}
      </div>
      {answered && v && <p className="text-center text-sm text-muted">You answered {pcName(v)}; the note is {pcName(input.answer)}.</p>}
    </div>
  );
}

export function AccidentalsInput({ input, answered, onSubmit }: InputProps<'accidentals'>) {
  const [vals, setVals] = useState<number[]>(() => input.letters.map((_, i) => (input.given.includes(i) ? input.answer[i] : 0)));
  const opts = input.maxAcc === 2 ? [-2, -1, 0, 1, 2] : [-1, 0, 1];
  return (
    <div className="space-y-3">
      <div className="space-y-2">
        {input.letters.map((l, i) => {
          const given = input.given.includes(i);
          const wrong = answered && !given && vals[i] !== input.answer[i];
          return (
            <div key={i} className={cx('flex items-center gap-2 rounded-xl border px-2 py-1.5', wrong ? 'border-bad bg-bad-soft' : answered && !given ? 'border-good bg-good-soft' : 'border-line')}>
              <span className="w-12 shrink-0 text-xs text-muted">{input.labels?.[i] ?? i + 1}</span>
              <span className="w-12 font-display text-xl">{pcName({ letter: l, acc: vals[i] })}</span>
              {given ? <span className="text-xs text-muted">given</span> : (
                <div className="ml-auto flex gap-1">
                  {opts.map((a) => (
                    <button key={a} type="button" disabled={!!answered} aria-label={`${l} ${ACC_LABEL[a]}`} onClick={() => setVals((v) => v.map((x, j) => (j === i ? a : x)))}
                      className={cx('min-h-10 min-w-10 rounded-lg border text-base', vals[i] === a ? 'border-accent bg-accent text-on-accent' : 'border-line bg-surface')}>{ACC_LABEL[a]}</button>
                  ))}
                </div>
              )}
              {wrong && <span className="ml-1 text-sm font-medium text-bad">→ {pcName({ letter: l, acc: input.answer[i] })}</span>}
            </div>
          );
        })}
      </div>
      {!answered && <Button className="w-full" onClick={() => onSubmit(vals)}>Check spelling</Button>}
    </div>
  );
}

export function SequenceInput({ input, answered, onSubmit }: InputProps<'sequence'>) {
  const [seq, setSeq] = useState<(string | null)[]>(() => input.answer.map((a, i) => (i < input.given ? a : null)));
  const label = (id: string | null) => (id ? input.options.find((o) => o.id === id)?.label ?? id : '');
  const nextEmpty = seq.findIndex((x) => x === null);
  const put = (id: string) => { if (nextEmpty < 0) return; setSeq((s) => s.map((x, i) => (i === nextEmpty ? id : x))); };
  const clear = (i: number) => { if (i < input.given || answered) return; setSeq((s) => s.map((x, j) => (j === i ? null : x))); };
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap gap-1.5" aria-label="Your answer">
        {seq.map((x, i) => {
          const wrong = answered && i >= input.given && x !== input.answer[i];
          return (
            <button key={i} type="button" onClick={() => clear(i)}
              className={cx('min-h-12 min-w-12 rounded-xl border-2 px-2 font-display text-lg', i < input.given ? 'border-line bg-surface-2 text-muted' : wrong ? 'border-bad bg-bad-soft' : answered ? 'border-good bg-good-soft' : i === nextEmpty ? 'border-accent border-dashed' : x ? 'border-accent bg-accent-soft' : 'border-line border-dashed')}>
              {label(x)}{wrong && <span className="block text-xs text-bad">{label(input.answer[i])}</span>}
            </button>
          );
        })}
      </div>
      {!answered && (
        <>
          <div className="grid grid-cols-4 gap-1.5 sm:grid-cols-8">
            {input.options.map((o) => (
              <button key={o.id} type="button" onClick={() => put(o.id)} disabled={nextEmpty < 0}
                className="min-h-12 rounded-xl border border-line bg-surface font-display text-lg hover:border-accent disabled:opacity-40">{o.label}</button>
            ))}
          </div>
          <div className="flex gap-2">
            <Button variant="secondary" onClick={() => setSeq(input.answer.map((a, i) => (i < input.given ? a : null)))}>Clear</Button>
            <Button className="flex-1" disabled={nextEmpty >= 0} onClick={() => onSubmit(seq)}>Check</Button>
          </div>
          <p className="text-xs text-muted">Tap a box to clear it.</p>
        </>
      )}
    </div>
  );
}

export function SelfInput({ input, answered, onSubmit, onAssist }: InputProps<'self'> & { onAssist?: () => void }) {
  const [checked, setChecked] = useState(false);
  return (
    <div className="space-y-3">
      {input.checkClip && (
        <div className="flex items-center gap-2">
          <AudioButton clip={input.checkClip} label={checked ? 'Hear the check again' : input.checkLabel ?? 'Sing first, then check'} onPlay={() => { setChecked(true); if (!input.checkOptional) onAssist?.(); }} />
        </div>
      )}
      <div className="grid gap-2">
        {input.rubric.map((r) => (
          <button key={r.id} type="button" disabled={!!answered || (!!input.checkClip && !input.checkOptional && !checked)} onClick={() => onSubmit(r.id)}
            className={cx('min-h-12 rounded-xl border-2 px-3 text-left font-medium disabled:opacity-40', answered?.value === r.id ? 'border-accent bg-accent-soft' : 'border-line bg-surface')}>{r.label}</button>
        ))}
      </div>
      {input.checkClip && !input.checkOptional && !checked && <p className="text-xs text-muted">Rating unlocks after you have sung and listened to the check, so your rating is based on evidence.</p>}
    </div>
  );
}

