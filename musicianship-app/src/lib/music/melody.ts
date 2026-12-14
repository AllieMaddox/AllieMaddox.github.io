import type { Rng } from '../rng';
import { type Pitch, midi } from './pitch';
import { type Key } from './keys';
import { buildScale } from './scales';
import { type Meter, type RhythmMeasure, generateRhythm, type RhythmTag } from './rhythm';

export interface MelodyNote {
  pitch: Pitch | null; // null for rests
  /** scale-degree index relative to tonic: 0 = do, 7 = upper do, -1 = ti below */
  degree: number | null;
  /** chromatic alteration relative to the diatonic note (+1 raised, -1 lowered) */
  chroma: number;
  ticks: number;
  tieNext?: boolean;
  tuplet?: number;
  measure: number;
}

export interface Melody {
  key: Key;
  meter: Meter;
  tonic: Pitch; // tonic in the chosen octave
  measures: RhythmMeasure[];
  notes: MelodyNote[];
}

export interface MelodyOptions {
  key: Key;
  meter: Meter;
  measures: number;
  level: number; // 1..5 melodic difficulty
  rhythmLevel?: number;
  rhythmRequire?: RhythmTag;
  range: [number, number]; // midi low/high
  chromatic?: boolean;
}

/** Degree span and allowed leap size (in scale steps) per level. */
const LEVEL_RULES: Record<number, { span: [number, number]; maxLeap: number; leapWeight: number; triadOnly: boolean }> = {
  1: { span: [0, 5], maxLeap: 1, leapWeight: 0, triadOnly: false },
  2: { span: [-1, 7], maxLeap: 4, leapWeight: 0.25, triadOnly: true },
  3: { span: [-3, 7], maxLeap: 4, leapWeight: 0.35, triadOnly: false },
  4: { span: [-4, 9], maxLeap: 7, leapWeight: 0.45, triadOnly: false },
  5: { span: [-5, 10], maxLeap: 7, leapWeight: 0.5, triadOnly: false },
};

export function degreePitch(tonic: Pitch, key: Key, degree: number, chroma = 0, raiseLeading = false): Pitch {
  const scale = buildScale(tonic, key.mode === 'major' ? 'major' : 'natural-minor');
  const idx = ((degree % 7) + 7) % 7;
  const oct = Math.floor(degree / 7);
  const p = scale[idx];
  let acc = p.acc + chroma;
  if (raiseLeading && key.mode === 'minor' && idx === 6) acc += 1;
  return { letter: p.letter, acc, octave: p.octave + oct };
}

/** Choose a tonic octave that fits the degree span into the vocal range; shrink span if needed. */
export function fitTonic(key: Key, range: [number, number], span: [number, number]): { tonic: Pitch; span: [number, number] } {
  let [lo, hi] = span;
  for (let attempt = 0; attempt < 24; attempt++) {
    const candidates: Pitch[] = [];
    for (let oct = 2; oct <= 5; oct++) {
      const t: Pitch = { ...key.tonic, octave: oct };
      const low = midi(degreePitch(t, key, lo, 0, true)) - 1;
      const high = midi(degreePitch(t, key, hi, 0, true)) + 1;
      if (low >= range[0] && high <= range[1]) candidates.push(t);
    }
    if (candidates.length) {
      // prefer the octave whose tonic sits closest to the middle of the range
      const mid = (range[0] + range[1]) / 2;
      candidates.sort((a, b) => Math.abs(midi(a) + 4 - mid) - Math.abs(midi(b) + 4 - mid));
      return { tonic: candidates[0], span: [lo, hi] };
    }
    if (hi - lo <= 4) break;
    if (attempt % 2 === 0 && hi > 4) hi -= 1;
    else if (lo < 0) lo += 1;
    else hi -= 1;
  }
  // Fallback: tonic nearest the bottom of the range.
  let oct = 3;
  while (midi({ ...key.tonic, octave: oct }) < range[0]) oct++;
  return { tonic: { ...key.tonic, octave: oct }, span: [0, Math.max(4, Math.min(hi, 7))] };
}

const TRIAD = new Set([0, 2, 4]);
const isTriad = (d: number) => TRIAD.has(((d % 7) + 7) % 7);

