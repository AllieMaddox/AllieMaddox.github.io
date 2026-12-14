import { useEffect, useMemo, useState } from 'react';
import type { AudioClip, NotationSpec, NStaff } from '../../exercises/types';
import type { InputProps } from './inputs';
import { melodyAudio, melodyStaff } from '../../exercises/common';
import { quarterBpm } from '../../exercises/gen-rhythm';
import { beatTicks, beatsPerMeasure, isCompound, TPQ } from '../../lib/music/rhythm';
import { midi, pitchName } from '../../lib/music/pitch';
import { degreePitch, type MelodyNote } from '../../lib/music/melody';
import { useStore } from '../../state/store';
import { Notation } from '../notation/Notation';
import { AudioButton } from './AudioButton';
import { Button, cx, Field, Input, Notice } from '../ui';

export interface PerformanceValue {
  score: number;
  /** self rating of the first attempt, before hearing the melody */
  firstRating: number;
  /** rating after hearing the reference (if changed) */
  verifiedRating?: number;
  pitch?: number;
  rhythm?: number;
  keptGoing?: boolean;
  tonal?: 'held' | 'slight' | 'lost';
  trouble: number[];
  startHelp: 'tonic' | 'first-note' | 'own' | 'none';
  correctiveReps: number;
  againstPart?: number;
  recording?: string;
  labelsShown: boolean;
}

const ACCURACY = [
  { v: 1, label: 'Every note' },
  { v: 0.85, label: 'Nearly all (1–2 slips)' },
  { v: 0.7, label: 'Most' },
  { v: 0.5, label: 'About half' },
  { v: 0.2, label: 'Few' },
];

type Step = 'inspect' | 'pitch' | 'prep' | 'perform' | 'rate' | 'against' | 'verify' | 'correct';

function steps(workflow: string): Step[] {
  if (workflow === 'audiation') return ['inspect', 'prep', 'rate', 'verify'];
  if (workflow === 'harmony-part') return ['inspect', 'pitch', 'perform', 'rate', 'against', 'verify', 'correct'];
  return ['inspect', 'pitch', 'prep', 'perform', 'rate', 'verify', 'correct'];
}

const STEP_LABEL: Record<Step, string> = {
  inspect: 'Inspect', pitch: 'Starting pitch', prep: 'Silent prep', perform: 'Perform', rate: 'First attempt', against: 'With the other part', verify: 'Verify', correct: 'Corrective practice',
};

function Choices<T extends string | number>({ options, value, onChange, label }: { options: { v: T; label: string }[]; value?: T; onChange: (v: T) => void; label: string }) {
  return (
    <div>
      <div className="mb-1.5 text-sm font-medium">{label}</div>
      <div role="radiogroup" aria-label={label} className="flex flex-wrap gap-1.5">
        {options.map((o) => (
          <button key={String(o.v)} type="button" role="radio" aria-checked={value === o.v} onClick={() => onChange(o.v)}
            className={cx('min-h-11 rounded-xl border px-3 text-sm font-medium', value === o.v ? 'border-accent bg-accent text-on-accent' : 'border-line bg-surface')}>{o.label}</button>
        ))}
      </div>
    </div>
  );
}

function withHighlights(staff: NStaff, trouble: Set<number>): NStaff {
  if (!trouble.size) return staff;
  return { ...staff, measures: staff.measures.map((m, i) => (trouble.has(i) ? { ...m, notes: m.notes.map((n) => (n.rest ? n : { ...n, highlight: 'error' as const })) } : m)) };
}

