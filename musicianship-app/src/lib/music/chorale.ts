/**
 * Four-part (SATB) hymn-style chorale generator.
 *
 * A short functional progression is chosen, then voiced with a dynamic-programming search that
 * enforces common-practice part-writing rules as hard constraints:
 *  - voices in range, no crossing, spacing ≤ an octave between adjacent upper voices
 *  - complete chords (a root-position fifth may be omitted), leading tone never doubled,
 *    second-inversion chords double the bass, diminished triads double the third
 *  - no parallel or contrary fifths/octaves between any pair of voices
 *  - no augmented or diminished melodic leaps; leaps limited per voice
 *  - leading tone resolves to the tonic after V (an inner voice may fall to the fifth of I),
 *    chordal sevenths resolve down by step
 *  - the final chord is root-position I with the tonic in the soprano.
 * Soft costs keep inner voices smooth and the soprano mostly stepwise.
 */
import type { Rng } from '../rng';
import type { Key } from './keys';
import { buildChord, diatonicChord, type ChordQuality } from './chords';
import { midi, diatonicIndex, type Pitch, type PitchClassName } from './pitch';
import { TPQ } from './rhythm';

export interface ChordSpec { degree: number; seventh?: boolean; inversion: number }
export type SATB = [Pitch, Pitch, Pitch, Pitch]; // soprano, alto, tenor, bass

export interface ChoraleChord {
  spec: ChordSpec;
  numeral: string;
  ticks: number;
  /** measure index (0-based) */
  measure: number;
  voices: SATB;
}

export interface Chorale {
  key: Key;
  meter: '4/4' | '3/4';
  chords: ChoraleChord[];
}

export const VOICE_RANGES: [number, number][] = [[60, 79], [55, 74], [48, 67], [40, 60]];

const FIG_TRIAD = ['', '6', '6/4'];
const FIG_SEVENTH = ['7', '6/5', '4/3', '4/2'];

export function chordLabel(key: Key, s: ChordSpec): string {
  const c = diatonicChord(key, s.degree, !!s.seventh);
  const base = c.numeral.replace(/7$/, '');
  return base + (s.seventh ? FIG_SEVENTH[s.inversion] : FIG_TRIAD[s.inversion]);
}

/** Chord tones from the root up (pitch classes) with quality. */
function chordTones(key: Key, s: ChordSpec): { tones: PitchClassName[]; quality: ChordQuality } {
  const c = diatonicChord(key, s.degree, !!s.seventh);
  const t = buildChord({ ...c.root, octave: 4 }, c.quality).map(({ letter, acc }) => ({ letter, acc }));
  return { tones: t, quality: c.quality };
}

const pcOf = (p: PitchClassName) => ((midi({ ...p, octave: 4 }) % 12) + 12) % 12;

function placements(pc: PitchClassName, [lo, hi]: [number, number]): Pitch[] {
  const out: Pitch[] = [];
  for (let o = 1; o <= 6; o++) {
    const p = { ...pc, octave: o };
    const m = midi(p);
    if (m >= lo && m <= hi) out.push(p);
  }
  return out;
}

interface Voicing { v: SATB; m: number[]; roles: number[]; cost: number }

function leadingTonePc(key: Key): number {
  return (pcOf(key.tonic) + 11) % 12;
}

/** All acceptable voicings of one chord, with their static (doubling) cost. */
export function voicingsFor(key: Key, s: ChordSpec, opts: { final?: boolean } = {}): Voicing[] {
  const { tones, quality } = chordTones(key, s);
  const lt = leadingTonePc(key);
  const out: Voicing[] = [];
  const bassOpts = placements(tones[s.inversion], VOICE_RANGES[3]);
  const upper = (r: [number, number]) => tones.flatMap((t, role) => placements(t, r).map((p) => ({ p, role })));
  const S = upper(VOICE_RANGES[0]), A = upper(VOICE_RANGES[1]), T = upper(VOICE_RANGES[2]);
  for (const b of bassOpts) {
    const mb = midi(b);
    for (const t of T) {
      const mt = midi(t.p);
      if (mt <= mb || mt - mb > 19) continue;
      for (const a of A) {
        const ma = midi(a.p);
        if (ma <= mt || ma - mt > 12) continue;
        for (const so of S) {
          const ms = midi(so.p);
          if (ms <= ma || ms - ma > 12) continue;
          if (opts.final && pcOf(so.p) !== pcOf(key.tonic)) continue;
          const roles = [so.role, a.role, t.role, s.inversion];
          const v: SATB = [so.p, a.p, t.p, b];
          const cost = doublingCost(roles, s, quality, v, lt, !!opts.final);
          if (cost === null) continue;
          out.push({ v, m: [ms, ma, mt, mb], roles, cost });
        }
      }
    }
  }
  return out;
}

