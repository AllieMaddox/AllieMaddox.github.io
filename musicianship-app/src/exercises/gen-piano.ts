/**
 * Track F — keyboard and hymn playing. Piano performance is self-assessed: each item shows the
 * music and what to do, then you rate your own playing against a short rubric. An optional
 * "listen to check" clip plays the passage after you have played it. Nothing is scored by the app.
 */
import type { Rng } from '../lib/rng';
import { midi, letterIndex, LETTERS, pcName, type Pitch, type Letter } from '../lib/music/pitch';
import { keyFromFifths, keyName, fifthsOf, diatonicPitchInKey, type Key, type Mode } from '../lib/music/keys';
import { buildScale } from '../lib/music/scales';
import { METERS } from '../lib/music/rhythm';
import { generateChorale, chordLabel, type Chorale, type ChordSpec } from '../lib/music/chorale';
import { progressionSpec } from './gen-theory';
import type { AudioClip, ExerciseItem, ExerciseParams, NMeasure, NotationSpec } from './types';
import { clamp, itemId, secPerTick } from './common';
import hymns from '../content/hymns.json';

export interface Hymn { id: string; tune: string; text: string; meter: string; tier: number; scoreUrl?: string }
export const WEEKLY_HYMNS = hymns.weekly as Hymn[];
export const MONTHLY_HYMNS = hymns.monthly as Hymn[];
export const HYMN_SOURCES = 'hymnary.org, the Open Hymnal Project, CPDL or IMSLP';

export function hymnById(id: string): Hymn | undefined {
  return [...WEEKLY_HYMNS, ...MONTHLY_HYMNS].find((h) => h.id === id);
}

export const hymnTitle = (h: Hymn) => `${h.tune} (“${h.text}”)`;

const PLAY_RUBRIC = [
  { id: 'clean', label: 'Steady beat, (almost) every note right' },
  { id: 'slips', label: 'Kept going with a few slips or dropped notes' },
  { id: 'stopped', label: 'Stopped, restarted or lost the beat' },
];

function selfInput(rubric = PLAY_RUBRIC, check?: AudioClip): ExerciseItem['input'] {
  return { kind: 'self', rubric, checkClip: check, checkLabel: 'Listen to check (after playing)', checkOptional: true };
}

// ---------- Four-part reading ----------

function keyForLevel(level: number, rng: Rng, params: ExerciseParams): Key {
  const maxF = [1, 1, 2, 3, 4, 4][clamp(level, 1, 5)];
  const minF = -[1, 1, 2, 3, 4, 4][clamp(level, 1, 5)];
  const fifths = params.fifths ?? rng.int(minF, maxF);
  const mode: Mode = params.mode === 'minor' ? 'minor' : params.mode === 'major' ? 'major' : level >= 3 && rng.chance(level >= 4 ? 0.3 : 0.2) ? 'minor' : 'major';
  return keyFromFifths(fifths, mode);
}

function bpmFor(level: number): number {
  return [0, 60, 66, 72, 76, 84][clamp(level, 1, 5)];
}

/** Grand-staff notation for a chorale, with the given voices on each staff (0 S, 1 A, 2 T, 3 B). */
export function choraleSpec(ch: Chorale, treble: number[], bass: number[]): NotationSpec {
  const n = ch.chords[ch.chords.length - 1].measure + 1;
  const staff = (voices: number[]) => {
    const ms: NMeasure[] = Array.from({ length: n }, () => ({ notes: [] }));
    for (const c of ch.chords) {
      const keys = voices.map((v) => c.voices[v]).sort((a, b) => midi(a) - midi(b));
      ms[c.measure].notes.push({ keys, ticks: c.ticks });
    }
    ms[n - 1].endBar = 'end';
    return ms;
  };
  return {
    fifths: fifthsOf(ch.key), meter: METERS[ch.meter], brace: true,
    staves: [{ clef: 'treble', measures: staff(treble) }, { clef: 'bass', measures: staff(bass) }],
  };
}

