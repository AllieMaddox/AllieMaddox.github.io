import { type Letter, type PitchClassName, type Pitch, pcName, LETTERS, letterIndex } from './pitch';

export type Mode = 'major' | 'minor';

export interface Key {
  tonic: PitchClassName;
  mode: Mode;
}

const SHARP_ORDER: Letter[] = ['F', 'C', 'G', 'D', 'A', 'E', 'B'];
const FLAT_ORDER: Letter[] = ['B', 'E', 'A', 'D', 'G', 'C', 'F'];

/** Major tonics indexed by fifths + 7 (−7 = C♭ … +7 = C♯). */
const MAJOR_BY_FIFTHS: PitchClassName[] = [
  { letter: 'C', acc: -1 }, { letter: 'G', acc: -1 }, { letter: 'D', acc: -1 }, { letter: 'A', acc: -1 },
  { letter: 'E', acc: -1 }, { letter: 'B', acc: -1 }, { letter: 'F', acc: 0 }, { letter: 'C', acc: 0 },
  { letter: 'G', acc: 0 }, { letter: 'D', acc: 0 }, { letter: 'A', acc: 0 }, { letter: 'E', acc: 0 },
  { letter: 'B', acc: 0 }, { letter: 'F', acc: 1 }, { letter: 'C', acc: 1 },
];
const MINOR_BY_FIFTHS: PitchClassName[] = [
  { letter: 'A', acc: -1 }, { letter: 'E', acc: -1 }, { letter: 'B', acc: -1 }, { letter: 'F', acc: 0 },
  { letter: 'C', acc: 0 }, { letter: 'G', acc: 0 }, { letter: 'D', acc: 0 }, { letter: 'A', acc: 0 },
  { letter: 'E', acc: 0 }, { letter: 'B', acc: 0 }, { letter: 'F', acc: 1 }, { letter: 'C', acc: 1 },
  { letter: 'G', acc: 1 }, { letter: 'D', acc: 1 }, { letter: 'A', acc: 1 },
];

export function keyFromFifths(fifths: number, mode: Mode): Key {
  if (fifths < -7 || fifths > 7) throw new Error(`fifths out of range ${fifths}`);
  return { tonic: (mode === 'major' ? MAJOR_BY_FIFTHS : MINOR_BY_FIFTHS)[fifths + 7], mode };
}

export function fifthsOf(key: Key): number {
  const table = key.mode === 'major' ? MAJOR_BY_FIFTHS : MINOR_BY_FIFTHS;
  const i = table.findIndex((t) => t.letter === key.tonic.letter && t.acc === key.tonic.acc);
  if (i < 0) throw new Error(`Unsupported key ${pcName(key.tonic)} ${key.mode}`);
  return i - 7;
}

export function isSupportedKey(key: Key): boolean {
  try { fifthsOf(key); return true; } catch { return false; }
}

/** Accidental the key signature applies to a letter. */
export function keyAccidental(letter: Letter, fifths: number): number {
  if (fifths > 0) return SHARP_ORDER.slice(0, fifths).includes(letter) ? 1 : 0;
  if (fifths < 0) return FLAT_ORDER.slice(0, -fifths).includes(letter) ? -1 : 0;
  return 0;
}

export function keySignatureLetters(fifths: number): { letter: Letter; acc: number }[] {
  if (fifths > 0) return SHARP_ORDER.slice(0, fifths).map((l) => ({ letter: l, acc: 1 }));
  if (fifths < 0) return FLAT_ORDER.slice(0, -fifths).map((l) => ({ letter: l, acc: -1 }));
  return [];
}

export function relativeKey(key: Key): Key {
  return keyFromFifths(fifthsOf(key), key.mode === 'major' ? 'minor' : 'major');
}

export function parallelKey(key: Key): Key {
  return { tonic: key.tonic, mode: key.mode === 'major' ? 'minor' : 'major' };
}

export function keyName(key: Key): string {
  return `${pcName(key.tonic)} ${key.mode}`;
}

/** VexFlow key-signature spec. We always pass the relative major name (same signature). */
export function vexKeySpec(fifths: number): string {
  const t = MAJOR_BY_FIFTHS[fifths + 7];
  return t.letter + (t.acc === 1 ? '#' : t.acc === -1 ? 'b' : '');
}

/** Pitch in a key from letter-based diatonic position (applies key signature). */
export function diatonicPitchInKey(letter: Letter, octave: number, fifths: number): Pitch {
  return { letter, octave, acc: keyAccidental(letter, fifths) };
}

/** Closely related keys: same signature ±1 fifth, both modes. */
export function closelyRelatedKeys(key: Key): Key[] {
  const f = fifthsOf(key);
  const out: Key[] = [];
  for (const df of [-1, 0, 1]) {
    const nf = f + df;
    if (nf < -7 || nf > 7) continue;
    for (const mode of ['major', 'minor'] as Mode[]) {
      const k = keyFromFifths(nf, mode);
      if (!(k.mode === key.mode && df === 0)) out.push(k);
    }
  }
  return out;
}

export { LETTERS, letterIndex };