export function generateMelody(opts: MelodyOptions, rng: Rng): Melody {
  const level = Math.max(1, Math.min(5, opts.level));
  const rules = LEVEL_RULES[level];
  const { tonic, span } = fitTonic(opts.key, opts.range, rules.span);
  const rhythmLevel = opts.rhythmLevel ?? Math.min(level, 3);
  const measures = generateRhythm({ meter: opts.meter, measures: opts.measures, level: rhythmLevel, require: opts.rhythmRequire, allowRests: level >= 3, longFinal: true }, rng);

  // Slots that need pitches (attacks only; tied continuations repeat the previous pitch).
  type Slot = { ticks: number; rest: boolean; tiedIn: boolean; tieNext?: boolean; tuplet?: number; measure: number };
  const slots: Slot[] = [];
  let tiedIn = false;
  measures.forEach((m, mi) => {
    for (const e of m.events) {
      slots.push({ ticks: e.ticks, rest: !!e.rest, tiedIn, tieNext: e.tieNext, tuplet: e.tuplet, measure: mi });
      tiedIn = !e.rest && !!e.tieNext;
    }
  });
  const attackIdx = slots.map((s, i) => (!s.rest && !s.tiedIn ? i : -1)).filter((i) => i >= 0);
  const count = attackIdx.length;

  const degrees: number[] = [];
  const [lo, hi] = span;
  let cur = level <= 2 ? 0 : rng.pick([0, 2, 4].filter((d) => d >= lo && d <= hi));
  let lastLeap = 0; // signed size of the previous leap (0 if step)
  for (let i = 0; i < count; i++) {
    if (i === 0) { degrees.push(cur); continue; }
    const remaining = count - i;
    if (remaining === 1) {
      // final note: tonic nearest the current note
      const target = Math.abs(cur - 0) <= Math.abs(cur - 7) || hi < 7 ? 0 : 7;
      degrees.push(target);
      break;
    }
    if (remaining === 2) {
      // penultimate: step into the final tonic (re or ti)
      const target = Math.abs(cur - 0) <= Math.abs(cur - 7) || hi < 7 ? 0 : 7;
      const opts2 = [target + 1, target - 1].filter((d) => d >= lo && d <= hi);
      const choice = opts2.length ? opts2.sort((a, b) => Math.abs(a - cur) - Math.abs(b - cur))[0] : target;
      degrees.push(choice);
      cur = choice;
      continue;
    }
    // Steer toward the cadence: after this move we must still reach a step next to the final tonic.
    const finalTarget = hi >= 7 && Math.abs(cur - 7) < Math.abs(cur - 0) ? 7 : 0;
    const reachable = (nd: number) => Math.min(Math.abs(nd - (finalTarget + 1)), Math.abs(nd - (finalTarget - 1))) <= rules.maxLeap * Math.max(0, remaining - 2) || remaining - 2 > 5;
    const moves: { value: number; weight: number }[] = [];
    for (let d = -rules.maxLeap; d <= rules.maxLeap; d++) {
      const nd = cur + d;
      if (nd < lo || nd > hi) continue;
      if (!reachable(nd)) continue;
      const size = Math.abs(d);
      if (size === 0) { moves.push({ value: 0, weight: level >= 2 ? 0.4 : 0.6 }); continue; }
      if (size === 1) {
        // After a leap, prefer stepping back the other way.
        const recover = lastLeap !== 0 && Math.sign(d) !== Math.sign(lastLeap);
        moves.push({ value: d, weight: recover ? 6 : lastLeap !== 0 ? 0.3 : 3 });
        continue;
      }
      if (lastLeap !== 0 && Math.abs(lastLeap) >= 3) continue; // must recover after a large leap
      if (rules.triadOnly && !(isTriad(cur) && isTriad(nd))) continue;
      if (size === 5 || size === 6 || (size === 7 && level < 4)) {
        if (level < 4) continue; // 6ths/7ths/octaves only at level 4+
        if (size === 6) continue; // no 7th leaps in sight-singing melodies
      }
      // Avoid the tritone leap fa–ti below level 5.
      const a = ((cur % 7) + 7) % 7, b = ((nd % 7) + 7) % 7;
      if (level < 5 && ((a === 3 && b === 6) || (a === 6 && b === 3))) continue;
      // In minor avoid le–ti (augmented second) — we raise ti only before do.
      if (opts.key.mode === 'minor' && ((a === 5 && b === 6) || (a === 6 && b === 5))) continue;
      moves.push({ value: d, weight: (rules.leapWeight * 6) / size });
    }
    const d = moves.length ? rng.weighted(moves) : (cur > (lo + hi) / 2 ? -1 : 1);
    cur += d;
    lastLeap = Math.abs(d) >= 2 ? d : 0;
    degrees.push(cur);
  }

  // Chromatic alterations (major keys): raised fa approaching sol, lowered ti descending to la.
  const chroma = degrees.map(() => 0);
  if ((opts.chromatic || level >= 5) && opts.key.mode === 'major') {
    let added = 0;
    for (let i = 1; i < degrees.length - 2 && added < 2; i++) {
      const a = ((degrees[i] % 7) + 7) % 7;
      const next = degrees[i + 1];
      if (a === 3 && next === degrees[i] + 1 && rng.chance(0.7)) { chroma[i] = 1; added++; }
      else if (a === 6 && next === degrees[i] - 1 && rng.chance(0.7)) { chroma[i] = -1; added++; }
    }
  }

  const notes: MelodyNote[] = [];
  let k = 0;
  let prevPitch: Pitch | null = null;
  let prevDeg: number | null = null;
  let prevChroma = 0;
  slots.forEach((s, si) => {
    if (s.rest) {
      notes.push({ pitch: null, degree: null, chroma: 0, ticks: s.ticks, measure: s.measure });
      return;
    }
    if (s.tiedIn) {
      notes.push({ pitch: prevPitch, degree: prevDeg, chroma: prevChroma, ticks: s.ticks, tieNext: s.tieNext, tuplet: s.tuplet, measure: s.measure });
      return;
    }
    const deg = degrees[k];
    const nextDeg = degrees[k + 1];
    // Minor: raise the leading tone when it resolves up to do.
    const raise = opts.key.mode === 'minor' && (((deg % 7) + 7) % 7) === 6 && nextDeg === deg + 1;
    const p = degreePitch(tonic, opts.key, deg, chroma[k], raise);
    const c = raise ? 1 : chroma[k];
    notes.push({ pitch: p, degree: deg, chroma: c, ticks: s.ticks, tieNext: s.tieNext, tuplet: s.tuplet, measure: s.measure });
    prevPitch = p; prevDeg = deg; prevChroma = c;
    k++;
    void si;
  });

  return { key: opts.key, meter: opts.meter, tonic, measures, notes };
}