export function choraleAudio(ch: Chorale, voices: number[], bpm: number): AudioClip {
  const spt = secPerTick(bpm);
  let t = 0;
  const events = ch.chords.map((c) => {
    const e = { t: t * spt, midi: voices.map((v) => midi(c.voices[v])), d: c.ticks * spt * 0.92 };
    t += c.ticks;
    return e;
  });
  return { label: 'Listen to check (after playing)', events };
}

function choraleFor(level: number, params: ExerciseParams, rng: Rng): Chorale {
  const key = keyForLevel(level, rng, params);
  const meter = params.meter === '3/4' || params.meter === '4/4' ? params.meter : level >= 3 && rng.chance(0.35) ? '3/4' : '4/4';
  return generateChorale({ level: clamp(level, 1, 5), key, meter }, rng);
}

const harmonyLine = (ch: Chorale) => ch.chords.map((c) => c.numeral).join(' – ');

export function genHymnReading(level: number, params: ExerciseParams, rng: Rng): ExerciseItem {
  const ch = choraleFor(level, params, rng);
  const bpm = params.bpm ?? bpmFor(level);
  const readAhead = params.variant === 'read-ahead';
  return {
    id: itemId('hymn', rng), type: 'hymn-reading', level,
    prompt: readAhead
      ? 'Reading ahead: play this hymn passage straight through without stopping.'
      : 'Play this four-part hymn passage at sight.',
    detail: `${keyName(ch.key)} · ${ch.meter} · ♩≈${bpm} or slower · right hand soprano + alto, left hand tenor + bass${readAhead ? ' · eyes one beat ahead of your hands' : ''}`,
    notation: choraleSpec(ch, [0, 1], [2, 3]),
    input: selfInput(PLAY_RUBRIC, choraleAudio(ch, [3, 2, 1, 0], bpm)),
    explanation: (readAhead
      ? 'Look at the next beat while you play the current one. If a note goes wrong, keep the beat and let it go — or drop the alto or tenor — rather than stop: a congregation needs the beat more than every note. '
      : 'Before you play: name the key and find do, look at the bass line and the long notes at the cadences, then choose a tempo you can keep. ')
      + `Harmony: ${harmonyLine(ch)}.`,
    timed: false, needsAudio: false, needsSinging: false,
  };
}

export function genHandIndependence(level: number, params: ExerciseParams, rng: Rng): ExerciseItem {
  const ch = choraleFor(Math.min(level, 4), params, rng);
  const bpm = params.bpm ?? bpmFor(Math.min(level, 4));
  const withAlto = level >= 4;
  const rh = withAlto ? [0, 1] : [0];
  return {
    id: itemId('hands', rng), type: 'hand-independence', level,
    prompt: withAlto ? 'Right hand: soprano and alto. Left hand: bass.' : 'Right hand: the melody (soprano). Left hand: the bass.',
    detail: `${keyName(ch.key)} · ${ch.meter} · ♩≈${bpm} or slower · each hand alone once, then hands together`,
    notation: choraleSpec(ch, rh, [3]),
    input: selfInput(PLAY_RUBRIC, choraleAudio(ch, [3, ...rh], bpm)),
    explanation: 'Hands together: count aloud, keep the left hand steady even when the right hand is busy, and look for the places where the hands move in contrary motion — they are usually easier than they look.',
    timed: false, needsAudio: false, needsSinging: false,
  };
}

// ---------- Chord inversions at the keyboard ----------

type Num = [number, number]; // [degree, inversion]
const CHORD_PROGS: Record<number, Num[][]> = {
  1: [[[1, 0], [4, 0], [1, 0], [5, 0], [1, 0]]],
  2: [[[1, 0], [4, 0], [5, 0], [1, 0]], [[1, 0], [6, 0], [4, 0], [5, 0], [1, 0]], [[1, 0], [4, 0], [1, 0], [5, 0], [1, 0]]],
  3: [[[1, 0], [2, 1], [5, 0], [1, 0]], [[1, 0], [5, 1], [1, 0], [4, 0], [5, 0], [1, 0]], [[1, 0], [4, 2], [1, 0], [5, 0], [1, 0]], [[1, 0], [1, 1], [4, 0], [5, 0], [1, 0]]],
};

