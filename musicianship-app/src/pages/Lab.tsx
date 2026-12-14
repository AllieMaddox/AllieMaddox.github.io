import { useMemo, useState } from 'react';
import { useStore } from '../state/store';
import { generateSet, TYPE_INFO } from '../exercises/registry';
import type { ExerciseParams, ExerciseType } from '../exercises/types';
import { TRACKS, TRACK_IDS } from '../engine/curriculum';
import { ExerciseRunner } from '../components/exercise/ExerciseRunner';
import { runToAttempt, skillForType, withProfile } from '../state/practice';
import { Badge, Button, Card, Field, Input, PageHeader, Select, TrackDot, Notice, cx } from '../components/ui';
import { keyName, keyFromFifths } from '../lib/music/keys';
import { COMMON_INTERVALS, intervalName, parseInterval } from '../lib/music/intervals';
import { Icon } from '../components/Icon';
import { useNavigate } from 'react-router-dom';

const METER_OPTS = ['2/4', '3/4', '4/4', '6/8', '9/8', '12/8'];

export function LabPage() {
  const { data, recordAttempt } = useStore();
  const nav = useNavigate();
  const [type, setType] = useState<ExerciseType | null>(null);
  const [level, setLevel] = useState(2);
  const [count, setCount] = useState(0);
  const [params, setParams] = useState<ExerciseParams>({});
  const [run, setRun] = useState<string | null>(null);
  const info = type ? TYPE_INFO[type] : null;
  const n = count || info?.defaultCount || 8;
  const items = useMemo(() => (type && run ? generateSet({ type, level, params: withProfile(params, data.profile) }, n, run) : []),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [run]);

  if (type && run) {
    return (
      <ExerciseRunner items={items} runKey={run} title={`Lab · ${info!.label} · level ${level}`} onExit={() => setRun(null)}
        onFinish={async (r) => {
          if (!r.total) return;
          const skillId = skillForType(type, level, params);
          const out = await recordAttempt(runToAttempt(r, { skillId, type, level, context: 'lab', exerciseId: run }));
          return out.messages;
        }} />
    );
  }

  const set = <K extends keyof ExerciseParams>(k: K, v: ExerciseParams[K] | undefined) => setParams((p) => { const n2 = { ...p }; if (v === undefined || v === '') delete n2[k]; else n2[k] = v; return n2; });

  return (
    <div className="space-y-5">
      <button type="button" onClick={() => (type ? setType(null) : nav('/learn'))} className="-ml-2 inline-flex min-h-11 items-center gap-1 rounded-xl px-2 text-sm text-muted hover:text-ink"><Icon name="back" className="size-4" />{type ? 'All exercises' : 'Learn'}</button>
      <PageHeader title={type ? info!.label : 'Practice Lab'} subtitle={type ? 'Choose settings. Every set is freshly generated.' : 'Practise any exercise type with your own settings. Results count toward the matching skill, marked as Lab practice.'} />
      {!type && TRACK_IDS.map((t) => (
        <section key={t}>
          <div className="mb-2 flex items-center gap-2 text-xs font-medium uppercase tracking-wider text-muted"><TrackDot track={t} />{TRACKS[t].name}</div>
          <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-2">
            {(Object.keys(TYPE_INFO) as ExerciseType[]).filter((k) => TYPE_INFO[k].track === t).map((k) => (
              <button key={k} type="button" onClick={() => { setType(k); setParams({}); setCount(0); }} className="flex min-h-12 items-center justify-between gap-2 rounded-xl border border-line bg-surface px-3 text-left hover:border-accent">
                <span className="font-medium">{TYPE_INFO[k].label}</span>
                <span className="flex gap-1">{TYPE_INFO[k].needsAudio && <Icon name="headphones" className="size-4 text-muted" title="Uses sound" />}{TYPE_INFO[k].needsSinging && <Icon name="mic" className="size-4 text-muted" title="Singing" />}</span>
              </button>
            ))}
          </div>
        </section>
      ))}
      {type && info && (
        <Card className="space-y-4">
          <Field label={`Difficulty level: ${level}`} hint="1 = foundational · 5 = advanced">
            <input type="range" min={1} max={5} value={level} onChange={(e) => setLevel(Number(e.target.value))} className="w-full accent-[var(--color-accent)]" />
          </Field>
          <Field label="Number of items"><Input type="number" min={1} max={30} value={count || info.defaultCount} onChange={(e) => setCount(Math.max(1, Math.min(30, Number(e.target.value) || 1)))} /></Field>
          {info.settings.includes('clef') && (
            <Field label="Clef"><Select value={params.clef ?? ''} onChange={(e) => set('clef', (e.target.value || undefined) as ExerciseParams['clef'])}><option value="">By level</option><option value="treble">Treble</option><option value="bass">Bass</option><option value="mixed">Mixed</option></Select></Field>
          )}
          {info.settings.includes('fifths') && (
            <Field label="Key"><Select value={params.fifths ?? ''} onChange={(e) => set('fifths', e.target.value === '' ? undefined : Number(e.target.value))}>
              <option value="">Random (by level)</option>
              {Array.from({ length: 15 }, (_, i) => i - 7).map((f) => <option key={f} value={f}>{keyName(keyFromFifths(f, 'major'))} / {keyName(keyFromFifths(f, 'minor'))}</option>)}
            </Select></Field>
          )}
          {info.settings.includes('mode') && (
            <Field label="Mode"><Select value={params.mode ?? ''} onChange={(e) => set('mode', (e.target.value || undefined) as ExerciseParams['mode'])}><option value="">By level</option><option value="major">Major</option><option value="minor">Minor</option><option value="both">Both</option></Select></Field>
          )}
          {info.settings.includes('meter') && (
            <Field label="Meter"><Select value={params.meter ?? ''} onChange={(e) => set('meter', e.target.value || undefined)}><option value="">By level</option>{METER_OPTS.map((m) => <option key={m}>{m}</option>)}</Select></Field>
          )}
          {info.settings.includes('bpm') && (
            <Field label="Tempo (beats per minute)" hint="Leave blank for the level default."><Input type="number" min={40} max={160} value={params.bpm ?? ''} onChange={(e) => set('bpm', e.target.value ? Math.max(40, Math.min(160, Number(e.target.value))) : undefined)} /></Field>
          )}
          {info.settings.includes('measures') && (
            <Field label="Measures"><Input type="number" min={1} max={12} value={params.measures ?? ''} onChange={(e) => set('measures', e.target.value ? Math.max(1, Math.min(12, Number(e.target.value))) : undefined)} /></Field>
          )}
          {info.settings.includes('metronome') && (
            <Field label="Metronome"><Select value={params.metronome ?? ''} onChange={(e) => set('metronome', (e.target.value || undefined) as ExerciseParams['metronome'])}><option value="">By level</option><option value="on">Click throughout</option><option value="count-in">Count-in only (timed)</option></Select></Field>
          )}
          {info.settings.includes('require') && (
            <Field label="Focus rhythm"><Select value={params.require ?? ''} onChange={(e) => set('require', e.target.value || undefined)}>
              <option value="">Any</option>{['eighths', 'sixteenths', 'dotted', 'rests', 'syncopation', 'triplets', 'ties', 'compound'].map((r) => <option key={r}>{r}</option>)}
            </Select></Field>
          )}
          {info.settings.includes('direction') && (
            <Field label="Direction"><Select value={params.direction ?? ''} onChange={(e) => set('direction', (e.target.value || undefined) as ExerciseParams['direction'])}><option value="">By level</option><option value="asc">Ascending</option><option value="desc">Descending</option><option value="harmonic">Harmonic</option><option value="mixed">Mixed</option></Select></Field>
          )}
          {info.settings.includes('intervals') && (
            <div>
              <div className="mb-1.5 text-sm font-medium">Intervals (none selected = by level)</div>
              <div className="flex flex-wrap gap-1.5">
                {COMMON_INTERVALS.map((iv) => {
                  const on = params.intervals?.includes(iv);
                  return <button key={iv} type="button" aria-pressed={on} title={intervalName(parseInterval(iv))} onClick={() => { const cur = params.intervals ?? []; const nx = on ? cur.filter((x) => x !== iv) : [...cur, iv]; set('intervals', nx.length ? nx : undefined); }}
                    className={cx('min-h-10 min-w-11 rounded-lg border px-2 text-sm', on ? 'border-accent bg-accent text-on-accent' : 'border-line bg-surface')}>{iv}</button>;
                })}
              </div>
              {params.intervals && params.intervals.length < 2 && <p className="mt-1 text-xs text-warn">Choose at least two intervals so the question is meaningful.</p>}
            </div>
          )}
          {info.settings.includes('harmonic') && (
            <label className="flex min-h-11 items-center gap-2 text-sm"><input type="checkbox" className="size-5" checked={!!params.harmonic} onChange={(e) => set('harmonic', e.target.checked || undefined)} />Harmonic (stacked) intervals</label>
          )}
          {info.settings.includes('accidentals') && (
            <label className="flex min-h-11 items-center gap-2 text-sm"><input type="checkbox" className="size-5" checked={!!params.accidentals} onChange={(e) => set('accidentals', e.target.checked || undefined)} />Include accidentals</label>
          )}
          {info.settings.includes('singPart') && (
            <Field label="Part you sing"><Select value={params.singPart ?? ''} onChange={(e) => set('singPart', (e.target.value || undefined) as ExerciseParams['singPart'])}><option value="">Lower (harmony)</option><option value="upper">Upper (melody)</option></Select></Field>
          )}
          {info.settings.includes('variant') && type === 'sight-singing' && (
            <Field label="Variant"><Select value={params.variant ?? ''} onChange={(e) => set('variant', e.target.value || undefined)}><option value="">Diatonic</option><option value="chromatic">Chromatic</option></Select></Field>
          )}
          <div className="flex flex-wrap gap-1.5">{info.needsAudio && <Badge>Uses sound</Badge>}{info.needsSinging && <Badge>Singing aloud</Badge>}</div>
          {info.needsSinging && <Notice>Range: {data.profile.vocalRangeSet ? 'your saved vocal range' : 'default A3–E5 — set yours in Settings'}.</Notice>}
          <Button className="w-full" size="lg" disabled={!!params.intervals && params.intervals.length < 2} onClick={() => setRun(`lab:${type}:${Date.now()}`)}>Start</Button>
        </Card>
      )}
    </div>
  );
}
