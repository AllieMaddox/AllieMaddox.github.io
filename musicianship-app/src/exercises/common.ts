import type { Rng } from '../lib/rng';
import type { Choice, ExerciseItem, NMeasure, NotationSpec, NStaff, ClefName } from './types';
import { type Pitch, midi } from '../lib/music/pitch';
import type { Melody, MelodyNote } from '../lib/music/melody';
import { degreeLabel, solfege } from '../lib/music/melody';
import { TPQ, type RhythmMeasure } from '../lib/music/rhythm';

export const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));

export function shuffleChoices(rng: Rng, correct: Choice, distractors: Choice[], count = 4): Choice[] {
  const seen = new Set([correct.id]);
  const uniq: Choice[] = [];
  for (const d of rng.shuffle(distractors)) {
    if (!seen.has(d.id)) { seen.add(d.id); uniq.push(d); }
    if (uniq.length >= count - 1) break;
  }
  return rng.shuffle([correct, ...uniq]);
}

export function freeSpec(clef: ClefName, notes: { keys: Pitch[]; ticks?: number }[], fifths = 0): NotationSpec {
  return {
    fifths,
    free: true,
    staves: [{ clef, measures: [{ notes: notes.map((n) => ({ keys: n.keys, ticks: n.ticks ?? 48 })) }] }],
  };
}

/** Choose a clef that suits a set of pitches. */
export function clefFor(pitches: Pitch[]): 'treble' | 'bass' {
  const avg = pitches.reduce((s, p) => s + midi(p), 0) / Math.max(1, pitches.length);
  return avg >= 59 ? 'treble' : 'bass';
}

export function melodyToMeasures(m: { measures: RhythmMeasure[]; notes: MelodyNote[] }, labels?: string[]): NMeasure[] {
  const out: NMeasure[] = m.measures.map((ms, i) => ({ notes: [], meter: i > 0 && ms.meter.num !== m.measures[i - 1].meter.num ? ms.meter : undefined }));
  m.notes.forEach((n, i) => {
    out[n.measure].notes.push({
      keys: n.pitch ? [n.pitch] : [],
      rest: !n.pitch,
      ticks: n.ticks,
      tieNext: n.tieNext,
      tuplet: n.tuplet,
      lyric: labels?.[i],
    });
  });
  out[out.length - 1].endBar = 'end';
  return out;
}

export function melodyStaff(m: Melody, clef: ClefName, labels?: string[]): NStaff {
  return { clef, measures: melodyToMeasures(m, labels) };
}

/** Solfège syllables for each note (empty string for rests and tied continuations). */
export function solfegeLabels(m: Melody, minorSystem: 'do' | 'la' = 'do', notes: MelodyNote[] = m.notes): string[] {
  let tiedIn = false;
  return notes.map((n) => {
    const lab = n.degree === null || tiedIn ? '' : solfege(n.degree, n.chroma, m.key.mode, minorSystem);
    tiedIn = !!n.pitch && !!n.tieNext;
    return lab;
  });
}

export function degreeLabels(notes: MelodyNote[]): string[] {
  return notes.map((n) => (n.degree === null ? '' : degreeLabel(n.degree, n.chroma)));
}

/** Seconds per tick at a quarter-note tempo. */
export function secPerTick(bpmQuarter: number): number {
  return 60 / bpmQuarter / TPQ;
}

export function melodyAudio(notes: MelodyNote[], bpmQuarter: number, startAt = 0): { t: number; midi: number[]; d: number }[] {
  const spt = secPerTick(bpmQuarter);
  const out: { t: number; midi: number[]; d: number }[] = [];
  let t = 0;
  let tiedIn = false;
  for (const n of notes) {
    if (n.pitch) {
      if (tiedIn && out.length) out[out.length - 1].d += n.ticks * spt;
      else out.push({ t: startAt + t * spt, midi: [midi(n.pitch)], d: n.ticks * spt * 0.95 });
    }
    tiedIn = !!n.pitch && !!n.tieNext;
    t += n.ticks;
  }
  return out;
}

let counter = 0;
export function itemId(prefix: string, rng: Rng): string {
  counter = (counter + 1) % 1e6;
  return `${prefix}-${Math.floor(rng.next() * 1e9).toString(36)}-${counter}`;
}

export type Gen = (level: number, params: import('./types').ExerciseParams, rng: Rng) => ExerciseItem;

export function ordinalWord(n: number): string {
  return ['first', 'second', 'third', 'fourth', 'fifth', 'sixth', 'seventh', 'eighth'][n - 1] ?? `${n}th`;
}
