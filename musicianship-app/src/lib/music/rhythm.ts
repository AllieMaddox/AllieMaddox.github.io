import type { Rng } from '../rng';

/** Ticks per quarter note. 12 lets us express sixteenths (3) and eighth-note triplets (4). */
export const TPQ = 12;

export interface Meter {
  num: number;
  den: number;
}

export const METERS: Record<string, Meter> = {
  '2/4': { num: 2, den: 4 },
  '3/4': { num: 3, den: 4 },
  '4/4': { num: 4, den: 4 },
  '6/8': { num: 6, den: 8 },
  '9/8': { num: 9, den: 8 },
  '12/8': { num: 12, den: 8 },
};

export function meterId(m: Meter): string {
  return `${m.num}/${m.den}`;
}

export function isCompound(m: Meter): boolean {
  return m.den === 8 && m.num % 3 === 0 && m.num > 3;
}

export function measureTicks(m: Meter): number {
  return m.num * ((TPQ * 4) / m.den);
}

/** Felt beat length in ticks: quarter in simple x/4, dotted quarter in compound x/8. */
export function beatTicks(m: Meter): number {
  return isCompound(m) ? TPQ * 1.5 : (TPQ * 4) / m.den;
}

export function beatsPerMeasure(m: Meter): number {
  return measureTicks(m) / beatTicks(m);
}

export interface RhythmEvent {
  ticks: number;
  rest?: boolean;
  /** Tie this note to the next note (no new attack). */
  tieNext?: boolean;
  /** Triplet group: events sharing the same group number form one tuplet. */
  tuplet?: number;
}

export interface RhythmMeasure {
  meter: Meter;
  events: RhythmEvent[];
}

export type RhythmTag = 'quarters' | 'halves' | 'eighths' | 'sixteenths' | 'dotted' | 'rests' | 'syncopation' | 'triplets' | 'ties' | 'compound';

interface Pattern {
  /** number of beats covered */
  beats: number;
  events: RhythmEvent[];
  level: number;
  tags: RhythmTag[];
  /** allowed starting beat indices (undefined = any) */
  startBeats?: number[];
  meters?: string[];
}

const n = (ticks: number, extra: Partial<RhythmEvent> = {}): RhythmEvent => ({ ticks, ...extra });
const r = (ticks: number): RhythmEvent => ({ ticks, rest: true });

const SIMPLE: Pattern[] = [
  { beats: 1, events: [n(12)], level: 1, tags: ['quarters'] },
  { beats: 2, events: [n(24)], level: 1, tags: ['halves'], startBeats: [0, 2] },
  { beats: 3, events: [n(36)], level: 1, tags: ['dotted', 'halves'], startBeats: [0], meters: ['3/4', '4/4'] },
  { beats: 4, events: [n(48)], level: 1, tags: ['halves'], startBeats: [0], meters: ['4/4'] },
  { beats: 1, events: [r(12)], level: 1, tags: ['rests'] },
  { beats: 1, events: [n(6), n(6)], level: 2, tags: ['eighths'] },
  { beats: 2, events: [r(24)], level: 2, tags: ['rests'], startBeats: [0, 2], meters: ['4/4'] },
  { beats: 1, events: [r(6), n(6)], level: 3, tags: ['eighths', 'rests'] },
  { beats: 1, events: [n(3), n(3), n(3), n(3)], level: 3, tags: ['sixteenths'] },
  { beats: 1, events: [n(6), n(3), n(3)], level: 3, tags: ['sixteenths', 'eighths'] },
  { beats: 1, events: [n(3), n(3), n(6)], level: 3, tags: ['sixteenths', 'eighths'] },
  { beats: 2, events: [n(18), n(6)], level: 3, tags: ['dotted'], startBeats: [0, 2] },
  { beats: 1, events: [n(9), n(3)], level: 4, tags: ['dotted', 'sixteenths'] },
  { beats: 2, events: [n(6), n(12), n(6)], level: 4, tags: ['syncopation', 'eighths'] },
  { beats: 1, events: [n(4, { tuplet: 1 }), n(4, { tuplet: 1 }), n(4, { tuplet: 1 })], level: 4, tags: ['triplets'] },
  { beats: 2, events: [n(12, { tieNext: true }), n(6), n(6)], level: 4, tags: ['ties'] },
  { beats: 2, events: [n(6), n(6, { tieNext: true }), n(6), n(6)], level: 4, tags: ['ties', 'syncopation'] },
  { beats: 1, events: [n(3), n(6), n(3)], level: 5, tags: ['syncopation', 'sixteenths'] },
  { beats: 1, events: [n(3), n(9)], level: 5, tags: ['dotted', 'syncopation', 'sixteenths'] },
  { beats: 2, events: [n(8, { tuplet: 1 }), n(8, { tuplet: 1 }), n(8, { tuplet: 1 })], level: 5, tags: ['triplets'], startBeats: [0, 2] },
  { beats: 1, events: [r(3), n(3), n(3), n(3)], level: 5, tags: ['sixteenths', 'rests', 'syncopation'] },
];

