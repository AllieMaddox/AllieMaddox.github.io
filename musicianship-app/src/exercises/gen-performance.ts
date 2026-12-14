import type { Rng } from '../lib/rng';
import { midi, pcName } from '../lib/music/pitch';
import { parseInterval, transpose, intervalName } from '../lib/music/intervals';
import { keyFromFifths, keyName, type Mode } from '../lib/music/keys';
import { generateMelody, generateHarmonyPart } from '../lib/music/melody';
import { METERS, isCompound } from '../lib/music/rhythm';
import { spellMidi } from '../lib/music/pitch';
import type { ExerciseItem, ExerciseParams, NotationSpec } from './types';
import { clamp, itemId, melodyStaff, solfegeLabels } from './common';
import { intervalSet } from './gen-aural';

export const DEFAULT_RANGE: [number, number] = [57, 76]; // A3–E5 until the learner sets her range

function meterFor(level: number, params: ExerciseParams, rng: Rng): string {
  if (params.meter) return params.meter;
  if (level <= 2) return rng.pick(['4/4', '3/4']);
  if (level === 3) return rng.pick(['4/4', '3/4', '2/4']);
  return rng.pick(['4/4', '3/4', '6/8', '2/4']);
}

function keyFor(level: number, params: ExerciseParams, rng: Rng): { fifths: number; mode: Mode } {
  const maxF = [1, 1, 2, 3, 4, 5][clamp(level, 1, 5)];
  const mode: Mode = params.mode === 'minor' ? 'minor' : params.mode === 'major' ? 'major' : level >= 3 && rng.chance(level >= 4 ? 0.45 : 0.25) ? 'minor' : 'major';
  return { fifths: params.fifths ?? rng.int(-maxF, maxF), mode };
}

export function genSightSinging(level: number, params: ExerciseParams, rng: Rng, workflow: 'sight-singing' | 'audiation' | 'unaccompanied' = 'sight-singing'): ExerciseItem {
  const meterKey = meterFor(level, params, rng);
  const meter = METERS[meterKey];
  const { fifths, mode } = keyFor(level, params, rng);
  const key = keyFromFifths(fifths, mode);
  const measures = params.measures ?? (workflow === 'audiation' ? (level <= 2 ? 2 : 4) : level <= 2 ? 4 : level <= 4 ? 6 : 8);
  const range = params.range ?? DEFAULT_RANGE;
  const melody = generateMelody({ key, meter, measures, level: clamp(level, 1, 5), rhythmLevel: clamp(level - (isCompound(meter) ? 1 : 0), 1, 4), range, chromatic: params.variant === 'chromatic' }, rng);
  const labels = solfegeLabels(melody, params.minorSolfege ?? 'do');
  const bpm = params.bpm ?? (isCompound(meter) ? 54 : [0, 66, 72, 76, 84, 92][clamp(level, 1, 5)]);
  const clef = midi(melody.tonic) < 55 ? 'bass' : 'treble';
  const spec: NotationSpec = { fifths, meter, staves: [melodyStaff(melody, clef)] };
  const prompts = {
    'sight-singing': 'Sight-sing this melody on the first attempt — no demonstration.',
    audiation: 'Silently audiate this melody: hear it in your head without singing.',
    unaccompanied: 'Sing this melody unaccompanied from the starting pitch, then check whether you held the key.',
  };
  return {
    id: itemId(workflow, rng), type: workflow === 'sight-singing' ? 'sight-singing' : workflow, level,
    prompt: prompts[workflow],
    detail: `${keyName(key)} · ${meterKey} · ${measures} measures · ♩≈${Math.round(isCompound(meter) ? bpm * 1.5 : bpm)}`,
    notation: spec,
    input: { kind: 'performance', workflow },
    performance: { melody, bpm, solfegeLabels: labels },
    explanation: workflow === 'audiation'
      ? 'Find do from the key signature and hear it in your head. Then move through the melody silently, beat by beat — on each leap, imagine the interval before you look ahead. When you check against the playback, note exactly where your inner pitch drifted.'
      : 'Before singing: find do, scan for leaps, spot the rhythm patterns, and audiate the first phrase. Keep going through mistakes — sight-reading is about recovery as much as accuracy.',
    timed: false, needsAudio: workflow !== 'audiation', needsSinging: workflow !== 'audiation',
  };
}