function doublingCost(roles: number[], s: ChordSpec, quality: ChordQuality, v: SATB, lt: number, final: boolean): number | null {
  const count = [0, 0, 0, 0];
  for (const r of roles) count[r]++;
  // Leading tone at most once.
  if (v.filter((p) => pcOf(p) === lt).length > 1) return null;
  if (!count[0] || !count[1]) return null; // root and third always present
  if (s.seventh) {
    if (!count[3]) return null; // seventh present
    if (!count[2]) return s.inversion === 0 && count[0] === 2 ? 1 : null; // incomplete V7: root position, root doubled
    return 0; // complete: one of each
  }
  if (!count[2]) {
    // Omitted fifth: root position only, root tripled (typical after V7) or doubled with doubled third avoided.
    if (s.inversion !== 0 || count[0] !== 3) return null;
    return final ? 1 : 3;
  }
  const doubled = count.findIndex((c) => c === 2);
  if (s.inversion === 2) return doubled === 2 ? 0 : null; // 6/4: double the bass (fifth)
  if (quality === 'diminished') return doubled === 1 ? 0 : null; // double the third
  if (s.inversion === 0) return doubled === 0 ? 0 : doubled === 2 ? 1.5 : (quality === 'minor' ? 2.5 : 4);
  return doubled === 1 ? 1.5 : 0; // first inversion: avoid doubling the bass
}

function melodicOk(a: Pitch, b: Pitch, maxLeap: number): boolean {
  const s = Math.abs(midi(b) - midi(a));
  if (s > maxLeap) return false;
  const d = Math.abs(diatonicIndex(b) - diatonicIndex(a));
  // Augmented 2nd, augmented 4th / diminished 5th, diminished 4th, augmented unison/other chromatic steps.
  if (d === 1 && s === 3) return false;
  if ((d === 3 || d === 4) && s === 6) return false;
  if (d === 3 && s === 4) return false;
  if (d === 0 && s !== 0) return false;
  return true;
}

const MAX_LEAP = [9, 7, 7, 12];

/** Transition cost between consecutive voicings, or null if it breaks a rule. */
function transitionCost(key: Key, ps: ChordSpec, p: Voicing, cs: ChordSpec, c: Voicing): number | null {
  for (let i = 0; i < 4; i++) if (!melodicOk(p.v[i], c.v[i], MAX_LEAP[i])) return null;
  // Parallel / contrary fifths and octaves.
  for (let i = 0; i < 4; i++) {
    for (let j = i + 1; j < 4; j++) {
      const pi = (p.m[i] - p.m[j]) % 12, ci = (c.m[i] - c.m[j]) % 12;
      if (pi === ci && (pi === 0 || pi === 7) && (p.m[i] !== c.m[i] || p.m[j] !== c.m[j])) return null;
    }
  }
  const lt = leadingTonePc(key);
  const tonic = pcOf(key.tonic);
  let cost = 0;
  // Dominant resolutions.
  if (ps.degree === 5 && (cs.degree === 1 || cs.degree === 6)) {
    for (let i = 0; i < 4; i++) {
      if (pcOf(p.v[i]) !== lt) continue;
      const up = c.m[i] - p.m[i] === 1 && pcOf(c.v[i]) === tonic;
      if (up) continue;
      const innerDrop = (i === 1 || i === 2) && cs.degree === 1 && cs.inversion === 0 && p.m[i] - c.m[i] === 4;
      if (!innerDrop) return null;
      cost += 3;
    }
  }
  if (ps.seventh) {
    for (let i = 0; i < 4; i++) {
      if (p.roles[i] !== 3) continue;
      const d = p.m[i] - c.m[i];
      if (d !== 1 && d !== 2) return null;
    }
  }
  // Soprano shape.
  const sd = Math.abs(c.m[0] - p.m[0]);
  cost += sd === 0 ? 3 : sd <= 2 ? 0 : sd <= 4 ? 1.2 : 2.5 + (sd - 5) * 0.5;
  // Keep the soprano in its singing middle (F4–D5) and the alto above A3.
  if (c.m[0] < 65) cost += 2 * (65 - c.m[0]);
  if (c.m[0] > 74) cost += 1 * (c.m[0] - 74);
  if (c.m[1] < 57) cost += 1.5 * (57 - c.m[1]);
  // Inner voices: smooth.
  cost += (Math.abs(c.m[1] - p.m[1]) + Math.abs(c.m[2] - p.m[2])) * 0.6;
  // Bass: modest leaps fine.
  cost += Math.abs(c.m[3] - p.m[3]) * 0.15;
  // Direct fifths/octaves in outer voices with a soprano leap.
  const outer = ((c.m[0] - c.m[3]) % 12);
  if ((outer === 0 || outer === 7) && sd > 2 && Math.sign(c.m[0] - p.m[0]) === Math.sign(c.m[3] - p.m[3])) cost += 5;
  // Voice overlap.
  for (let i = 0; i < 3; i++) if (c.m[i + 1] >= p.m[i] || c.m[i] <= p.m[i + 1]) cost += 3;
  return cost;
}