export function solfege(degree: number, chroma: number, mode: 'major' | 'minor', minorSystem: 'do' | 'la' = 'do'): string {
  const idx = ((degree % 7) + 7) % 7;
  if (mode === 'major') {
    const base = ['do', 're', 'mi', 'fa', 'sol', 'la', 'ti'][idx];
    if (chroma === 1) return { do: 'di', re: 'ri', fa: 'fi', sol: 'si', la: 'li', mi: 'mi', ti: 'ti' }[base]!;
    if (chroma === -1) return { re: 'ra', mi: 'me', sol: 'se', la: 'le', ti: 'te', do: 'do', fa: 'fa' }[base]!;
    return base;
  }
  if (minorSystem === 'la') {
    const base = ['la', 'ti', 'do', 're', 'mi', 'fa', 'sol'][idx];
    if (chroma === 1 && idx === 6) return 'si';
    if (chroma === 1 && idx === 5) return 'fi';
    return base;
  }
  const base = ['do', 're', 'me', 'fa', 'sol', 'le', 'te'][idx];
  if (chroma === 1 && idx === 6) return 'ti';
  if (chroma === 1 && idx === 5) return 'la';
  return base;
}

/** Scale-degree number label ("1", "♯4", "7"). */
export function degreeLabel(degree: number, chroma: number): string {
  const idx = ((degree % 7) + 7) % 7;
  return (chroma === 1 ? '♯' : chroma === -1 ? '♭' : '') + String(idx + 1);
}

/** Two-part harmony: the given melody on top and a consonant lower part (3rds/6ths, smooth motion). */
export function generateHarmonyPart(m: Melody, lowerRange: [number, number], rng: Rng): MelodyNote[] {
  const out: MelodyNote[] = [];
  let prevLowerDeg: number | null = null;
  let prevInterval: number | null = null; // diatonic interval in steps between voices
  const attacks = m.notes.map((nn, i) => ({ nn, i })).filter(({ nn }) => nn.degree !== null);
  const lastAttack = attacks.length ? attacks[attacks.length - 1].i : -1;
  let prev: MelodyNote | null = null;
  m.notes.forEach((nn, i) => {
    if (nn.degree === null || nn.pitch === null) {
      out.push({ ...nn });
      return;
    }
    if (prev && prev.tieNext && prev.degree !== null) {
      out.push({ ...prev, ticks: nn.ticks, tieNext: nn.tieNext, tuplet: nn.tuplet, measure: nn.measure });
      prev = out[out.length - 1];
      return;
    }
    const u = nn.degree;
    const isFirst = prevLowerDeg === null;
    const isLast = i === lastAttack;
    // Candidate intervals below the melody, in scale steps: 3rd (2), 6th (5), octave (7), 5th (4).
    let cands = [2, 5];
    if (isFirst || isLast) {
      const ui = ((u % 7) + 7) % 7;
      cands = ui === 0 ? [7, 2] : ui === 2 ? [2] : ui === 4 ? [4, 2] : [2, 5];
    }
    const scored = cands.map((c) => {
      const ld = u - c;
      const lp = degreePitch(m.tonic, m.key, ld);
      let score = prevLowerDeg === null ? 0 : Math.abs(ld - prevLowerDeg);
      // avoid parallel perfect 5ths / octaves
      if (prevInterval !== null && (c === 4 || c === 7) && prevInterval === c) score += 100;
      const lm = midi(lp);
      if (lm < lowerRange[0] || lm > lowerRange[1]) score += 20;
      return { c, ld, score: score + rng.next() * 0.5 };
    });
    scored.sort((a, b) => a.score - b.score);
    const pick = scored[0];
    // The lower voice uses the natural (unaltered) scale; this avoids cross-relations in two-part writing.
    const lp = degreePitch(m.tonic, m.key, pick.ld);
    const note: MelodyNote = { pitch: lp, degree: pick.ld, chroma: 0, ticks: nn.ticks, tieNext: nn.tieNext, tuplet: nn.tuplet, measure: nn.measure };
    out.push(note);
    prev = note;
    prevLowerDeg = pick.ld;
    prevInterval = pick.c;
  });
  return out;
}
