import { type Pitch, LETTERS, diatonicIndex, fromDiatonicIndex, letterIndex, midi } from './pitch';

export type Quality = 'P' | 'M' | 'm' | 'A' | 'd' | 'AA' | 'dd';

export interface Interval {
  /** 1 = unison, 2 = second … 8 = octave, 9+ = compound */
  number: number;
  quality: Quality;
}

/** Semitones of the major/perfect form of each simple interval number (1..7). */
const BASE_SEMITONES = [0, 2, 4, 5, 7, 9, 11];
const PERFECT_TYPE = new Set([1, 4, 5]);

export function isPerfectType(number: number): boolean {
  return PERFECT_TYPE.has(((number - 1) % 7) + 1);
}

function baseSemitones(number: number): number {
  const simpleIdx = (number - 1) % 7;
  const octaves = Math.floor((number - 1) / 7);
  return BASE_SEMITONES[simpleIdx] + 12 * octaves;
}

function qualityOffset(number: number, q: Quality): number {
  if (isPerfectType(number)) {
    switch (q) {
      case 'P': return 0;
      case 'A': return 1;
      case 'AA': return 2;
      case 'd': return -1;
      case 'dd': return -2;
      default: throw new Error(`Quality ${q} invalid for ${number}`);
    }
  }
  switch (q) {
    case 'M': return 0;
    case 'm': return -1;
    case 'A': return 1;
    case 'AA': return 2;
    case 'd': return -2;
    case 'dd': return -3;
    default: throw new Error(`Quality ${q} invalid for ${number}`);
  }
}

export function semitones(iv: Interval): number {
  return baseSemitones(iv.number) + qualityOffset(iv.number, iv.quality);
}

/** Interval from lower to upper (order-independent: always measured upward from the lower note). */
export function intervalBetween(a: Pitch, b: Pitch): Interval {
  let lo = a, hi = b;
  if (diatonicIndex(b) < diatonicIndex(a) || (diatonicIndex(b) === diatonicIndex(a) && midi(b) < midi(a))) {
    lo = b; hi = a;
  }
  const number = diatonicIndex(hi) - diatonicIndex(lo) + 1;
  const diff = midi(hi) - midi(lo) - baseSemitones(number);
  const quality = qualityFromOffset(number, diff);
  return { number, quality };
}

function qualityFromOffset(number: number, off: number): Quality {
  if (isPerfectType(number)) {
    const map: Record<number, Quality> = { [-2]: 'dd', [-1]: 'd', 0: 'P', 1: 'A', 2: 'AA' };
    const q = map[off];
    if (!q) throw new Error(`Unsupported interval offset ${off} for ${number}`);
    return q;
  }
  const map: Record<number, Quality> = { [-3]: 'dd', [-2]: 'd', [-1]: 'm', 0: 'M', 1: 'A', 2: 'AA' };
  const q = map[off];
  if (!q) throw new Error(`Unsupported interval offset ${off} for ${number}`);
  return q;
}

/** Transpose a pitch by an interval, preserving correct letter spelling. Returns null if it needs a triple accidental. */
export function transpose(p: Pitch, iv: Interval, direction: 1 | -1 = 1): Pitch | null {
  const steps = (iv.number - 1) * direction;
  const target = fromDiatonicIndex(diatonicIndex(p) + steps, 0);
  const wanted = midi(p) + semitones(iv) * direction;
  const acc = wanted - midi(target);
  if (acc < -2 || acc > 2) return null;
  return { ...target, acc };
}

export function transposeStrict(p: Pitch, iv: Interval, direction: 1 | -1 = 1): Pitch {
  const r = transpose(p, iv, direction);
  if (!r) throw new Error('Transposition requires a triple accidental');
  return r;
}

const ORDINAL = ['', 'unison', '2nd', '3rd', '4th', '5th', '6th', '7th', 'octave', '9th', '10th', '11th', '12th', '13th', '14th', '15th'];
const QUALITY_WORD: Record<Quality, string> = { P: 'Perfect', M: 'Major', m: 'minor', A: 'Augmented', d: 'diminished', AA: 'Doubly augmented', dd: 'Doubly diminished' };

export function numberName(n: number): string {
  return ORDINAL[n] ?? `${n}th`;
}

export function intervalName(iv: Interval): string {
  return `${QUALITY_WORD[iv.quality]} ${numberName(iv.number)}`;
}

/** Short label "M3", "P5", "m7", "A4" */
export function intervalShort(iv: Interval): string {
  return `${iv.quality}${iv.number}`;
}

export function parseInterval(s: string): Interval {
  const m = /^(AA|dd|P|M|m|A|d)(\d+)$/.exec(s);
  if (!m) throw new Error(`Bad interval ${s}`);
  return { quality: m[1] as Quality, number: Number(m[2]) };
}

export function sameInterval(a: Interval, b: Interval): boolean {
  return a.number === b.number && a.quality === b.quality;
}

/** The letter-name distance counts lines and spaces; explanation helper. */
export function explainInterval(lo: Pitch, hi: Pitch): string {
  const iv = intervalBetween(lo, hi);
  const span = midi(hi) - midi(lo);
  const letters: string[] = [];
  for (let i = 0; i < Math.min(iv.number, 8); i++) letters.push(LETTERS[(letterIndex(lo.letter) + i) % 7]);
  return `Count letter names ${letters.join('-')}${iv.number > 8 ? '…' : ''}: that is ${article(numberName(iv.number))}. It spans ${span} half step${span === 1 ? '' : 's'}, which makes it ${article(intervalName(iv))}.`;
}

/** Common simple intervals used in ear-training sets, ordered by typical learning sequence. */
export const COMMON_INTERVALS: readonly string[] = ['m2', 'M2', 'm3', 'M3', 'P4', 'A4', 'P5', 'm6', 'M6', 'm7', 'M7', 'P8'];

/** 'a' or 'an' + word, for interval names (an octave, an Augmented 4th, an 11th). */
function article(w: string): string {
  return (/^([aeiouAEIOU]|8|11|18)/.test(w) ? 'an ' : 'a ') + w;
}