/** Voice a progression; returns null if no voicing satisfies every rule. */
export function voiceProgression(key: Key, specs: ChordSpec[], rng?: Rng): SATB[] | null {
  const layers = specs.map((s, i) => voicingsFor(key, s, { final: i === specs.length - 1 }));
  if (layers.some((l) => !l.length)) return null;
  // Small random preference on the opening soprano note so passages vary.
  const jitter = (v: Voicing) => (rng ? rng.next() * 1.5 : 0) + (v.m[0] > 74 || v.m[0] < 64 ? 2 : 0);
  let best = layers[0].map((v) => ({ cost: v.cost + jitter(v), prev: -1 }));
  const back: { cost: number; prev: number }[][] = [best];
  for (let k = 1; k < layers.length; k++) {
    const cur = layers[k].map((v) => {
      let bc = Infinity, bp = -1;
      layers[k - 1].forEach((pv, pi) => {
        if (!isFinite(best[pi].cost)) return;
        const t = transitionCost(key, specs[k - 1], pv, specs[k], v);
        if (t === null) return;
        const total = best[pi].cost + t + v.cost;
        if (total < bc) { bc = total; bp = pi; }
      });
      return { cost: bc, prev: bp };
    });
    back.push(cur);
    best = cur;
  }
  let idx = -1, bc = Infinity;
  best.forEach((b, i) => { if (b.cost < bc) { bc = b.cost; idx = i; } });
  if (idx < 0) return null;
  const out: SATB[] = [];
  for (let k = layers.length - 1; k >= 0; k--) {
    out.unshift(layers[k][idx].v);
    idx = back[k][idx].prev;
  }
  return out;
}

// ---------- Progressions ----------

type Fn = (prev: ChordSpec) => ChordSpec[];

/** Possible next chords (functional order: tonic → predominant → dominant → tonic). */
function nextOptions(level: number, minor: boolean): Fn {
  return (p) => {
    const o: ChordSpec[] = [];
    const ii: ChordSpec = { degree: 2, inversion: minor || level >= 3 ? 1 : 0 };
    switch (p.degree) {
      case 1:
        o.push({ degree: 4, inversion: 0 }, { degree: 5, inversion: 0 });
        if (level >= 2) o.push({ degree: 6, inversion: 0 });
        if (level >= 3 && !minor) o.push(ii);
        if (level >= 3 && p.inversion === 0) o.push({ degree: 1, inversion: 1 });
        if (level >= 3) o.push({ degree: 5, inversion: 1 });
        break;
      case 6: o.push({ degree: 4, inversion: 0 }); if (level >= 3) o.push(ii); break;
      case 4: o.push({ degree: 5, inversion: 0 }, { degree: 1, inversion: 0 }); if (level >= 4) o.push({ degree: 5, inversion: 0, seventh: true }); break;
      case 2: o.push({ degree: 5, inversion: 0 }); if (level >= 4) o.push({ degree: 5, inversion: 0, seventh: true }); break;
      case 5:
        if (p.inversion === 1) { o.push({ degree: 1, inversion: 0 }); break; }
        o.push({ degree: 1, inversion: 0 });
        if (level >= 4 && !p.seventh) o.push({ degree: 6, inversion: 0 });
        break;
    }
    return o;
  };
}

/** Preference weights: tonic tends to move to a predominant; dominant-to-tonic ping-pong is rarer. */
function weightOf(prev: ChordSpec, c: ChordSpec): number {
  if (prev.degree === 1) {
    if (c.degree === 4) return 3;
    if (c.degree === 2 || c.degree === 6) return 2;
    if (c.degree === 5) return c.inversion ? 1 : 1.5;
    return 1;
  }
  if (prev.degree === 4 && c.degree === 1) return 0.6;
  return 1;
}