const COMPOUND: Pattern[] = [
  { beats: 1, events: [n(18)], level: 1, tags: ['compound'] },
  { beats: 2, events: [n(36)], level: 1, tags: ['compound', 'halves'], startBeats: [0, 2] },
  { beats: 1, events: [r(18)], level: 1, tags: ['compound', 'rests'] },
  { beats: 1, events: [n(12), n(6)], level: 2, tags: ['compound'] },
  { beats: 1, events: [n(6), n(6), n(6)], level: 2, tags: ['compound', 'eighths'] },
  { beats: 1, events: [n(6), n(12)], level: 3, tags: ['compound', 'syncopation'] },
  { beats: 1, events: [r(6), n(6), n(6)], level: 3, tags: ['compound', 'rests'] },
  { beats: 1, events: [n(9), n(3), n(6)], level: 3, tags: ['compound', 'dotted', 'sixteenths'] },
  { beats: 1, events: [n(3), n(3), n(6), n(6)], level: 4, tags: ['compound', 'sixteenths'] },
  { beats: 1, events: [n(6), n(3), n(3), n(6)], level: 4, tags: ['compound', 'sixteenths'] },
  { beats: 2, events: [n(12), n(6, { tieNext: true }), n(6), n(12)], level: 4, tags: ['compound', 'ties'] },
  { beats: 1, events: [n(9), n(9)], level: 5, tags: ['compound', 'dotted'] },
  { beats: 1, events: [n(3), n(3), n(3), n(3), n(3), n(3)], level: 5, tags: ['compound', 'sixteenths'] },
];

export interface RhythmOptions {
  meter: Meter;
  measures: number;
  level: number;
  /** Ensure at least one pattern with this tag appears (if available at this level). */
  require?: RhythmTag;
  /** Restrict to patterns with only these tags (plus quarters/compound basics). */
  allowRests?: boolean;
  /** Level 5: allow ties across barlines */
  crossBarTies?: boolean;
  /** Changing meters: pick a meter per measure from this list. */
  meterPool?: Meter[];
  /** End on a long note (melodies). */
  longFinal?: boolean;
}

function patternsFor(meter: Meter, level: number, allowRests: boolean): Pattern[] {
  const id = meterId(meter);
  const base = isCompound(meter) ? COMPOUND : SIMPLE;
  return base.filter((p) => p.level <= level && (!p.meters || p.meters.includes(id)) && (allowRests || !p.events.some((e) => e.rest)));
}

function finalPattern(meter: Meter): RhythmEvent[] {
  const t = measureTicks(meter);
  if ([48, 36, 24].includes(t)) return [n(t)];
  if (t === 54) return [n(36), r(18)];
  if (t === 72) return [n(36), r(36)];
  return [n(t)];
}

