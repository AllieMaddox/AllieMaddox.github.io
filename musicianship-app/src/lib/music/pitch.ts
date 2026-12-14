/** Spelled pitch model. Pitches keep their letter name so enharmonic spelling is never lost. */

export type Letter = 'C' | 'D' | 'E' | 'F' | 'G' | 'A' | 'B';
export const LETTERS: readonly Letter[] = ['C', 'D', 'E', 'F', 'G', 'A', 'B'];
const NATURAL_PC = [0, 2, 4, 5, 7, 9, 11];

export interface Pitch {
  letter: Letter;
  /** -2 double flat … +2 double sharp */
  acc: number;
  octave: number;
}

/** A pitch without octave (used for key tonics, chord roots, answers). */
export interface PitchClassName {
  letter: Letter;
  acc: number;
}

export function letterIndex(l: Letter): number {
  return LETTERS.indexOf(l);
}

export function pitch(letter: Letter, acc: number, octave: number): Pitch {
  return { letter, acc, octave };
}

export function midi(p: Pitch): number {
  return 12 * (p.octave + 1) + NATURAL_PC[letterIndex(p.letter)] + p.acc;
}

export function pitchClass(p: PitchClassName): number {
  return (((NATURAL_PC[letterIndex(p.letter)] + p.acc) % 12) + 12) % 12;
}

/** Diatonic staff position: each letter step is one line/space. C4 = 28. */
export function diatonicIndex(p: Pitch): number {
  return p.octave * 7 + letterIndex(p.letter);
}

export function fromDiatonicIndex(idx: number, acc = 0): Pitch {
  const octave = Math.floor(idx / 7);
  return { letter: LETTERS[((idx % 7) + 7) % 7], acc, octave };
}

const ACC_TEXT: Record<number, string> = { [-2]: 'bb', [-1]: 'b', 0: '', 1: '#', 2: '##' };
const ACC_SYMBOL: Record<number, string> = { [-2]: '𝄫', [-1]: '♭', 0: '', 1: '♯', 2: '𝄪' };
const ACC_WORD: Record<number, string> = { [-2]: 'double flat', [-1]: 'flat', 0: '', 1: 'sharp', 2: 'double sharp' };

export function accidentalText(acc: number): string {
  return ACC_TEXT[acc] ?? '';
}
export function accidentalSymbol(acc: number): string {
  return ACC_SYMBOL[acc] ?? '';
}

/** "F♯" */
export function pcName(p: PitchClassName): string {
  return p.letter + accidentalSymbol(p.acc);
}
/** "F sharp" for screen readers */
export function pcSpoken(p: PitchClassName): string {
  return p.acc === 0 ? p.letter : `${p.letter} ${ACC_WORD[p.acc]}`;
}
/** "F♯4" */
export function pitchName(p: Pitch): string {
  return `${pcName(p)}${p.octave}`;
}
/** Machine id "F#4" */
export function pitchId(p: Pitch): string {
  return `${p.letter}${accidentalText(p.acc)}${p.octave}`;
}
export function pcId(p: PitchClassName): string {
  return `${p.letter}${accidentalText(p.acc)}`;
}

export function parsePitch(s: string): Pitch {
  const m = /^([A-G])(bb|b|##|#|x)?(-?\d)$/.exec(s.trim());
  if (!m) throw new Error(`Bad pitch: ${s}`);
  return { letter: m[1] as Letter, acc: parseAcc(m[2] ?? ''), octave: Number(m[3]) };
}

export function parsePc(s: string): PitchClassName {
  const m = /^([A-G])(bb|b|##|#|x)?$/.exec(s.trim());
  if (!m) throw new Error(`Bad pitch class: ${s}`);
  return { letter: m[1] as Letter, acc: parseAcc(m[2] ?? '') };
}

function parseAcc(a: string): number {
  switch (a) {
    case 'bb': return -2;
    case 'b': return -1;
    case '#': return 1;
    case '##': case 'x': return 2;
    default: return 0;
  }
}

export function samePc(a: PitchClassName, b: PitchClassName): boolean {
  return a.letter === b.letter && a.acc === b.acc;
}

export function samePitch(a: Pitch, b: Pitch): boolean {
  return a.letter === b.letter && a.acc === b.acc && a.octave === b.octave;
}

export function midiToFrequency(m: number, a4 = 440): number {
  return a4 * Math.pow(2, (m - 69) / 12);
}

/** Simple spelling of a MIDI number using sharps or flats (for display of raw MIDI only). */
export function spellMidi(m: number, preferFlats = false): Pitch {
  const pc = ((m % 12) + 12) % 12;
  const octave = Math.floor(m / 12) - 1;
  const sharps: [Letter, number][] = [['C', 0], ['C', 1], ['D', 0], ['D', 1], ['E', 0], ['F', 0], ['F', 1], ['G', 0], ['G', 1], ['A', 0], ['A', 1], ['B', 0]];
  const flats: [Letter, number][] = [['C', 0], ['D', -1], ['D', 0], ['E', -1], ['E', 0], ['F', 0], ['G', -1], ['G', 0], ['A', -1], ['A', 0], ['B', -1], ['B', 0]];
  const [letter, acc] = (preferFlats ? flats : sharps)[pc];
  return { letter, acc, octave };
}
