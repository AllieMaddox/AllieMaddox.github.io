import { type Pitch, type PitchClassName, midi } from './pitch';
import { type Interval, parseInterval, transposeStrict } from './intervals';

export type ScaleType = 'major' | 'natural-minor' | 'harmonic-minor' | 'melodic-minor';

export const SCALE_TYPES: readonly ScaleType[] = ['major', 'natural-minor', 'harmonic-minor', 'melodic-minor'];

export const SCALE_LABEL: Record<ScaleType, string> = {
  major: 'major',
  'natural-minor': 'natural minor',
  'harmonic-minor': 'harmonic minor',
  'melodic-minor': 'melodic minor (ascending)',
};

const PATTERNS: Record<ScaleType, string[]> = {
  major: ['P1', 'M2', 'M3', 'P4', 'P5', 'M6', 'M7', 'P8'],
  'natural-minor': ['P1', 'M2', 'm3', 'P4', 'P5', 'm6', 'm7', 'P8'],
  'harmonic-minor': ['P1', 'M2', 'm3', 'P4', 'P5', 'm6', 'M7', 'P8'],
  'melodic-minor': ['P1', 'M2', 'm3', 'P4', 'P5', 'M6', 'M7', 'P8'],
};

export function scaleIntervals(type: ScaleType): Interval[] {
  return PATTERNS[type].map(parseInterval);
}

/** Eight notes, tonic to tonic, ascending. */
export function buildScale(tonic: Pitch, type: ScaleType): Pitch[] {
  return scaleIntervals(type).map((iv) => transposeStrict(tonic, iv, 1));
}

export function buildScalePcs(tonic: PitchClassName, type: ScaleType): PitchClassName[] {
  return buildScale({ ...tonic, octave: 4 }, type).slice(0, 7).map(({ letter, acc }) => ({ letter, acc }));
}

/** Whole (W) / half (H) / augmented second (A2) step pattern of a scale. */
export function stepPattern(type: ScaleType): string[] {
  const sc = buildScale({ letter: 'C', acc: 0, octave: 4 }, type);
  const out: string[] = [];
  for (let i = 1; i < sc.length; i++) {
    const d = midi(sc[i]) - midi(sc[i - 1]);
    out.push(d === 1 ? 'H' : d === 2 ? 'W' : 'A2');
  }
  return out;
}

export const DEGREE_NAMES = ['tonic', 'supertonic', 'mediant', 'subdominant', 'dominant', 'submediant', 'leading tone'];

export const SOLFEGE_MAJOR = ['do', 're', 'mi', 'fa', 'sol', 'la', 'ti'];
/** Do-based minor (movable do, tonic = do) natural-minor syllables. */
export const SOLFEGE_MINOR_DO = ['do', 're', 'me', 'fa', 'sol', 'le', 'te'];
/** La-based minor (tonic = la). */
export const SOLFEGE_MINOR_LA = ['la', 'ti', 'do', 're', 'mi', 'fa', 'sol'];