export function genHarmonyPart(level: number, params: ExerciseParams, rng: Rng): ExerciseItem {
  const meterKey = meterFor(Math.min(level, 3), params, rng);
  const meter = METERS[meterKey];
  const mode: Mode = level >= 4 && rng.chance(0.4) ? 'minor' : 'major';
  const fifths = params.fifths ?? rng.int(-2, 2);
  const key = keyFromFifths(fifths, mode);
  const range = params.range ?? DEFAULT_RANGE;
  // Melody sits in the upper part of the range; harmony below.
  const upperRange: [number, number] = [Math.min(range[1] - 9, range[0] + 5), range[1] + 2];
  const melody = generateMelody({ key, meter, measures: level <= 2 ? 4 : 6, level: clamp(level - 1, 1, 3), rhythmLevel: clamp(level - 1, 1, 3), range: upperRange }, rng);
  const lowerRange: [number, number] = params.lowerRange ?? [range[0] - 3, range[1] - 3];
  const lower = generateHarmonyPart(melody, lowerRange, rng);
  const singPart = params.singPart ?? 'lower';
  const lowerMel = { ...melody, notes: lower };
  const minMid = Math.min(...lower.filter((n) => n.pitch).map((n) => midi(n.pitch!)));
  const spec: NotationSpec = {
    fifths, meter, brace: false,
    staves: [
      { ...melodyStaff(melody, 'treble'), label: singPart === 'upper' ? 'Your part' : 'Melody' },
      { ...melodyStaff(lowerMel, minMid < 55 ? 'bass' : 'treble'), label: singPart === 'lower' ? 'Your part' : 'Harmony' },
    ],
  };
  return {
    id: itemId('harm', rng), type: 'harmony-part', level,
    prompt: `Learn and sing the ${singPart === 'lower' ? 'harmony (lower)' : 'melody (upper)'} part independently, then hold it against the other part.`,
    detail: `${keyName(key)} · ${meterKey}`,
    notation: spec,
    input: { kind: 'performance', workflow: 'harmony-part' },
    performance: { melody, lower, singPart, bpm: params.bpm ?? 69, solfegeLabels: solfegeLabels(melody), lowerSolfege: solfegeLabels(melody, 'do', lower) },
    explanation: 'Read your part in solfège first, noticing where it moves in parallel 3rds/6ths with the melody and where it moves independently (contrary or oblique motion). Then sing it while the app plays the other part.',
    timed: false, needsAudio: true, needsSinging: true,
  };
}

export function genIntervalProduction(level: number, params: ExerciseParams, rng: Rng): ExerciseItem {
  const set = params.intervals?.length ? params.intervals : intervalSet(level);
  const ivName = rng.pick(set);
  const iv = parseInterval(ivName);
  const range = params.range ?? DEFAULT_RANGE;
  const dir: 1 | -1 = level >= 3 && rng.chance(0.4) ? -1 : 1;
  const span = [0, 0, 2, 4, 5, 7, 9, 11, 12][iv.number] + (iv.quality === 'm' ? -1 : iv.quality === 'A' ? 1 : iv.quality === 'd' ? -1 : 0);
  const refMidi = dir === 1 ? rng.int(range[0], range[1] - span) : rng.int(range[0] + span, range[1]);
  const ref = spellMidi(refMidi, rng.chance(0.5));
  const target = transpose(ref, iv, dir) ?? spellMidi(refMidi + dir * span);
  return {
    id: itemId('ivp', rng), type: 'interval-production', level,
    prompt: `Sing a ${intervalName(iv)} ${dir === 1 ? 'above' : 'below'} the reference pitch.`,
    detail: `Reference: ${pcName(ref)}. Sing, then press Check to hear the target (${pcName(target)}).`,
    audio: [{ label: 'Reference pitch', events: [{ t: 0, midi: [refMidi], d: 1.5 }] }],
    autoplay: true,
    input: {
      kind: 'self',
      rubric: [{ id: 'exact', label: 'In tune' }, { id: 'close', label: 'Close (slightly off)' }, { id: 'wrong', label: 'Wrong interval' }],
      checkClip: { label: 'Check: reference then target', events: [{ t: 0, midi: [refMidi], d: 0.9 }, { t: 1.0, midi: [midi(target)], d: 1.3 }] },
    },
    explanation: `Think of it functionally: ${dir === 1 ? 'treat the reference as the lower note' : 'treat the reference as the upper note'} and sing the anchor pattern in your head before you sing aloud.`,
    timed: false, needsAudio: true, needsSinging: true,
  };
}