export function PerformanceFlow({ item, input, answered, onSubmit, onAssist }: InputProps<'performance'> & { onAssist?: () => void }) {
  const { data } = useStore();
  const perf = item.performance!;
  const wf = input.workflow;
  const order = steps(wf);
  const [step, setStep] = useState<Step>('inspect');
  const [inspectStart] = useState(() => Date.now());
  const [elapsed, setElapsed] = useState(0);
  const [startHelp, setStartHelp] = useState<PerformanceValue['startHelp']>('none');
  const [pitchR, setPitch] = useState<number>();
  const [rhythmR, setRhythm] = useState<number>();
  const [keptGoing, setKeptGoing] = useState<boolean>();
  const [tonal, setTonal] = useState<PerformanceValue['tonal']>();
  const [match, setMatch] = useState<number>();
  const [against, setAgainst] = useState<number>();
  const [trouble, setTrouble] = useState<Set<number>>(new Set());
  const [verified, setVerified] = useState<number>();
  const [reps, setReps] = useState(0);
  const [recording, setRecording] = useState('');
  const [showLabels, setShowLabels] = useState(data.profile.learning.showSolfegeLabels);
  const [labelsUsed, setLabelsUsed] = useState(data.profile.learning.showSolfegeLabels);
  const firstDone = order.indexOf(step) > order.indexOf('rate');

  useEffect(() => {
    if (step !== 'inspect') return;
    const t = setInterval(() => setElapsed(Math.floor((Date.now() - inspectStart) / 1000)), 1000);
    return () => clearInterval(t);
  }, [step, inspectStart]);

  const m = perf.melody;
  const compound = isCompound(m.meter);
  const qbpm = quarterBpm(perf.bpm, compound);
  const spt = 60 / qbpm / TPQ;
  const singLower = wf === 'harmony-part' && perf.singPart !== 'upper';
  const myNotes: MelodyNote[] = singLower ? perf.lower! : m.notes;
  const otherNotes: MelodyNote[] | undefined = wf === 'harmony-part' ? (singLower ? m.notes : perf.lower) : undefined;
  const measureCount = m.measures.length;
  const countInTicks = beatsPerMeasure(m.meter) * beatTicks(m.meter);
  const countIn = useMemo(() => Array.from({ length: beatsPerMeasure(m.meter) }, (_, b) => ({ t: b * beatTicks(m.meter) * spt, accent: b === 0 })), [m.meter, spt]);

  const clips = useMemo(() => {
    const tonicMidi = midi(m.tonic);
    const third = midi(degreePitch(m.tonic, m.key, 2));
    const fifth = midi(degreePitch(m.tonic, m.key, 4));
    const tonicChord: AudioClip = { label: 'Play tonic (do–mi–sol–do)', events: [{ t: 0, midi: [tonicMidi], d: 0.45 }, { t: 0.5, midi: [third], d: 0.45 }, { t: 1, midi: [fifth], d: 0.45 }, { t: 1.5, midi: [tonicMidi], d: 0.5 }, { t: 2.1, midi: [tonicMidi, third, fifth], d: 1.2 }] };
    const first = myNotes.find((n) => n.pitch)!;
    const firstNote: AudioClip = { label: `Play first note (${pitchName(first.pitch!)})`, events: [{ t: 0, midi: [midi(first.pitch!)], d: 1.5 }] };
    const ci = countInTicks * spt;
    const countInClip: AudioClip = { label: 'Count-in (one measure)', events: [], clicks: countIn };
    const mine: AudioClip = { label: 'Play your part', events: melodyAudio(myNotes, qbpm) };
    const other: AudioClip | undefined = otherNotes && { label: 'Sing with the other part', events: melodyAudio(otherNotes, qbpm, ci), clicks: countIn };
    const both: AudioClip | undefined = otherNotes && { label: 'Play both parts', events: [...melodyAudio(m.notes, qbpm), ...melodyAudio(perf.lower!, qbpm)].sort((a, b) => a.t - b.t) };
    const melodyClip: AudioClip = { label: 'Play the melody', events: melodyAudio(m.notes, qbpm) };
    const last = [...myNotes].reverse().find((n) => n.pitch)!;
    const finalCheck: AudioClip = { label: `Check the final pitch (${pitchName(last.pitch!)})`, events: [{ t: 0, midi: [midi(last.pitch!)], d: 1.6 }] };
    return { tonicChord, firstNote, countInClip, mine, other, both, melodyClip, finalCheck };
  }, [m, myNotes, otherNotes, perf.lower, qbpm, spt, countIn, countInTicks]);

  const measureClip = (i: number): AudioClip => {
    const notes = myNotes.filter((n) => n.measure === i);
    return { label: `Measure ${i + 1}`, events: melodyAudio(notes, qbpm) };
  };

  const spec: NotationSpec = useMemo(() => {
    const base = item.notation!;
    const labelsMine = singLower ? perf.lowerSolfege : perf.solfegeLabels;
    const staves = base.staves.map((s, i) => {
      const isMine = wf !== 'harmony-part' || (singLower ? i === 1 : i === 0);
      let st = s;
      if (showLabels && isMine && labelsMine) {
        const mel = { ...m, notes: isMine && singLower ? perf.lower! : m.notes };
        st = { ...melodyStaff(mel, s.clef, labelsMine), label: s.label };
      }
      return isMine ? withHighlights(st, trouble) : st;
    });
    return { ...base, staves };
  }, [item.notation, showLabels, trouble, m, perf, singLower, wf]);

  const firstRating = wf === 'audiation' ? (match ?? 0)
    : wf === 'unaccompanied' ? ((pitchR ?? 0) * 0.45 + (rhythmR ?? 0) * 0.3 + (tonal === 'held' ? 1 : tonal === 'slight' ? 0.6 : 0.2) * 0.25)
    : ((pitchR ?? 0) * 0.6 + (rhythmR ?? 0) * 0.4) * (keptGoing === false ? 0.9 : 1);
  const rateComplete = wf === 'audiation' ? match !== undefined : pitchR !== undefined && rhythmR !== undefined && (wf === 'unaccompanied' ? tonal !== undefined : keptGoing !== undefined);

  const finish = () => {
    const base = verified ?? firstRating;
    const score = wf === 'harmony-part' ? base * 0.5 + (against ?? 0) * 0.5 : base;
    const v: PerformanceValue = { score, firstRating, verifiedRating: verified, pitch: pitchR, rhythm: rhythmR, keptGoing, tonal, trouble: [...trouble].sort((a, b) => a - b), startHelp, correctiveReps: reps, againstPart: against, recording: recording || undefined, labelsShown: labelsUsed };
    onSubmit(v);
  };

  const next = () => {
    const i = order.indexOf(step);
    if (i < order.length - 1) setStep(order[i + 1]);
    else finish();
  };

  if (answered) return null;

  return (
    <div className="space-y-4">
      <ol className="flex flex-wrap gap-1 text-[11px]" aria-label="Workflow steps">
        {order.map((s, i) => (
          <li key={s} className={cx('rounded-full px-2 py-0.5', s === step ? 'bg-accent text-on-accent' : i < order.indexOf(step) ? 'bg-accent-soft text-accent' : 'bg-surface-2 text-muted')}>{i + 1}. {STEP_LABEL[s]}</li>
        ))}
      </ol>

      <Notation spec={spec} />
      <div className="flex flex-wrap items-center gap-2 text-sm">
        {(firstDone || wf === 'audiation' && step === 'verify') ? null : (
          <label className="inline-flex min-h-11 items-center gap-2">
            <input type="checkbox" className="size-5 accent-[var(--color-accent)]" checked={showLabels} onChange={(e) => { setShowLabels(e.target.checked); if (e.target.checked) { setLabelsUsed(true); onAssist?.(); } }} />
            Show solfège under notes {showLabels && <span className="text-xs text-warn">(counts as assisted)</span>}
          </label>
        )}
        {firstDone && <label className="inline-flex min-h-11 items-center gap-2"><input type="checkbox" className="size-5" checked={showLabels} onChange={(e) => setShowLabels(e.target.checked)} />Show solfège</label>}
      </div>

      {step === 'inspect' && (
        <div className="space-y-2">
          <Notice>
            <strong>Inspect before you sing</strong> ({elapsed}s). Find: the key and <em>do</em>; the meter and beat unit; the highest and lowest notes; any leaps (name them); repeated patterns; rhythms that need care; where phrases breathe.
          </Notice>
          <Button className="w-full" onClick={next}>I've inspected it</Button>
        </div>
      )}

      {step === 'pitch' && (
        <div className="space-y-3">
          <p className="text-sm text-muted">{wf === 'unaccompanied' ? 'Get the tonic only. After this you sing without any further help.' : 'Get your bearings. A tonic reference or the first note is standard practice and does not count as assistance.'}</p>
          <div className="flex flex-wrap gap-2">
            <AudioButton clip={clips.tonicChord} onPlay={() => setStartHelp('tonic')} />
            {wf !== 'unaccompanied' && <AudioButton clip={clips.firstNote} onPlay={() => setStartHelp('first-note')} />}
            <Button variant="secondary" onClick={() => setStartHelp('own')}>I'll find it myself</Button>
          </div>
          <p className="text-xs text-muted">No sound from this phone, or prefer a keyboard? Play {wf === 'unaccompanied' ? 'do' : 'do or the first note'} on VoiceNerd's virtual piano instead, sing it back, then close the piano.</p>
          <Button className="w-full" onClick={next}>Continue</Button>
        </div>
      )}

      {step === 'prep' && (
        <div className="space-y-2">
          <Notice>{wf === 'audiation'
            ? 'Silently audiate the whole melody with its rhythm — hear every pitch in your head without humming. Go through it twice.'
            : 'Silent prep: audiate the first phrase in your head, then tap or think the rhythm once. Do not hum it through.'}</Notice>
          <Button className="w-full" onClick={next}>{wf === 'audiation' ? 'Done audiating' : 'Ready to sing'}</Button>
        </div>
      )}

      {step === 'perform' && (
        <div className="space-y-3">
          <Notice>
            {wf === 'harmony-part' ? 'Sing your part alone first — this is your first attempt.' : 'Sing it now, straight through, and keep going through mistakes.'} If you want evidence to review, start a voice memo on your phone first; the app does not record audio.
          </Notice>
          <div className="flex flex-wrap gap-2"><AudioButton clip={clips.countInClip} /></div>
          <Button className="w-full" size="lg" onClick={next}>I've sung it</Button>
        </div>
      )}

      {step === 'rate' && (
        <div className="space-y-4">
          <p className="text-sm text-muted">Rate your <strong>first attempt</strong> honestly, before hearing anything. You can correct it after verifying.</p>
          {wf === 'audiation' ? (
            <>
              <Notice>Now verify: play the melody (headphones in public) and compare it with what you imagined.</Notice>
              <AudioButton clip={clips.melodyClip} />
              <Choices label="How closely did it match what you audiated?" value={match} onChange={setMatch} options={[{ v: 1, label: 'Exactly' }, { v: 0.8, label: 'Nearly (1–2 notes off)' }, { v: 0.5, label: 'Partly' }, { v: 0.2, label: 'Not really' }]} />
            </>
          ) : (
            <>
              <Choices label="Pitches" value={pitchR} onChange={setPitch} options={ACCURACY} />
              <Choices label="Rhythm" value={rhythmR} onChange={setRhythm} options={ACCURACY} />
              {wf === 'unaccompanied' ? (
                <>
                  <p className="text-sm">Hold your last note, then check it:</p>
                  <AudioButton clip={clips.finalCheck} />
                  <Choices label="Did you hold the key?" value={tonal} onChange={setTonal} options={[{ v: 'held', label: 'Held the key' }, { v: 'slight', label: 'Drifted slightly' }, { v: 'lost', label: 'Drifted a lot / lost it' }]} />
                </>
              ) : (
                <Choices label="Recovery" value={keptGoing === undefined ? undefined : keptGoing ? 'y' : 'n'} onChange={(v) => setKeptGoing(v === 'y')} options={[{ v: 'y', label: 'Kept going through mistakes' }, { v: 'n', label: 'Stopped or restarted' }]} />
              )}
              <TroublePicker count={measureCount} trouble={trouble} setTrouble={setTrouble} />
              <Field label="Recording reference (optional)" hint="e.g. the voice memo name. Recordings stay on your device; nothing is uploaded.">
                <Input value={recording} onChange={(e) => setRecording(e.target.value)} placeholder="Voice memo 14 Jan, take 1" />
              </Field>
            </>
          )}
          <Button className="w-full" disabled={!rateComplete} onClick={next}>Save first attempt</Button>
        </div>
      )}

      {step === 'against' && clips.other && (
        <div className="space-y-3">
          <Notice>Now hold your part while the app plays the other one (one-measure count-in).</Notice>
          <AudioButton clip={clips.other} size="lg" />
          <Choices label="How well did you hold your part?" value={against} onChange={setAgainst} options={[{ v: 1, label: 'Solid throughout' }, { v: 0.75, label: 'Mostly held' }, { v: 0.4, label: 'Got pulled to the other part' }, { v: 0.1, label: 'Lost it' }]} />
          <Button className="w-full" disabled={against === undefined} onClick={next}>Continue</Button>
        </div>
      )}

      {step === 'verify' && (
        <div className="space-y-3">
          {wf === 'audiation' ? (
            <Notice tone="good">Audiation recorded. Listen again if you want; compare with the notation.</Notice>
          ) : (
            <Notice>Now listen to the written melody{wf === 'harmony-part' ? ' (your part, then both parts)' : ''} and compare with what you sang. Mark any measures you got wrong.</Notice>
          )}
          <div className="flex flex-wrap gap-2">
            {wf === 'audiation' ? <AudioButton clip={clips.melodyClip} /> : <AudioButton clip={clips.mine} />}
            {clips.both && <AudioButton clip={clips.both} />}
          </div>
          {wf !== 'audiation' && (
            <>
              <TroublePicker count={measureCount} trouble={trouble} setTrouble={setTrouble} />
              <Choices label="Having listened, how accurate was your first attempt really? (optional)" value={verified} onChange={setVerified} options={ACCURACY} />
            </>
          )}
          <Button className="w-full" onClick={next}>{order.indexOf(step) === order.length - 1 ? 'Finish' : trouble.size ? 'Practise the trouble spots' : 'Continue'}</Button>
        </div>
      )}

      {step === 'correct' && (
        <div className="space-y-3">
          {trouble.size === 0 ? (
            <Notice tone="good">No trouble spots marked. If you want, sing the whole melody once more with the solfège shown — that is rehearsal, not sight-reading.</Notice>
          ) : (
            <>
              <Notice>Corrective practice (rehearsal — not counted as sight-reading): for each marked measure, listen once, sing it on solfège, then sing it in context from the measure before.</Notice>
              <div className="flex flex-wrap gap-2">
                {[...trouble].sort((a, b) => a - b).map((i) => <AudioButton key={i} clip={measureClip(i)} />)}
              </div>
            </>
          )}
          <div className="flex items-center gap-3">
            <Button variant="secondary" onClick={() => setReps((r) => r + 1)}>+1 corrective repetition</Button>
            <span className="text-sm text-muted">{reps} done</span>
          </div>
          <Button className="w-full" onClick={finish}>Finish this exercise</Button>
        </div>
      )}
    </div>
  );
}

function TroublePicker({ count, trouble, setTrouble }: { count: number; trouble: Set<number>; setTrouble: (s: Set<number>) => void }) {
  return (
    <div>
      <div className="mb-1.5 text-sm font-medium">Measures with mistakes</div>
      <div className="flex flex-wrap gap-1.5">
        {Array.from({ length: count }, (_, i) => (
          <button key={i} type="button" aria-pressed={trouble.has(i)} onClick={() => { const n = new Set(trouble); if (n.has(i)) n.delete(i); else n.add(i); setTrouble(n); }}
            className={cx('min-h-11 min-w-11 rounded-xl border text-sm font-medium', trouble.has(i) ? 'border-bad bg-bad-soft text-bad' : 'border-line bg-surface')}>{i + 1}</button>
        ))}
      </div>
    </div>
  );
}

