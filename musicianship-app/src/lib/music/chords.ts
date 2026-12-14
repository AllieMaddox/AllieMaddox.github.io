import { type Pitch, type PitchClassName, pcName } from './pitch';
import { parseInterval, transposeStrict } from './intervals';
import { type Key } from './keys';
import { buildScale } from './scales';

export type TriadQuality = 'major' | 'minor' | 'diminished' | 'augmented';
export type SeventhQuality = 'major7' | 'dominant7' | 'minor7' | 'half-diminished7' | 'diminished7';
export type ChordQuality = TriadQuality | SeventhQuality;

const CHORD_INTERVALS: Record<ChordQuality, string[]> = {
  major: ['P1', 'M3', 'P5'],
  minor: ['P1', 'm3', 'P5'],
  diminished: ['P1', 'm3', 'd5'],
  augmented: ['P1', 'M3', 'A5'],
  major7: ['P1', 'M3', 'P5', 'M7'],
  dominant7: ['P1', 'M3', 'P5', 'm7'],
  minor7: ['P1', 'm3', 'P5', 'm7'],
  'half-diminished7': ['P1', 'm3', 'd5', 'm7'],
  diminished7: ['P1', 'm3', 'd5', 'd7'],
};

export const CHORD_LABEL: Record<ChordQuality, string> = {
  major: 'major',
  minor: 'minor',
  diminished: 'diminished',
  augmented: 'augmented',
  major7: 'major seventh',
  dominant7: 'dominant seventh',
  minor7: 'minor seventh',
  'half-diminished7': 'half-diminished seventh',
  diminished7: 'fully diminished seventh',
};

export const TRIAD_QUALITIES: readonly TriadQuality[] = ['major', 'minor', 'diminished', 'augmented'];
export const SEVENTH_QUALITIES: readonly SeventhQuality[] = ['major7', 'dominant7', 'minor7', 'half-diminished7', 'diminished7'];

export function isSeventh(q: ChordQuality): q is SeventhQuality {
  return q.endsWith('7');
}

/** Root-position chord tones from the root upward. */
export function buildChord(root: Pitch, quality: ChordQuality): Pitch[] {
  return CHORD_INTERVALS[quality].map((s) => transposeStrict(root, parseInterval(s), 1));
}

/** Inversion: 0 root, 1 first, 2 second, 3 third (sevenths). Lower tones move up an octave. */
export function invert(chord: Pitch[], inversion: number): Pitch[] {
  const out = chord.map((p) => ({ ...p }));
  for (let i = 0; i < inversion; i++) {
    const low = out.shift()!;
    out.push({ ...low, octave: low.octave + 1 });
  }
  return out;
}

export const INVERSION_LABEL = ['root position', 'first inversion', 'second inversion', 'third inversion'];
export const TRIAD_FIGURES = ['', '6', '6/4'];
export const SEVENTH_FIGURES = ['7', '6/5', '4/3', '4/2'];

/** Diatonic triad/seventh qualities of a key (minor uses harmonic minor for V and vii°). */
export function diatonicChord(key: Key, degree: number, seventh = false): { root: PitchClassName; quality: ChordQuality; numeral: string } {
  const tonic: Pitch = { ...key.tonic, octave: 4 };
  const scale = key.mode === 'major' ? buildScale(tonic, 'major') : buildScale(tonic, 'natural-minor');
  // In minor, raise the leading tone for V and vii (harmonic minor practice).
  const harm = key.mode === 'minor' ? buildScale(tonic, 'harmonic-minor') : scale;
  const tones = [0, 2, 4, 6].map((o) => {
    const idx = degree - 1 + o;
    const src = key.mode === 'minor' && (degree === 5 || degree === 7) ? harm : scale;
    const p = src[idx % 7];
    return { ...p, octave: p.octave + Math.floor(idx / 7) };
  });
  const triad = tones.slice(0, 3);
  const quality = identifyQuality(seventh ? tones : triad);
  if (!quality) throw new Error('Unidentifiable diatonic chord');
  return { root: { letter: tones[0].letter, acc: tones[0].acc }, quality, numeral: romanNumeral(degree, quality) };
}

const ROMAN = ['I', 'II', 'III', 'IV', 'V', 'VI', 'VII'];

export function romanNumeral(degree: number, quality: ChordQuality): string {
  const base = ROMAN[degree - 1];
  switch (quality) {
    case 'major': return base;
    case 'minor': return base.toLowerCase();
    case 'diminished': return base.toLowerCase() + '°';
    case 'augmented': return base + '+';
    case 'major7': return base + 'M7';
    case 'dominant7': return base + '7';
    case 'minor7': return base.toLowerCase() + '7';
    case 'half-diminished7': return base.toLowerCase() + 'ø7';
    case 'diminished7': return base.toLowerCase() + '°7';
  }
}

/** Identify a root-position stack of thirds. */
export function identifyQuality(tones: Pitch[]): ChordQuality | null {
  const root = tones[0];
  for (const [q, ivs] of Object.entries(CHORD_INTERVALS) as [ChordQuality, string[]][]) {
    if (ivs.length !== tones.length) continue;
    const built = ivs.map((s) => transposeStrict(root, parseInterval(s), 1));
    if (built.every((b, i) => b.letter === tones[i].letter && b.acc === tones[i].acc)) return q;
  }
  return null;
}

export function chordName(root: PitchClassName, quality: ChordQuality): string {
  return `${pcName(root)} ${CHORD_LABEL[quality]}`;
}
