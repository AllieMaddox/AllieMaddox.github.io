import type { Rng } from '../lib/rng';
import { METERS, generateRhythm, onsets, beatTicks, beatsPerMeasure, totalTicks, countLabels, isCompound, type RhythmMeasure, type RhythmTag, TPQ, meterId } from '../lib/music/rhythm';
import type { AudioClip, Choice, ExerciseItem, ExerciseParams, NMeasure, NotationSpec } from './types';
import { clamp, itemId, shuffleChoices } from './common';

const B4 = { letter: 'B' as const, acc: 0, octave: 4 };

export function rhythmSpec(measures: RhythmMeasure[], withCounts: boolean): NotationSpec {
  const ms: NMeasure[] = measures.map((m, i) => ({
    meter: i > 0 && meterId(m.meter) !== meterId(measures[i - 1].meter) ? m.meter : undefined,
    notes: m.events.map((e) => ({ keys: e.rest ? [] : [B4], rest: e.rest, ticks: e.ticks, tieNext: e.tieNext, tuplet: e.tuplet })),
  }));
  ms[ms.length - 1].endBar = 'end';
  return { fifths: 0, meter: measures[0].meter, staves: [{ clef: 'percussion', measures: ms }], counts: withCounts ? countLabels(measures) : undefined };
}

function metersFor(level: number, params: ExerciseParams): string[] {
  if (params.meter) return [params.meter];
  if (params.require === 'compound') return level >= 4 ? ['6/8', '9/8', '12/8'] : ['6/8'];
  if (level <= 2) return ['2/4', '3/4', '4/4'];
  if (level === 3) return ['2/4', '3/4', '4/4', '6/8'];
  return ['2/4', '3/4', '4/4', '6/8', '9/8', '12/8'];
}

/** Quarter-note bpm for a felt-beat bpm in a meter. */
export function quarterBpm(beatBpm: number, compound: boolean): number {
  return compound ? beatBpm * 1.5 : beatBpm;
}

export function rhythmAudio(measures: RhythmMeasure[], beatBpm: number, countIn: boolean, clicksThrough: boolean, label: string): AudioClip {
  const meter = measures[0].meter;
  const compound = isCompound(meter);
  const spt = 60 / quarterBpm(beatBpm, compound) / TPQ;
  const bt = beatTicks(meter);
  const bpm = beatsPerMeasure(meter);
  const lead = countIn ? bpm * bt : 0;
  const clicks: { t: number; accent: boolean }[] = [];
  if (countIn) for (let b = 0; b < bpm; b++) clicks.push({ t: b * bt * spt, accent: b === 0 });
  if (clicksThrough) {
    let t0 = lead;
    for (const m of measures) {
      const n = beatsPerMeasure(m.meter);
      const b2 = beatTicks(m.meter);
      for (let b = 0; b < n; b++) clicks.push({ t: (t0 + b * b2) * spt, accent: b === 0 });
      t0 += n * b2;
    }
  }
  const events = onsets(measures).map((o) => ({ t: (lead + o) * spt, midi: [76], d: 0.12 }));
  return { label, events, clicks };
}

export function genRhythmTap(level: number, params: ExerciseParams, rng: Rng): ExerciseItem {
  const meterKey = rng.pick(metersFor(level, params));
  const meter = METERS[meterKey];
  const compound = isCompound(meter);
  const measureCount = params.measures ?? (level <= 2 ? 2 : level <= 4 ? 3 : 4);
  const changing = params.variant === 'changing-meter';
  const measures = generateRhythm({
    meter, measures: measureCount, level: clamp(level, 1, 5), require: params.require as RhythmTag | undefined,
    crossBarTies: level >= 5, meterPool: changing ? [METERS['2/4'], METERS['3/4'], METERS['4/4']] : undefined,
  }, rng);
  const beatBpm = params.bpm ?? (compound ? [0, 50, 52, 56, 60, 63][clamp(level, 1, 5)] : [0, 60, 66, 72, 80, 88][clamp(level, 1, 5)]);
  const metronome = params.metronome ?? (level >= 4 || params.variant === 'tempo' ? 'count-in' : 'on');
  const total = totalTicks(measures);
  return {
    id: itemId('rt', rng), type: 'rhythm-tap', level,
    prompt: metronome === 'on' ? 'Tap the rhythm with the metronome.' : 'Tap the rhythm. The click stops after the count-in — keep the tempo yourself.',
    detail: `${changing ? 'Changing meters' : meterKey} · ${beatBpm} beats per minute${compound ? ' (dotted-quarter beat)' : ''}`,
    notation: rhythmSpec(measures, level <= 2),
    audio: [rhythmAudio(measures, beatBpm, true, true, 'Hear it (reference)')],
    input: { kind: 'tap', measures, bpm: beatBpm, beatUnitTicks: beatTicks(meter), onsets: onsets(measures), countInBeats: beatsPerMeasure(meter), metronome, totalTicks: total },
    explanation: compound
      ? 'In compound meter, feel the dotted-quarter beat and divide it into three: “1-la-li 2-la-li”.'
      : 'Count the subdivision out loud or in your head (“1 & 2 &”, or “1 e & a”). Tap only where a note begins; ties and rests are held or silent.',
    timed: false, needsAudio: true, needsSinging: false,
  };
}

