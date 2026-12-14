import type { Pitch, Letter } from '../lib/music/pitch';
import type { Meter, RhythmMeasure } from '../lib/music/rhythm';
import type { Melody, MelodyNote } from '../lib/music/melody';

export type ExerciseType =
  // Track A: literacy
  | 'note-id' | 'enharmonic' | 'key-sig-id' | 'symbol-id' | 'choral' | 'score-analysis'
  // Track D: theory
  | 'steps' | 'interval-written' | 'scale-build' | 'scale-id' | 'degree-name' | 'circle'
  | 'chord-id' | 'chord-build' | 'roman' | 'cadence' | 'chromatic-harmony' | 'modulation' | 'voice-leading'
  // Track B: rhythm
  | 'rhythm-tap' | 'rhythm-dictation'
  // Track C: aural
  | 'pitch-discrimination' | 'interval-aural' | 'chord-aural' | 'inversion-aural' | 'scale-degree-aural'
  | 'progression-aural' | 'melodic-memory' | 'melodic-dictation' | 'error-detection'
  // Track E / practical
  | 'sight-singing' | 'harmony-part' | 'audiation' | 'interval-production' | 'unaccompanied'
  // Track F / keyboard and hymn playing (self-assessed)
  | 'keyboard-geography' | 'piano-scale' | 'hand-independence' | 'piano-chords' | 'hymn-reading' | 'hymn-practice' | 'hymn-sight';

// ---------- Notation (pure data, rendered by components/notation) ----------

export type Articulation = 'staccato' | 'accent' | 'tenuto' | 'fermata' | 'marcato';
export type Repetition = 'segno' | 'coda' | 'to-coda' | 'dc' | 'dc-al-fine' | 'ds' | 'ds-al-coda' | 'ds-al-fine' | 'fine' | 'dc-al-coda';

export interface NNote {
  keys: Pitch[]; // empty for rests
  ticks: number;
  rest?: boolean;
  tieNext?: boolean;
  tuplet?: number;
  lyric?: string;
  articulation?: Articulation;
  dynamic?: string;
  /** highlight colour key (e.g. for marking errors) */
  highlight?: 'error' | 'focus' | 'correct';
  /** Force display of an accidental even if implied (cautionary). */
  forceAccidental?: boolean;
}

export interface NMeasure {
  notes: NNote[];
  /** Displayed time signature when it changes at this measure. */
  meter?: Meter;
  begBar?: 'repeat-begin';
  endBar?: 'repeat-end' | 'end' | 'double';
  repetition?: Repetition;
  hairpin?: 'cresc' | 'decresc';
}

export type ClefName = 'treble' | 'bass' | 'percussion' | 'treble-8';

export interface NStaff {
  clef: ClefName;
  measures: NMeasure[];
  label?: string;
}

export interface NotationSpec {
  staves: NStaff[];
  fifths: number;
  meter?: Meter;
  /** Free notation: no time signature or bar-duration constraint (single notes, chords, scales). */
  free?: boolean;
  /** Join staves with a brace (grand staff) */
  brace?: boolean;
  /** Show beat-counting labels under a rhythm. */
  counts?: string[][];
}

// ---------- Audio ----------

export interface AudioEvent {
  /** seconds from clip start */
  t: number;
  midi: number[];
  /** seconds */
  d: number;
  vel?: number;
}

export interface AudioClip {
  label: string;
  events: AudioEvent[];
  clicks?: { t: number; accent: boolean }[];
  /** frequency offsets in cents per event index (pitch discrimination) */
  cents?: number[];
}

// ---------- Input / answers ----------

export interface Choice {
  id: string;
  label: string;
  notation?: NotationSpec;
}

export type ItemInput =
  | { kind: 'choice'; choices: Choice[]; answer: string; columns?: number }
  | {
      kind: 'accidentals';
      /** Letters to spell, in order; the learner chooses an accidental for each. */
      letters: Letter[];
      answer: number[];
      /** indices already given (e.g. the tonic) */
      given: number[];
      maxAcc: 1 | 2;
      labels?: string[];
    }
  | { kind: 'note-name'; answer: { letter: Letter; acc: number }; allowAccidentals: boolean }
  | { kind: 'sequence'; options: Choice[]; answer: string[]; given: number }
  | { kind: 'tap'; measures: RhythmMeasure[]; bpm: number; beatUnitTicks: number; onsets: number[]; countInBeats: number; metronome: 'on' | 'count-in'; totalTicks: number }
  | { kind: 'self'; rubric: { id: string; label: string }[]; checkClip?: AudioClip; checkLabel?: string; /** rating does not wait for the check clip */ checkOptional?: boolean }
  | { kind: 'performance'; workflow: 'sight-singing' | 'harmony-part' | 'audiation' | 'unaccompanied' };

export interface PerformanceContent {
  melody: Melody;
  lower?: MelodyNote[];
  /** which part the learner sings in harmony exercises */
  singPart?: 'upper' | 'lower';
  bpm: number;
  solfegeLabels?: string[];
  lowerSolfege?: string[];
}

export interface ExerciseItem {
  id: string;
  type: ExerciseType;
  level: number;
  prompt: string;
  detail?: string;
  notation?: NotationSpec;
  audio?: AudioClip[];
  /** Play the first audio clip automatically when the item appears (aural items). */
  autoplay?: boolean;
  input: ItemInput;
  explanation: string;
  /** Response time is meaningful for this item (recognition fluency). */
  timed: boolean;
  /** Requires sound output (headphones in public). */
  needsAudio: boolean;
  /** Requires singing aloud. */
  needsSinging: boolean;
  performance?: PerformanceContent;
  /** Notation revealed after answering (dictation). */
  reveal?: NotationSpec;
}

export interface ExerciseParams {
  clef?: 'treble' | 'bass' | 'mixed' | 'grand';
  fifths?: number; // fixed key (lab settings)
  mode?: 'major' | 'minor' | 'both';
  meter?: string;
  bpm?: number;
  measures?: number;
  range?: [number, number];
  lowerRange?: [number, number];
  direction?: 'asc' | 'desc' | 'harmonic' | 'mixed';
  intervals?: string[];
  require?: string;
  variant?: string;
  metronome?: 'on' | 'count-in';
  harmonic?: boolean;
  accidentals?: boolean;
  minorSolfege?: 'do' | 'la';
  singPart?: 'upper' | 'lower';
  /** hymn id (content/hymns.json) */
  hymn?: string;
  /** weekly hymn practice step: 0–6, or 7 = sight-read an unfamiliar hymn */
  step?: number;
  /** a hymn from the learner's own hymnal, used in place of the suggested one */
  ownHymn?: string;
}

export interface ExerciseConfig {
  type: ExerciseType;
  level: number;
  params?: ExerciseParams;
}

export interface ItemResponse {
  /** choice id / sequence / accidentals / tap timings / self rating */
  value: unknown;
  responseMs: number;
}

export interface ItemScore {
  /** 0..1 */
  score: number;
  correct: boolean;
  feedback: string;
  /** For tap exercises: timing detail */
  detail?: Record<string, number>;
}
