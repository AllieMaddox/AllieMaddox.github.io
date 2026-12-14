import { createRng, type Rng } from '../lib/rng';
import type { ExerciseConfig, ExerciseItem, ExerciseParams, ExerciseType } from './types';
import { genNoteId, genEnharmonic, genKeySig, genSymbol, genChoral, genScoreAnalysis, genSteps } from './gen-literacy';
import { genIntervalWritten, genScaleBuild, genScaleId, genDegreeName, genCircle, genChordId, genChordBuild, genRoman, genCadence, genChromaticHarmony, genModulation, genVoiceLeading } from './gen-theory';
import { genRhythmTap, genRhythmDictation } from './gen-rhythm';
import { genPitchDiscrimination, genIntervalAural, genChordAural, genInversionAural, genScaleDegreeAural, genProgressionAural, genMelodicMemory, genMelodicDictation, genErrorDetection } from './gen-aural';
import { genSightSinging, genHarmonyPart, genIntervalProduction } from './gen-performance';
import { genKeyboardGeography, genPianoScale, genHandIndependence, genPianoChords, genHymnReading, genHymnPractice, genHymnSight } from './gen-piano';

type Generator = (level: number, params: ExerciseParams, rng: Rng) => ExerciseItem;

export const GENERATORS: Record<ExerciseType, Generator> = {
  'note-id': genNoteId,
  enharmonic: genEnharmonic,
  'key-sig-id': genKeySig,
  'symbol-id': genSymbol,
  choral: genChoral,
  'score-analysis': genScoreAnalysis,
  steps: genSteps,
  'interval-written': genIntervalWritten,
  'scale-build': genScaleBuild,
  'scale-id': genScaleId,
  'degree-name': genDegreeName,
  circle: genCircle,
  'chord-id': genChordId,
  'chord-build': genChordBuild,
  roman: genRoman,
  cadence: genCadence,
  'chromatic-harmony': genChromaticHarmony,
  modulation: genModulation,
  'voice-leading': genVoiceLeading,
  'rhythm-tap': genRhythmTap,
  'rhythm-dictation': genRhythmDictation,
  'pitch-discrimination': genPitchDiscrimination,
  'interval-aural': genIntervalAural,
  'chord-aural': genChordAural,
  'inversion-aural': genInversionAural,
  'scale-degree-aural': genScaleDegreeAural,
  'progression-aural': genProgressionAural,
  'melodic-memory': genMelodicMemory,
  'melodic-dictation': genMelodicDictation,
  'error-detection': genErrorDetection,
  'sight-singing': (l, p, r) => genSightSinging(l, p, r, 'sight-singing'),
  audiation: (l, p, r) => genSightSinging(l, p, r, 'audiation'),
  unaccompanied: (l, p, r) => genSightSinging(l, p, r, 'unaccompanied'),
  'harmony-part': genHarmonyPart,
  'interval-production': genIntervalProduction,
  'keyboard-geography': genKeyboardGeography,
  'piano-scale': genPianoScale,
  'hand-independence': genHandIndependence,
  'piano-chords': genPianoChords,
  'hymn-reading': genHymnReading,
  'hymn-practice': genHymnPractice,
  'hymn-sight': genHymnSight,
};

export interface TypeInfo {
  label: string;
  track: 'A' | 'B' | 'C' | 'D' | 'E' | 'F';
  /** items per set by default */
  defaultCount: number;
  needsAudio: boolean;
  needsSinging: boolean;
  /** settings the Practice Lab exposes for this type */
  settings: (keyof ExerciseParams)[];
}