export function genPianoChords(level: number, params: ExerciseParams, rng: Rng): ExerciseItem {
  const minor = params.mode === 'minor' || (params.mode !== 'major' && level >= 4 && rng.chance(0.45));
  const maxF = [0, 1, 2, 3, 3, 4][clamp(level, 1, 5)];
  const key = keyFromFifths(params.fifths ?? rng.int(-maxF, maxF), minor ? 'minor' : 'major');
  const pool = level <= 1 ? CHORD_PROGS[1] : level === 2 ? CHORD_PROGS[2] : [...CHORD_PROGS[2], ...CHORD_PROGS[3]];
  const prog = rng.pick(minor ? pool.filter((p) => !p.some(([d, i]) => d === 2 && i === 0)) : pool);
  const specs: ChordSpec[] = prog.map(([degree, inversion]) => ({ degree, inversion }));
  const spec = progressionSpec(key, specs.map((s) => ({ degree: s.degree, inversion: s.inversion })));
  const labels = specs.map((s) => chordLabel(key, s));
  spec.staves[1].measures[0].notes.forEach((n, i) => { n.lyric = labels[i]; });
  const events = spec.staves[0].measures[0].notes.map((n, i) => ({ t: i * 1.2, midi: [midi(spec.staves[1].measures[0].notes[i].keys[0]), ...n.keys.map(midi)], d: 1.1 }));
  return {
    id: itemId('pchord', rng), type: 'piano-chords', level,
    prompt: `Play ${labels.join(' – ')} in ${keyName(key)}.`,
    detail: 'Left hand: the bass note. Right hand: the three upper notes as written — each finger moves to the nearest chord tone, and common tones stay put.',
    notation: spec,
    input: selfInput([
      { id: 'clean', label: 'Smooth: found each chord without looking down' },
      { id: 'slips', label: 'Correct, but hesitant between chords' },
      { id: 'stopped', label: 'Wrong chords or had to stop' },
    ], { label: 'Listen to check (after playing)', events }),
    explanation: 'Inversions are how hymn harmony stays smooth: the right hand barely moves because each chord is played in the position nearest the last. Say the chord name as you play it, then notice which note is in the bass (a "6" means the third is in the bass; "6/4" means the fifth).',
    timed: false, needsAudio: false, needsSinging: false,
  };
}

// ---------- Keyboard geography ----------

export function genKeyboardGeography(level: number, params: ExerciseParams, rng: Rng): ExerciseItem {
  const clef = params.clef === 'treble' || params.clef === 'bass' ? params.clef : rng.chance(0.5) ? 'treble' : 'bass';
  const fifths = level >= 4 ? params.fifths ?? rng.int(level >= 5 ? -4 : -3, level >= 5 ? 4 : 3) : 0;
  const ranges: Record<'treble' | 'bass', [number, number][]> = {
    treble: [[60, 67], [60, 67], [60, 72], [55, 81], [57, 84], [55, 86]],
    bass: [[48, 55], [48, 55], [48, 60], [40, 64], [40, 64], [38, 67]],
  };
  const [lo, hi] = ranges[clef][clamp(level, 1, 5)];
  const pool: Pitch[] = [];
  for (let o = 1; o <= 6; o++) for (const l of LETTERS) {
    const p = diatonicPitchInKey(l as Letter, o, fifths);
    if (midi(p) >= lo && midi(p) <= hi) pool.push(p);
  }
  const count = level >= 5 ? 6 : level >= 3 ? 5 : 4;
  const notes: Pitch[] = [];
  while (notes.length < count) {
    const p = rng.pick(pool);
    if (notes.length && midi(notes[notes.length - 1]) === midi(p)) continue;
    notes.push(p);
  }
  return {
    id: itemId('geo', rng), type: 'keyboard-geography', level,
    prompt: 'Find and play these notes in order, keeping your eyes on the page.',
    detail: 'Locate each key by touch — the groups of two and three black keys — and by its distance from middle C. Name each note as you play it.',
    notation: { fifths, free: true, staves: [{ clef, measures: [{ notes: notes.map((p) => ({ keys: [p], ticks: 48 })) }] }] },
    input: selfInput([
      { id: 'clean', label: 'Found every note without looking down' },
      { id: 'slips', label: 'Found them all, but glanced down' },
      { id: 'stopped', label: 'Missed one or more' },
    ], { label: 'Listen to check (after playing)', events: notes.map((p, i) => ({ t: i * 0.8, midi: [midi(p)], d: 0.7 })) }),
    explanation: `Landmarks: middle C sits just left of the two black keys nearest the centre; every C is left of a two-black-key group and every F left of a three-black-key group. ${fifths ? 'Remember the key signature applies to every note with that letter.' : ''}`.trim(),
    timed: false, needsAudio: false, needsSinging: false,
  };
}