/** Chord rhythms (ticks) for one phrase. The last value is the cadence chord. */
function phraseRhythm(level: number, meter: '4/4' | '3/4'): number[][] {
  const q = TPQ, h = 2 * TPQ;
  if (meter === '3/4') return [[q, q, q], [q, q, q], [q, q, q], [3 * q]];
  if (level <= 1) return [[h, h], [h, h], [h, h], [2 * h]];
  return [[q, q, q, q], [q, q, h], [q, q, q, q], [2 * h]];
}

export interface ChoraleOptions { level: number; key: Key; meter?: '4/4' | '3/4'; phrases?: number }

/** Build a voiced chorale; retries progressions until one voices cleanly. */
export function generateChorale(opts: ChoraleOptions, rng: Rng): Chorale {
  const { level, key } = opts;
  const minor = key.mode === 'minor';
  const meter = opts.meter ?? '4/4';
  const phrases = opts.phrases ?? (level >= 3 ? 2 : 1);
  const next = nextOptions(level, minor);
  for (let attempt = 0; attempt < 200; attempt++) {
    const rhythm: { ticks: number; measure: number; onBeat: boolean; phraseEnd: boolean; last: boolean }[] = [];
    const barTicks = meter === '3/4' ? 3 * TPQ : 4 * TPQ;
    let measure = 0;
    for (let ph = 0; ph < phrases; ph++) {
      const bars = phraseRhythm(level, meter);
      bars.forEach((bar, bi) => {
        let t = 0;
        bar.forEach((ticks, ni) => {
          rhythm.push({ ticks, measure, onBeat: t % (2 * TPQ) === 0, phraseEnd: bi === bars.length - 1 && ni === bar.length - 1, last: false });
          t += ticks;
        });
        if (t !== barTicks) throw new Error('bad phrase rhythm');
        measure++;
      });
    }
    rhythm[rhythm.length - 1].last = true;
    const n = rhythm.length;
    const specs: ChordSpec[] = [{ degree: 1, inversion: 0 }];
    let ok = true;
    for (let i = 1; i < n && ok; i++) {
      const slot = rhythm[i];
      const prev = specs[i - 1];
      let opts2 = next(prev);
      const toEnd = n - 1 - i;
      if (slot.last) opts2 = opts2.filter((c) => c.degree === 1 && c.inversion === 0);
      else if (toEnd === 1) {
        // Penultimate: root-position V or V7 (authentic cadence).
        opts2 = opts2.filter((c) => c.degree === 5 && c.inversion === 0);
      } else if (slot.phraseEnd) {
        opts2 = opts2.filter((c) => c.degree === 5 && c.inversion === 0 && !c.seventh); // half cadence
      } else {
        // Antepenultimate (and the chord before a half cadence) must lead to V.
        const beforeV = toEnd === 2 || rhythm[i + 1]?.phraseEnd;
        if (beforeV) opts2 = opts2.filter((c) => next(c).some((x) => x.degree === 5 && x.inversion === 0));
        if (beforeV && level >= 4 && meter === '4/4' && slot.onBeat && toEnd === 2 && (prev.degree === 2 || prev.degree === 4) && rng.chance(0.4)) {
          opts2 = [{ degree: 1, inversion: 2 }]; // cadential 6/4 on a strong beat
        }
      }
      if (!opts2.length) { ok = false; break; }
      // Avoid immediate repetition, and back-and-forth patterns (I–V–I–V).
      const same = (a: ChordSpec, b?: ChordSpec) => !!b && a.degree === b.degree && a.inversion === b.inversion && !!a.seventh === !!b.seventh;
      const fresh = opts2.filter((c) => !same(c, prev));
      const pool = fresh.length ? fresh : opts2;
      specs.push(rng.weighted(pool.map((c) => ({ value: c, weight: weightOf(prev, c) * (same(c, specs[i - 2]) ? 0.25 : 1) }))));
    }
    if (!ok) continue;
    // Cadential 6/4 must be followed by V: fix up the chord after it if needed.
    for (let i = 0; i < n - 1; i++) {
      if (specs[i].degree === 1 && specs[i].inversion === 2 && specs[i + 1].degree !== 5) { ok = false; break; }
    }
    if (!ok) continue;
    const voiced = voiceProgression(key, specs, rng);
    if (!voiced) continue;
    return {
      key, meter,
      chords: specs.map((s, i) => ({ spec: s, numeral: chordLabel(key, s), ticks: rhythm[i].ticks, measure: rhythm[i].measure, voices: voiced[i] })),
    };
  }
  throw new Error('Could not voice a chorale');
}