export const TYPE_INFO: Record<ExerciseType, TypeInfo> = {
  'note-id': { label: 'Note identification', track: 'A', defaultCount: 12, needsAudio: false, needsSinging: false, settings: ['clef', 'accidentals'] },
  enharmonic: { label: 'Enharmonic equivalents', track: 'A', defaultCount: 8, needsAudio: false, needsSinging: false, settings: [] },
  'key-sig-id': { label: 'Key signature identification', track: 'A', defaultCount: 10, needsAudio: false, needsSinging: false, settings: ['mode'] },
  'symbol-id': { label: 'Musical symbols & terms', track: 'A', defaultCount: 10, needsAudio: false, needsSinging: false, settings: ['variant'] },
  choral: { label: 'Choral notation', track: 'A', defaultCount: 6, needsAudio: false, needsSinging: false, settings: [] },
  'score-analysis': { label: 'Score analysis & reading ahead', track: 'A', defaultCount: 5, needsAudio: false, needsSinging: false, settings: ['fifths', 'meter'] },
  steps: { label: 'Whole & half steps', track: 'D', defaultCount: 10, needsAudio: false, needsSinging: false, settings: [] },
  'interval-written': { label: 'Written intervals', track: 'D', defaultCount: 10, needsAudio: false, needsSinging: false, settings: ['clef', 'harmonic'] },
  'scale-build': { label: 'Scale construction', track: 'D', defaultCount: 5, needsAudio: false, needsSinging: false, settings: ['mode', 'fifths'] },
  'scale-id': { label: 'Scale identification', track: 'D', defaultCount: 6, needsAudio: false, needsSinging: false, settings: ['mode'] },
  'degree-name': { label: 'Scale degrees & solfège', track: 'D', defaultCount: 10, needsAudio: false, needsSinging: false, settings: ['fifths'] },
  circle: { label: 'Circle of fifths', track: 'D', defaultCount: 8, needsAudio: false, needsSinging: false, settings: [] },
  'chord-id': { label: 'Chord identification', track: 'D', defaultCount: 8, needsAudio: false, needsSinging: false, settings: [] },
  'chord-build': { label: 'Chord construction', track: 'D', defaultCount: 6, needsAudio: false, needsSinging: false, settings: [] },
  roman: { label: 'Roman numeral analysis', track: 'D', defaultCount: 8, needsAudio: false, needsSinging: false, settings: ['fifths'] },
  cadence: { label: 'Cadences & harmonic function', track: 'D', defaultCount: 6, needsAudio: false, needsSinging: false, settings: [] },
  'chromatic-harmony': { label: 'Chromatic harmony', track: 'D', defaultCount: 6, needsAudio: false, needsSinging: false, settings: ['fifths'] },
  modulation: { label: 'Modulation', track: 'D', defaultCount: 5, needsAudio: false, needsSinging: false, settings: ['fifths'] },
  'voice-leading': { label: 'Voice leading', track: 'D', defaultCount: 6, needsAudio: false, needsSinging: false, settings: [] },
  'rhythm-tap': { label: 'Rhythm reading (tap)', track: 'B', defaultCount: 4, needsAudio: true, needsSinging: false, settings: ['meter', 'bpm', 'measures', 'metronome', 'require'] },
  'rhythm-dictation': { label: 'Rhythmic dictation', track: 'B', defaultCount: 5, needsAudio: true, needsSinging: false, settings: ['meter', 'require'] },
  'pitch-discrimination': { label: 'Pitch discrimination', track: 'C', defaultCount: 10, needsAudio: true, needsSinging: false, settings: [] },
  'interval-aural': { label: 'Interval recognition (aural)', track: 'C', defaultCount: 12, needsAudio: true, needsSinging: false, settings: ['direction', 'intervals'] },
  'chord-aural': { label: 'Chord quality (aural)', track: 'C', defaultCount: 10, needsAudio: true, needsSinging: false, settings: [] },
  'inversion-aural': { label: 'Chord inversions (aural)', track: 'C', defaultCount: 8, needsAudio: true, needsSinging: false, settings: [] },
  'scale-degree-aural': { label: 'Scale degree recognition', track: 'C', defaultCount: 10, needsAudio: true, needsSinging: false, settings: ['mode', 'fifths'] },
  'progression-aural': { label: 'Harmonic progressions (aural)', track: 'C', defaultCount: 5, needsAudio: true, needsSinging: false, settings: ['fifths'] },
  'melodic-memory': { label: 'Melodic memory', track: 'C', defaultCount: 6, needsAudio: true, needsSinging: false, settings: [] },
  'melodic-dictation': { label: 'Melodic dictation', track: 'C', defaultCount: 4, needsAudio: true, needsSinging: false, settings: ['fifths'] },
  'error-detection': { label: 'Error detection', track: 'C', defaultCount: 5, needsAudio: true, needsSinging: false, settings: ['fifths', 'meter'] },
  'sight-singing': { label: 'Sight-singing', track: 'E', defaultCount: 2, needsAudio: true, needsSinging: true, settings: ['fifths', 'mode', 'meter', 'bpm', 'measures', 'variant'] },
  audiation: { label: 'Silent audiation', track: 'E', defaultCount: 3, needsAudio: false, needsSinging: false, settings: ['fifths', 'mode', 'meter', 'measures'] },
  unaccompanied: { label: 'Unaccompanied singing', track: 'E', defaultCount: 2, needsAudio: true, needsSinging: true, settings: ['fifths', 'mode', 'meter', 'measures'] },
  'harmony-part': { label: 'Harmony part', track: 'E', defaultCount: 1, needsAudio: true, needsSinging: true, settings: ['fifths', 'meter', 'singPart', 'bpm'] },
  'interval-production': { label: 'Interval production (sing)', track: 'C', defaultCount: 8, needsAudio: true, needsSinging: true, settings: ['intervals'] },
  'keyboard-geography': { label: 'Keyboard geography', track: 'F', defaultCount: 4, needsAudio: false, needsSinging: false, settings: ['clef', 'fifths'] },
  'piano-scale': { label: 'Scale fingering', track: 'F', defaultCount: 3, needsAudio: false, needsSinging: false, settings: ['fifths'] },
  'hand-independence': { label: 'Hand independence', track: 'F', defaultCount: 2, needsAudio: false, needsSinging: false, settings: ['fifths', 'mode', 'meter'] },
  'piano-chords': { label: 'Chord inversions at the keyboard', track: 'F', defaultCount: 3, needsAudio: false, needsSinging: false, settings: ['fifths', 'mode'] },
  'hymn-reading': { label: 'Four-part hymn reading', track: 'F', defaultCount: 2, needsAudio: false, needsSinging: false, settings: ['fifths', 'mode', 'meter', 'variant'] },
  'hymn-practice': { label: 'Hymn practice (your hymnal)', track: 'F', defaultCount: 1, needsAudio: false, needsSinging: false, settings: [] },
  'hymn-sight': { label: 'Unfamiliar hymn (your hymnal)', track: 'F', defaultCount: 1, needsAudio: false, needsSinging: false, settings: [] },
};

export function generateItem(cfg: ExerciseConfig, rng: Rng): ExerciseItem {
  const gen = GENERATORS[cfg.type];
  if (!gen) throw new Error(`Unknown exercise type ${cfg.type}`);
  return gen(Math.max(1, Math.min(5, Math.round(cfg.level))), cfg.params ?? {}, rng);
}

export function generateSet(cfg: ExerciseConfig, count: number, seed: string | number): ExerciseItem[] {
  const rng = createRng(seed);
  const out: ExerciseItem[] = [];
  const prompts = new Set<string>();
  for (let i = 0; i < count; i++) {
    // Light de-duplication of identical consecutive questions
    let item = generateItem(cfg, rng);
    for (let k = 0; k < 4 && prompts.has(fingerprint(item)); k++) item = generateItem(cfg, rng);
    prompts.add(fingerprint(item));
    out.push(item);
  }
  return out;
}

function fingerprint(i: ExerciseItem): string {
  return `${i.prompt}|${JSON.stringify(i.input).slice(0, 400)}`;
}