// ---------- Scale fingering ----------

/** Standard one-octave major-scale fingerings (ascending), right and left hand. */
export const SCALE_FINGERING: Record<string, { rh: number[]; lh: number[] }> = {
  C: { rh: [1, 2, 3, 1, 2, 3, 4, 5], lh: [5, 4, 3, 2, 1, 3, 2, 1] },
  G: { rh: [1, 2, 3, 1, 2, 3, 4, 5], lh: [5, 4, 3, 2, 1, 3, 2, 1] },
  D: { rh: [1, 2, 3, 1, 2, 3, 4, 5], lh: [5, 4, 3, 2, 1, 3, 2, 1] },
  A: { rh: [1, 2, 3, 1, 2, 3, 4, 5], lh: [5, 4, 3, 2, 1, 3, 2, 1] },
  E: { rh: [1, 2, 3, 1, 2, 3, 4, 5], lh: [5, 4, 3, 2, 1, 3, 2, 1] },
  B: { rh: [1, 2, 3, 1, 2, 3, 4, 5], lh: [4, 3, 2, 1, 4, 3, 2, 1] },
  F: { rh: [1, 2, 3, 4, 1, 2, 3, 4], lh: [5, 4, 3, 2, 1, 3, 2, 1] },
  'B♭': { rh: [2, 1, 2, 3, 1, 2, 3, 4], lh: [3, 2, 1, 4, 3, 2, 1, 3] },
  'E♭': { rh: [3, 1, 2, 3, 4, 1, 2, 3], lh: [3, 2, 1, 4, 3, 2, 1, 3] },
  'A♭': { rh: [3, 4, 1, 2, 3, 1, 2, 3], lh: [3, 2, 1, 4, 3, 2, 1, 3] },
  'D♭': { rh: [2, 3, 1, 2, 3, 4, 1, 2], lh: [3, 2, 1, 4, 3, 2, 1, 3] },
};

const SCALE_KEYS: Record<number, number[]> = { 1: [0, 1, -1], 2: [0, 1, -1, 2], 3: [0, 1, 2, 3, 4, -1, -2], 4: [0, 1, 2, 3, 4, -1, -2], 5: [0, 1, 2, 3, 4, 5, -1, -2, -3, -4, -5] };