export function generateRhythm(opts: RhythmOptions, rng: Rng): RhythmMeasure[] {
  const level = Math.max(1, Math.min(5, opts.level));
  const out: RhythmMeasure[] = [];
  let tupletId = 1;
  let requiredPlaced = !opts.require;
  for (let mi = 0; mi < opts.measures; mi++) {
    const meter = opts.meterPool && opts.meterPool.length ? rng.pick(opts.meterPool) : opts.meter;
    const isLast = mi === opts.measures - 1;
    if (isLast && opts.longFinal) {
      out.push({ meter, events: finalPattern(meter).map((e) => ({ ...e })) });
      continue;
    }
    const pats = patternsFor(meter, level, opts.allowRests ?? true);
    const beats = beatsPerMeasure(meter);
    const events: RhythmEvent[] = [];
    let b = 0;
    while (b < beats) {
      const remaining = beats - b;
      const candidates = pats.filter((p) => p.beats <= remaining && (!p.startBeats || p.startBeats.includes(b)));
      // Force the required concept once, preferring an early measure.
      let chosen: Pattern | undefined;
      if (!requiredPlaced && opts.require) {
        const req = candidates.filter((p) => p.tags.includes(opts.require!));
        if (req.length && (rng.chance(0.5) || mi >= opts.measures - 2)) chosen = rng.pick(req);
      }
      if (!chosen) {
        chosen = rng.weighted(
          candidates.map((p) => ({
            value: p,
            // Patterns at the current level are emphasised; rests kept occasional.
            weight: (p.level === level ? 3 : p.level === level - 1 ? 2 : 1) * (p.events.some((e) => e.rest) ? 0.35 : 1) * (p.beats > 1 ? 0.8 : 1),
          })),
        );
      }
      if (opts.require && chosen.tags.includes(opts.require)) requiredPlaced = true;
      for (const e of chosen.events) {
        events.push({ ...e, tuplet: e.tuplet ? tupletId : undefined });
      }
      if (chosen.events.some((e) => e.tuplet)) tupletId++;
      b += chosen.beats;
    }
    // A tie may not end a measure unless crossing the barline is intended.
    const last = events[events.length - 1];
    if (last.tieNext) last.tieNext = false;
    out.push({ meter, events });
  }
  // Ties across barlines (advanced): tie last note of a measure into a following note.
  if (opts.crossBarTies) {
    for (let i = 0; i < out.length - 1; i++) {
      const last = out[i].events[out[i].events.length - 1];
      const first = out[i + 1].events[0];
      if (!last.rest && !first.rest && !last.tuplet && !first.tuplet && rng.chance(0.35)) last.tieNext = true;
    }
  }
  // Never tie into a rest.
  const flat = out.flatMap((m) => m.events);
  for (let i = 0; i < flat.length - 1; i++) if (flat[i].tieNext && flat[i + 1].rest) flat[i].tieNext = false;
  if (flat.length) flat[flat.length - 1].tieNext = false;
  return out;
}

export function measureTotal(m: RhythmMeasure): number {
  return m.events.reduce((s, e) => s + e.ticks, 0);
}

/** Attack times (in ticks from the start) — tied continuations and rests produce no attack. */
export function onsets(measures: RhythmMeasure[]): number[] {
  const out: number[] = [];
  let t = 0;
  let tiedIn = false;
  for (const m of measures) {
    for (const e of m.events) {
      if (!e.rest && !tiedIn) out.push(t);
      tiedIn = !e.rest && !!e.tieNext;
      t += e.ticks;
    }
  }
  return out;
}

export function totalTicks(measures: RhythmMeasure[]): number {
  return measures.reduce((s, m) => s + measureTotal(m), 0);
}

/** VexFlow duration code for a tick value (tuplet values map to their written value). */
export function vexDuration(ticks: number, inTuplet: boolean): { dur: string; dots: number } {
  if (inTuplet) {
    if (ticks === 4) return { dur: '8', dots: 0 };
    if (ticks === 8) return { dur: 'q', dots: 0 };
    if (ticks === 2) return { dur: '16', dots: 0 };
  }
  switch (ticks) {
    case 48: return { dur: 'w', dots: 0 };
    case 36: return { dur: 'h', dots: 1 };
    case 24: return { dur: 'h', dots: 0 };
    case 18: return { dur: 'q', dots: 1 };
    case 12: return { dur: 'q', dots: 0 };
    case 9: return { dur: '8', dots: 1 };
    case 6: return { dur: '8', dots: 0 };
    case 3: return { dur: '16', dots: 0 };
    default: throw new Error(`No notation for ${ticks} ticks`);
  }
}

const VALUE_NAMES: Record<number, string> = { 48: 'whole note', 36: 'dotted half note', 24: 'half note', 18: 'dotted quarter note', 12: 'quarter note', 9: 'dotted eighth note', 6: 'eighth note', 3: 'sixteenth note' };
export function valueName(ticks: number): string {
  return VALUE_NAMES[ticks] ?? `${ticks} ticks`;
}

/** Counting syllables for display ("1 & 2 e & a"). */
export function countLabels(measures: RhythmMeasure[]): string[][] {
  return measures.map((m) => {
    const bt = beatTicks(m.meter);
    let t = 0;
    return m.events.map((e) => {
      const beat = Math.floor(t / bt) + 1;
      const pos = t % bt;
      let label: string;
      if (isCompound(m.meter)) {
        label = pos === 0 ? String(beat) : pos === 6 ? 'la' : pos === 12 ? 'li' : pos === 3 ? 'ta' : pos === 9 ? 'ta' : pos === 15 ? 'ta' : '·';
      } else if (e.tuplet) {
        label = pos === 0 ? String(beat) : pos === 4 ? 'trip' : pos === 8 ? 'let' : '·';
      } else {
        label = pos === 0 ? String(beat) : pos === 6 ? '&' : pos === 3 ? 'e' : pos === 9 ? 'a' : '·';
      }
      t += e.ticks;
      return e.rest ? `(${label})` : label;
    });
  });
}