export function genRhythmDictation(level: number, params: ExerciseParams, rng: Rng): ExerciseItem {
  const meterKey = rng.pick(metersFor(level, params));
  const meter = METERS[meterKey];
  const nMeasures = level <= 2 ? 1 : 2;
  const opts = { meter, measures: nMeasures, level: clamp(level, 1, 5), require: params.require as RhythmTag | undefined };
  const target = generateRhythm(opts, rng);
  const sig = (ms: RhythmMeasure[]) => ms.map((m) => m.events.map((e) => `${e.rest ? 'r' : ''}${e.ticks}${e.tieNext ? 't' : ''}`).join(',')).join('|');
  const seen = new Set([sig(target)]);
  const distractors: RhythmMeasure[][] = [];
  for (let i = 0; i < 60 && distractors.length < 3; i++) {
    const d = generateRhythm({ ...opts, require: undefined }, rng);
    // Similar: share the first measure when there are two
    if (nMeasures === 2 && rng.chance(0.5)) d[0] = target[0];
    const s = sig(d);
    if (!seen.has(s) && onsets(d).join() !== onsets(target).join()) { seen.add(s); distractors.push(d); }
  }
  const bpm = compoundBpm(meter, level);
  const correct: Choice = { id: 'c', label: 'Option', notation: rhythmSpec(target, false) };
  const choices = shuffleChoices(rng, correct, distractors.map((d, i) => ({ id: `d${i}`, label: 'Option', notation: rhythmSpec(d, false) })));
  choices.forEach((c, i) => (c.label = `Option ${String.fromCharCode(65 + i)}`));
  return {
    id: itemId('rd', rng), type: 'rhythm-dictation', level,
    prompt: 'Which rhythm do you hear?',
    detail: `${meterKey} · one measure of count-in`,
    audio: [rhythmAudio(target, bpm, true, level <= 3, 'Play rhythm')],
    autoplay: true,
    input: { kind: 'choice', choices, answer: 'c', columns: 1 },
    explanation: 'Listen for where the long notes fall and whether notes land on or between beats. Tap or whisper along on the second hearing, then compare with each option beat by beat.',
    timed: false, needsAudio: true, needsSinging: false,
  };
}

function compoundBpm(meter: { num: number; den: number }, level: number): number {
  return isCompound(meter) ? [0, 50, 52, 56, 58, 60][clamp(level, 1, 5)] : [0, 66, 72, 76, 80, 84][clamp(level, 1, 5)];
}

// ---------- Tap scoring ----------

export interface TapScore {
  score: number;
  matched: number;
  expected: number;
  extra: number;
  meanAbsMs: number;
  /** signed mean offset (ms): positive = late */
  meanOffsetMs: number;
  /** drift: offset trend between first and last third (ms) */
  driftMs: number;
  perOnset: (number | null)[];
}

/**
 * Score taps against expected onsets. tapsSec are relative to the downbeat of the first measure.
 * Each expected onset is matched to the nearest unused tap within the tolerance window.
 */
export function scoreTaps(onsetTicks: number[], tapsSec: number[], secPerTick: number, toleranceSec?: number): TapScore {
  const expected = onsetTicks.map((t) => t * secPerTick);
  let minGap = Infinity;
  for (let i = 1; i < expected.length; i++) minGap = Math.min(minGap, expected[i] - expected[i - 1]);
  const tol = toleranceSec ?? Math.min(0.12, isFinite(minGap) ? minGap * 0.45 : 0.12);
  const used = new Set<number>();
  const perOnset: (number | null)[] = expected.map((e) => {
    let best = -1, bestD = Infinity;
    tapsSec.forEach((t, i) => {
      if (used.has(i)) return;
      const d = Math.abs(t - e);
      if (d < bestD) { bestD = d; best = i; }
    });
    if (best >= 0 && bestD <= tol) { used.add(best); return tapsSec[best] - e; }
    return null;
  });
  const matchedOffs = perOnset.filter((x): x is number => x !== null);
  const matched = matchedOffs.length;
  const extra = tapsSec.length - used.size;
  const meanAbs = matched ? matchedOffs.reduce((s, x) => s + Math.abs(x), 0) / matched : 0;
  const meanOff = matched ? matchedOffs.reduce((s, x) => s + x, 0) / matched : 0;
  const third = Math.max(1, Math.floor(perOnset.length / 3));
  const avg = (xs: (number | null)[]) => { const v = xs.filter((x): x is number => x !== null); return v.length ? v.reduce((s, x) => s + x, 0) / v.length : 0; };
  const drift = avg(perOnset.slice(-third)) - avg(perOnset.slice(0, third));
  const score = expected.length ? Math.max(0, matched - extra * 0.5) / expected.length : 0;
  return { score: Math.min(1, score), matched, expected: expected.length, extra, meanAbsMs: Math.round(meanAbs * 1000), meanOffsetMs: Math.round(meanOff * 1000), driftMs: Math.round(drift * 1000), perOnset };
}