export function genPianoScale(level: number, params: ExerciseParams, rng: Rng): ExerciseItem {
  const lvl = clamp(level, 1, 5);
  const fifths = params.fifths !== undefined && Math.abs(params.fifths) <= 5 ? params.fifths : rng.pick(SCALE_KEYS[lvl]);
  const key = keyFromFifths(fifths, 'major');
  const name = pcName(key.tonic);
  const fing = SCALE_FINGERING[name];
  const hand: 'rh' | 'lh' | 'both' = lvl === 1 ? 'rh' : lvl === 2 ? 'lh' : lvl === 3 ? rng.pick(['rh', 'lh'] as const) : 'both';
  const up = (octave: number) => buildScale({ ...key.tonic, octave }, 'major');
  const rhOct = 4, lhOct = letterIndex(key.tonic.letter) >= 4 ? 2 : 3;
  const staffOf = (notes: Pitch[], fingers: number[]): NMeasure[] => [{ notes: notes.map((p, i) => ({ keys: [p], ticks: 12, lyric: String(fingers[i]) })) }];
  const staves = [];
  if (hand !== 'lh') staves.push({ clef: 'treble' as const, measures: staffOf(up(rhOct), fing.rh) });
  if (hand !== 'rh') staves.push({ clef: 'bass' as const, measures: staffOf(up(lhOct), fing.lh) });
  const handName = hand === 'rh' ? 'right hand' : hand === 'lh' ? 'left hand' : 'hands together';
  const notes = [...(hand !== 'lh' ? [up(rhOct)] : []), ...(hand !== 'rh' ? [up(lhOct)] : [])];
  const asc = notes[0].map((_, i) => notes.map((n) => midi(n[i])));
  const seq = [...asc, ...asc.slice(0, -1).reverse()];
  return {
    id: itemId('scale', rng), type: 'piano-scale', level,
    prompt: `Play the ${name} major scale, ${handName}, one octave up and back down.`,
    detail: 'Use the fingering shown (1 = thumb). Coming down, use the same fingers in reverse. Slowly and evenly — fingering first, speed later.',
    notation: { fifths, free: true, brace: hand === 'both', staves },
    input: selfInput([
      { id: 'clean', label: 'Even, with the right fingering both ways' },
      { id: 'slips', label: 'Right notes, fingering slipped once or twice' },
      { id: 'stopped', label: 'Wrong notes or wrong fingering' },
    ], { label: 'Listen to check (after playing)', events: seq.map((m, i) => ({ t: i * 0.5, midi: m, d: 0.45 })) }),
    explanation: 'The thumb passes under (or the hand crosses over the thumb) so the hand never runs out of fingers. Most hymn melodies use these same hand shapes, so secure scale fingering means fewer fingering decisions at sight.',
    timed: false, needsAudio: false, needsSinging: false,
  };
}

// ---------- Hymns from your hymnal ----------

const STEPS_AT_PIANO = [
  { title: 'Survey', text: 'Find it in your hymnal. Name the key and time signature, find the cadences at the ends of the lines, and mark any accidentals or awkward leaps. Then play the soprano line alone.' },
  { title: 'Soprano and bass', text: 'Play the soprano with your right hand and the bass with your left — each hand alone, then together, slowly, for the first stanza.' },
  { title: 'Each hand complete', text: 'Right hand: soprano and alto together. Left hand: tenor and bass together. Practise each hand alone until the chords move smoothly; pencil in any fingering you need.' },
  { title: 'All four parts, line by line', text: 'Play all four parts one line at a time, slowly. Repeat any line with a slip twice, then move on.' },
  { title: 'Read ahead', text: 'Play all four parts straight through at a slow, steady tempo without stopping. Keep your eyes a beat ahead; drop the alto or tenor rather than stop.' },
  { title: 'Accompany', text: 'Play it as you would for singing: an introduction (the last line), then two stanzas at a singable tempo with a short breath between them. Sing the melody while you play if you can.' },
  { title: 'Weekly challenge', text: `Open your hymnal to a hymn you have never played — not this week's. Take one minute to scan it (key, meter, cadences, tricky spots), then play one stanza, all four parts, straight through at a steady singing tempo without stopping. No practice run first. Rate it honestly — this is your weekly challenge result.` },
  { title: 'Sight-read an unfamiliar hymn', text: `You have marked this week's step as mastered, so read new music instead. Open your hymnal to a hymn you have never played (keep a bookmark and work through it in order). Scan it for one minute, play one stanza straight through at a steady tempo, then play it once more after fixing the spot that stopped you.` },
];

/** Steps that are read at sight: the weekly challenge and the unfamiliar-hymn replacement for a mastered step. */
export const UNFAMILIAR_STEPS = [6, 7];

const STEPS_AWAY = [
  'Name the key, time signature and poetic meter, and find the cadence at the end of each line.',
  'Audiate the soprano line while following the bass with your eyes.',
  'Finger the soprano on a tabletop at a steady tempo, using the fingering you would use at the piano.',
  'Name the chord at each cadence (I, IV or V) and what kind of cadence it is.',
  'Tap the rhythm while reading all four parts, keeping your eyes a beat ahead.',
  'Audiate the alto and then the tenor line — the inner parts are the hardest to read at sight.',
  'Run the whole stanza in your head at tempo; play it at your next piano session.',
];

export const HYMN_STEP_TITLES = STEPS_AT_PIANO.map((s) => s.title);

export function genHymnPractice(level: number, params: ExerciseParams, rng: Rng): ExerciseItem {
  const hymn = (params.hymn && hymnById(params.hymn)) || rng.pick(WEEKLY_HYMNS.filter((h) => h.tier <= Math.ceil(clamp(level, 1, 5) / 2)));
  const away = params.variant === 'away';
  const step = params.step !== undefined ? clamp(params.step, 0, away ? 6 : 7) : rng.int(0, 6);
  const unfamiliar = !away && UNFAMILIAR_STEPS.includes(step);
  const own = params.ownHymn?.trim();
  const name = own ? `${own} (from your hymnal)` : hymnTitle(hymn);
  return {
    id: itemId('hymnwk', rng), type: 'hymn-practice', level,
    prompt: away ? `Away from the piano · ${name}` : unfamiliar ? `${STEPS_AT_PIANO[step].title} · a hymn you have never played` : `${STEPS_AT_PIANO[step].title} · ${name}`,
    detail: away
      ? `Open it in your hymnal${own ? '' : ` (or a public-domain score from ${HYMN_SOURCES})`}. ${STEPS_AWAY[step]}`
      : STEPS_AT_PIANO[step].text,
    input: selfInput(unfamiliar ? PLAY_RUBRIC : [
      { id: 'clean', label: 'Done — it felt secure' },
      { id: 'slips', label: 'Done, but it needs more work' },
      { id: 'stopped', label: 'Could not finish this step' },
    ]),
    explanation: unfamiliar
      ? 'A first reading is meant to be imperfect; what counts is keeping the beat and the harmony going. Drop the alto or tenor rather than stop, and note in the observations what stopped you.'
      : `${own ? '' : `${hymn.meter}. `}Tackle the hardest line first next time, and keep a steady beat even when slow — hymn playing is about leading the singing, not perfection.`,
    timed: false, needsAudio: false, needsSinging: false,
  };
}

/** Monthly assessment: a hymn you have not practised, read at sight from your hymnal. */
export function genHymnSight(level: number, params: ExerciseParams, rng: Rng): ExerciseItem {
  const hymn = (params.hymn && hymnById(params.hymn)) || rng.pick(MONTHLY_HYMNS);
  return {
    id: itemId('hymnsight', rng), type: 'hymn-sight', level,
    prompt: `Unfamiliar hymn · ${hymnTitle(hymn)}`,
    detail: `Find it in your hymnal (or ${HYMN_SOURCES}) only once you are at the piano. If you already know it, choose any hymn in your hymnal you have never played instead. Take one minute to scan it — key, meter, cadences, tricky spots — then play one stanza, all four parts, straight through at a steady tempo. No practice run first.`,
    input: selfInput(PLAY_RUBRIC),
    explanation: `${hymn.meter}. A first reading is meant to be imperfect; what counts is keeping the beat and the harmony going. Note which spots stopped you in the observations — they become next month's practice.`,
    timed: false, needsAudio: false, needsSinging: false,
  };
}
