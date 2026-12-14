import type { Rng } from '../lib/rng';
import { midi, type Pitch } from '../lib/music/pitch';
import { parseInterval, semitones, intervalName } from '../lib/music/intervals';
import { keyFromFifths, keyName, fifthsOf, type Mode, type Key } from '../lib/music/keys';
import { buildChord, invert, CHORD_LABEL, type ChordQuality, INVERSION_LABEL, diatonicChord } from '../lib/music/chords';
import { generateMelody, solfege, degreePitch, type MelodyNote } from '../lib/music/melody';
import { METERS } from '../lib/music/rhythm';
import type { AudioClip, AudioEvent, Choice, ExerciseItem, ExerciseParams } from './types';
import { clamp, itemId, melodyAudio, melodyStaff, solfegeLabels } from './common';
import { progressionSpec } from './gen-theory';

const INTERVAL_SETS: Record<number, string[]> = {
  1: ['P4', 'P5', 'P8'],
  2: ['M2', 'M3', 'P4', 'P5', 'P8'],
  3: ['m2', 'M2', 'm3', 'M3', 'P4', 'P5', 'M6', 'P8'],
  4: ['m2', 'M2', 'm3', 'M3', 'P4', 'P5', 'm6', 'M6', 'm7', 'M7', 'P8'],
  5: ['m2', 'M2', 'm3', 'M3', 'P4', 'A4', 'P5', 'm6', 'M6', 'm7', 'M7', 'P8'],
};

const FUNCTIONAL_HINT: Record<string, string> = {
  m2: 'ti → do (the leading tone resolving up)',
  M2: 'do → re',
  m3: 'la → do, or re → fa',
  M3: 'do → mi',
  P4: 'sol → do (the “amen” lift), or do → fa',
  A4: 'fa → ti (the tritone — tense, wants to resolve)',
  P5: 'do → sol',
  m6: 'mi → high do',
  M6: 'do → la, or sol → high mi',
  m7: 'sol → high fa (the dominant 7th)',
  M7: 'do → ti (a half step short of the octave)',
  P8: 'do → high do',
};

export function intervalSet(level: number): string[] {
  return INTERVAL_SETS[clamp(level, 1, 5)];
}

export function genPitchDiscrimination(level: number, _params: ExerciseParams, rng: Rng): ExerciseItem {
  void _params;
  const cents = [100, 100, 50, 25, 15, 8][clamp(level, 1, 5)];
  const base = rng.int(57, 72);
  const up = rng.chance(0.5);
  const clip: AudioClip = { label: 'Play both tones', events: [{ t: 0, midi: [base], d: 0.9 }, { t: 1.1, midi: [base], d: 0.9 }], cents: [0, up ? cents : -cents] };
  return {
    id: itemId('pd', rng), type: 'pitch-discrimination', level,
    prompt: 'Is the second tone higher or lower than the first?',
    detail: `Difference: ${cents} cents${cents === 100 ? ' (a half step)' : ''}.`,
    audio: [clip], autoplay: true,
    input: { kind: 'choice', choices: [{ id: 'higher', label: 'Higher' }, { id: 'lower', label: 'Lower' }], answer: up ? 'higher' : 'lower', columns: 2 },
    explanation: `The second tone was ${cents} cents ${up ? 'higher' : 'lower'}. Try humming the first tone quietly, then notice whether the second pulls your voice up or down.`,
    timed: true, needsAudio: true, needsSinging: false,
  };
}

export function genIntervalAural(level: number, params: ExerciseParams, rng: Rng): ExerciseItem {
  const set = params.intervals?.length ? params.intervals : intervalSet(level);
  const dirParam = params.direction ?? (level >= 4 ? 'mixed' : 'asc');
  const dir = dirParam === 'mixed' ? rng.pick(['asc', 'desc', 'harmonic'] as const) : dirParam;
  const ivs = set.map(parseInterval);
  const choiceIv = rng.pick(ivs);
  const span = semitones(choiceIv);
  const root = rng.int(53, 79 - span);
  const top = root + span;
  const events: AudioEvent[] = dir === 'harmonic'
    ? [{ t: 0, midi: [root, top], d: 1.6 }]
    : dir === 'asc'
      ? [{ t: 0, midi: [root], d: 0.8 }, { t: 0.85, midi: [top], d: 1.0 }]
      : [{ t: 0, midi: [top], d: 0.8 }, { t: 0.85, midi: [root], d: 1.0 }];
  const id = `${choiceIv.quality}${choiceIv.number}`;
  const choices: Choice[] = set.map((s) => ({ id: s, label: intervalName(parseInterval(s)) }));
  return {
    id: itemId('iva', rng), type: 'interval-aural', level,
    prompt: `Identify the ${dir === 'harmonic' ? 'harmonic (together)' : dir === 'asc' ? 'ascending' : 'descending'} interval.`,
    audio: [{ label: 'Play interval', events }, ...(dir === 'harmonic' ? [{ label: 'Play broken', events: [{ t: 0, midi: [root], d: 0.8 }, { t: 0.85, midi: [top], d: 1.0 }] }] : [])],
    autoplay: true,
    input: { kind: 'choice', choices, answer: id, columns: set.length > 6 ? 3 : 2 },
    explanation: `It was a ${intervalName(choiceIv)} (${span} half steps). Functional anchor: ${FUNCTIONAL_HINT[id] ?? '—'}. ${dir === 'desc' ? 'Descending: imagine the lower note as do and sing up to check.' : ''}`,
    timed: true, needsAudio: true, needsSinging: false,
  };
}

function chordPool(level: number): ChordQuality[] {
  if (level <= 1) return ['major', 'minor'];
  if (level === 2) return ['major', 'minor', 'diminished'];
  if (level <= 4) return ['major', 'minor', 'diminished', 'augmented'];
  return ['major7', 'dominant7', 'minor7', 'half-diminished7', 'diminished7'];
}

export function genChordAural(level: number, _params: ExerciseParams, rng: Rng): ExerciseItem {
  void _params;
  const pool = chordPool(level);
  const q = rng.pick(pool);
  const rootMidi = rng.int(52, 62);
  const rootP: Pitch = { letter: 'C', acc: 0, octave: 4 };
  const tones = buildChord(rootP, q).map((p) => midi(p) - 60 + rootMidi);
  const events: AudioEvent[] = [{ t: 0, midi: tones, d: 1.4 }, ...tones.map((m, i) => ({ t: 1.7 + i * 0.45, midi: [m], d: 0.5 }))];
  const desc: Record<string, string> = {
    major: 'bright and stable (M3 + m3)', minor: 'darker but stable (m3 + M3)', diminished: 'tense and compressed (two minor 3rds)', augmented: 'unsettled, “floating” (two major 3rds)',
    major7: 'lush, dreamy (major triad + M7)', dominant7: 'bluesy tension that wants to resolve (major triad + m7)', minor7: 'mellow, soft (minor triad + m7)', 'half-diminished7': 'yearning, unresolved (dim triad + m7)', diminished7: 'very tense and symmetrical (stacked minor 3rds)',
  };
  return {
    id: itemId('cha', rng), type: 'chord-aural', level,
    prompt: 'What is the chord quality?',
    audio: [{ label: 'Play chord', events }], autoplay: true,
    input: { kind: 'choice', choices: pool.map((p) => ({ id: p, label: CHORD_LABEL[p] })), answer: q, columns: 2 },
    explanation: `It was ${CHORD_LABEL[q]}: ${desc[q]}.`,
    timed: true, needsAudio: true, needsSinging: false,
  };
}

export function genInversionAural(level: number, _params: ExerciseParams, rng: Rng): ExerciseItem {
  void _params;
  const q: ChordQuality = level >= 5 ? rng.pick(['major', 'minor', 'dominant7'] as const) : rng.pick(['major', 'minor'] as const);
  const maxInv = q === 'dominant7' ? 3 : 2;
  const inv = rng.int(0, maxInv);
  const base = buildChord({ letter: 'C', acc: 0, octave: 4 }, q);
  const off = rng.int(-6, 4);
  const tones = invert(base, inv).map((p) => midi(p) + off - 12);
  const events: AudioEvent[] = [{ t: 0, midi: tones, d: 1.4 }, { t: 1.7, midi: [tones[0]], d: 0.9 }];
  const choices = Array.from({ length: maxInv + 1 }, (_, i) => ({ id: String(i), label: INVERSION_LABEL[i] }));
  return {
    id: itemId('inv', rng), type: 'inversion-aural', level,
    prompt: `This ${CHORD_LABEL[q]} chord is in which position? (The bass note is replayed after.)`,
    audio: [{ label: 'Play chord + bass', events }], autoplay: true,
    input: { kind: 'choice', choices, answer: String(inv), columns: 2 },
    explanation: `It was in ${INVERSION_LABEL[inv]}. Sing the bass note, then sing down to the root: in root position the bass IS the root (most stable); in first inversion the bass is the 3rd (lighter, less grounded); in second inversion the bass is the 5th (unstable, often resolving)${maxInv === 3 ? '; in third inversion the bass is the 7th, which resolves down by step' : ''}.`,
    timed: true, needsAudio: true, needsSinging: false,
  };
}

/** I–IV–V(7)–I cadence voiced around a tonic midi note (to establish key). */
export function cadenceEvents(key: Key, tonicMidi: number, start = 0, dur = 0.7): AudioEvent[] {
  const spec = progressionSpec(key, [{ degree: 1 }, { degree: 4 }, { degree: 5 }, { degree: 1 }]);
  const treble = spec.staves[0].measures[0].notes;
  const bass = spec.staves[1].measures[0].notes;
  const tonicRef = midi({ ...key.tonic, octave: 4 });
  const shift = tonicMidi - tonicRef;
  return treble.map((n, i) => ({ t: start + i * dur, midi: [...bass[i].keys, ...n.keys].map((p) => midi(p) + shift), d: dur * 0.95 }));
}

export function genScaleDegreeAural(level: number, params: ExerciseParams, rng: Rng): ExerciseItem {
  const mode: Mode = params.mode === 'minor' || (level >= 4 && rng.chance(0.5)) ? 'minor' : 'major';
  const fifths = params.fifths ?? rng.int(-4, 4);
  const key = keyFromFifths(fifths, mode);
  const pool = level <= 1 ? [0, 2, 4] : level === 2 ? [0, 1, 2, 3, 4] : [0, 1, 2, 3, 4, 5, 6];
  const deg = rng.pick(pool);
  const tonicP: Pitch = { ...key.tonic, octave: 4 };
  const tm = midi(tonicP);
  const tonicMidi = tm > 66 ? tm - 12 : tm;
  const octShift = tonicMidi - tm;
  const target = midi(degreePitch(tonicP, key, deg)) + octShift;
  const events = [...cadenceEvents(key, tonicMidi), { t: 3.6, midi: [target], d: 1.2 }];
  const syl = mode === 'major' ? ['do', 're', 'mi', 'fa', 'sol', 'la', 'ti'] : ['do', 're', 'me', 'fa', 'sol', 'le', 'te'];
  return {
    id: itemId('sda', rng), type: 'scale-degree-aural', level,
    prompt: `After the cadence in ${keyName(key)}, which scale degree is the final note?`,
    audio: [{ label: 'Cadence + note', events }, { label: 'Note only', events: [{ t: 0, midi: [target], d: 1.2 }] }, { label: 'Tonic', events: [{ t: 0, midi: [tonicMidi], d: 1.2 }] }],
    autoplay: true,
    input: { kind: 'choice', choices: pool.map((d) => ({ id: String(d), label: `${d + 1} · ${syl[d]}` })), answer: String(deg), columns: pool.length > 4 ? 3 : 3 },
    explanation: `It was ${deg + 1} (${syl[deg]}). Hear how it relates to do: ${['home, fully at rest', 're: leans down to do or up to mi', `${syl[2]}: the colour of the key (${mode})`, 'fa: tends to fall to mi', 'sol: stable but open, the dominant', `${syl[5]}: tends to fall to sol`, `${syl[6]}: ${mode === 'major' ? 'pulls strongly up to do' : 'te (subtonic) sits a whole step below do'}`][deg]}.`,
    timed: true, needsAudio: true, needsSinging: false,
  };
}

const PROGRESSIONS: Record<number, { mode: Mode; degs: number[]; inv?: number[] }[]> = {
  1: [{ mode: 'major', degs: [1, 4, 5, 1] }, { mode: 'major', degs: [1, 5, 4, 1] }, { mode: 'major', degs: [1, 4, 1, 5] }, { mode: 'major', degs: [1, 5, 1, 4] }],
  2: [{ mode: 'major', degs: [1, 6, 4, 5] }, { mode: 'major', degs: [1, 5, 6, 4] }, { mode: 'major', degs: [1, 6, 5, 1] }, { mode: 'major', degs: [1, 4, 6, 5] }],
  3: [{ mode: 'major', degs: [1, 2, 5, 1] }, { mode: 'major', degs: [1, 6, 2, 5] }, { mode: 'major', degs: [1, 4, 2, 5] }, { mode: 'major', degs: [1, 2, 4, 5] }],
  4: [{ mode: 'minor', degs: [1, 4, 5, 1] }, { mode: 'minor', degs: [1, 6, 4, 5] }, { mode: 'minor', degs: [1, 4, 6, 5] }, { mode: 'minor', degs: [1, 6, 5, 1] }],
  5: [{ mode: 'major', degs: [1, 5, 6, 4], inv: [0, 1, 0, 0] }, { mode: 'major', degs: [1, 4, 5, 6] }, { mode: 'major', degs: [1, 1, 4, 5], inv: [0, 1, 0, 0] }, { mode: 'major', degs: [1, 4, 1, 5], inv: [0, 0, 2, 0] }],
};

export function genProgressionAural(level: number, params: ExerciseParams, rng: Rng): ExerciseItem {
  const pool = PROGRESSIONS[clamp(level, 1, 5)];
  const pick = rng.pick(pool);
  const fifths = params.fifths ?? rng.int(-3, 3);
  const key = keyFromFifths(fifths, pick.mode);
  const label = (p: typeof pick) => p.degs.map((d, i) => {
    const n = diatonicChord(keyFromFifths(0, p.mode), d).numeral;
    const inv = p.inv?.[i] ?? 0;
    return n + (inv === 1 ? '6' : inv === 2 ? '6/4' : '');
  }).join(' – ');
  const spec = progressionSpec(key, pick.degs.map((d, i) => ({ degree: d, inversion: pick.inv?.[i] ?? 0 })));
  const tre = spec.staves[0].measures[0].notes, bas = spec.staves[1].measures[0].notes;
  const events: AudioEvent[] = tre.map((n, i) => ({ t: i * 1.1, midi: [...bas[i].keys, ...n.keys].map(midi), d: 1.0 }));
  const choices = pool.map((p) => ({ id: label(p), label: label(p) }));
  return {
    id: itemId('prg', rng), type: 'progression-aural', level,
    prompt: `Which progression do you hear? (${pick.mode} key)`,
    audio: [{ label: 'Play progression', events }, { label: 'Bass line only', events: bas.map((n, i) => ({ t: i * 1.1, midi: n.keys.map(midi), d: 1.0 })) }],
    autoplay: true,
    input: { kind: 'choice', choices, answer: label(pick), columns: 1 },
    reveal: spec,
    explanation: `It was ${label(pick)} in ${keyName(key)}. Follow the bass line and sing its scale degrees: the bass usually tells you the chord root (except in inversions).`,
    timed: false, needsAudio: true, needsSinging: false,
  };
}

function melodyForEar(level: number, rng: Rng, measures: number, keyMode?: Mode, fifths?: number) {
  const mode: Mode = keyMode ?? (level >= 5 && rng.chance(0.5) ? 'minor' : 'major');
  const key = keyFromFifths(fifths ?? rng.int(-3, 3), mode);
  let m = generateMelody({ key, meter: METERS['4/4'], measures, level: clamp(level, 1, 4), rhythmLevel: 1, range: [57, 76] }, rng);
  for (let i = 0; i < 20 && m.notes.filter((n) => n.pitch).length < measures + 3; i++) {
    m = generateMelody({ key, meter: METERS['4/4'], measures, level: clamp(level, 1, 4), rhythmLevel: 1, range: [57, 76] }, rng);
  }
  return m;
}

export function genMelodicMemory(level: number, _params: ExerciseParams, rng: Rng): ExerciseItem {
  void _params;
  const m = melodyForEar(Math.min(level, 3), rng, level >= 4 ? 4 : 3);
  const attacks = m.notes.filter((n) => n.pitch);
  const notesA = attacks.map((n) => ({ ...n, ticks: 12, tieNext: false }));
  const changeable = notesA.map((_, i) => i).filter((i) => i > 0 && i < notesA.length - 1);
  if (!changeable.length) changeable.push(Math.max(0, notesA.length - 2));
  const differ = level >= 3 ? true : rng.chance(0.5);
  const notesB: MelodyNote[] = notesA.map((n) => ({ ...n }));
  let changed = -1;
  if (differ) {
    changed = rng.pick(changeable);
    const stepSize = level <= 1 ? rng.pick([-2, 2]) : rng.pick([-1, 1]);
    const d = notesA[changed].degree! + stepSize;
    notesB[changed] = { ...notesB[changed], degree: d, pitch: degreePitch(m.tonic, m.key, d) };
  }
  const transposed = level >= 5;
  const shift = transposed ? rng.pick([2, 3, 5]) : 0;
  const a = melodyAudio(notesA, 96);
  const b = melodyAudio(notesB, 96, a[a.length - 1].t + 1.6).map((e) => ({ ...e, midi: e.midi.map((x) => x + shift) }));
  const clip: AudioClip = { label: 'Play both melodies', events: [...a, ...b] };
  if (level >= 3) {
    const choices = notesA.map((_, i) => ({ id: String(i), label: `Note ${i + 1}` }));
    return {
      id: itemId('mm', rng), type: 'melodic-memory', level,
      prompt: `${transposed ? 'The second melody is transposed. ' : ''}One note changed in the second melody. Which one?`,
      audio: [clip], autoplay: true,
      input: { kind: 'choice', choices: choices.filter((c) => changeable.includes(Number(c.id))), answer: String(changed), columns: 4 },
      explanation: `Note ${changed + 1} moved ${notesB[changed].degree! > notesA[changed].degree! ? 'up' : 'down'} (${solfege(notesA[changed].degree!, 0, m.key.mode)} → ${solfege(notesB[changed].degree!, 0, m.key.mode)}). Silently singing along with the first melody gives you something to compare against.`,
      timed: false, needsAudio: true, needsSinging: false,
    };
  }
  return {
    id: itemId('mm', rng), type: 'melodic-memory', level,
    prompt: 'Are the two melodies the same or different?',
    audio: [clip], autoplay: true,
    input: { kind: 'choice', choices: [{ id: 'same', label: 'Same' }, { id: 'different', label: 'Different' }], answer: differ ? 'different' : 'same', columns: 2 },
    explanation: differ ? `They differed at note ${changed + 1}.` : 'They were identical.',
    timed: false, needsAudio: true, needsSinging: false,
  };
}

export function genMelodicDictation(level: number, params: ExerciseParams, rng: Rng): ExerciseItem {
  const count = [4, 4, 5, 6, 7, 8][clamp(level, 1, 5)];
  const mode: Mode = level >= 5 ? rng.pick(['major', 'minor'] as const) : 'major';
  const m = melodyForEar(clamp(level - 1, 1, 4), rng, 3, mode, params.fifths);
  let notes = m.notes.filter((n) => n.pitch && !n.tieNext).map((n) => ({ ...n, ticks: 12 }));
  if (notes.length > count) notes = [...notes.slice(0, count - 2), ...notes.slice(-2)];
  const degs = notes.map((n) => n.degree!);
  const lo = Math.min(...degs, 0) - 1, hi = Math.max(...degs, 7);
  const options: Choice[] = [];
  for (let d = Math.max(lo, -5); d <= Math.min(hi, 9); d++) {
    const s = solfege(d, 0, m.key.mode);
    options.push({ id: String(d), label: d < 0 ? `${s}↓` : d >= 7 ? `${s}↑` : s });
  }
  // raised leading tone in minor is still degree 6; label the chroma via note solfège
  const tonicMidi = midi(m.tonic);
  const cad = cadenceEvents(m.key, tonicMidi > 66 ? tonicMidi - 12 : tonicMidi);
  const mel = melodyAudio(notes, 84, 3.4);
  const labels = solfegeLabels(m, 'do', notes);
  return {
    id: itemId('md', rng), type: 'melodic-dictation', level,
    prompt: `Write the melody in solfège. The first note (${labels[0]}) is given.`,
    detail: `${keyName(m.key)} · ${notes.length} notes · ↓ = below do, ↑ = upper octave`,
    audio: [{ label: 'Cadence + melody', events: [...cad, ...mel] }, { label: 'Melody only', events: melodyAudio(notes, 84) }, { label: 'Slow', events: melodyAudio(notes, 56) }],
    autoplay: true,
    input: { kind: 'sequence', options, answer: degs.map(String), given: 1 },
    reveal: { fifths: fifthsOf(m.key), meter: METERS['4/4'], free: true, staves: [{ clef: 'treble', measures: [{ notes: notes.map((n, i) => ({ keys: [n.pitch!], ticks: 12, lyric: labels[i] })) }] }] },
    explanation: `The melody was ${labels.join(' ')}. Strategy: sing it back first, then find each note by its relationship to do. Steps are easier than leaps — mark the leaps after you’ve placed the steps around them.`,
    timed: false, needsAudio: true, needsSinging: false,
  };
}

/** The melody as performed with one wrong note at `idx`; tied continuations of that note follow it. */
export function withWrongNote(notes: MelodyNote[], idx: number, pitch: Pitch, degree: number): MelodyNote[] {
  const played = notes.map((n) => ({ ...n }));
  played[idx] = { ...played[idx], pitch, degree };
  for (let j = idx; played[j]?.tieNext && played[j + 1]?.pitch; j++) played[j + 1] = { ...played[j + 1], pitch, degree };
  return played;
}

export function genErrorDetection(level: number, params: ExerciseParams, rng: Rng): ExerciseItem {
  const fifths = params.fifths ?? rng.int(-2, 2);
  const key = keyFromFifths(fifths, level >= 4 && rng.chance(0.5) ? 'minor' : 'major');
  const make = () => generateMelody({ key, meter: METERS[params.meter ?? '4/4'], measures: level >= 3 ? 4 : 3, level: clamp(level, 1, 4), range: params.range ?? [57, 76] }, rng);
  let m = make();
  for (let i = 0; i < 20 && m.notes.filter((n) => n.pitch).length < 6; i++) m = make();
  const attacks: number[] = [];
  let tied = false;
  m.notes.forEach((n, i) => { if (n.pitch && !tied) attacks.push(i); tied = !!n.pitch && !!n.tieNext; });
  const errIdx = rng.pick(attacks.slice(1));
  const e = m.notes[errIdx];
  const delta = level <= 2 ? rng.pick([-2, 2]) : rng.pick([-1, 1]);
  const played = withWrongNote(m.notes, errIdx, degreePitch(m.tonic, m.key, e.degree! + delta), e.degree! + delta);
  const bpm = 80;
  const per: number[] = [];
  const choices = attacks.slice(1).map((i) => {
    const n = m.notes[i];
    per[n.measure] = (per[n.measure] ?? 0) + 1;
    return { id: String(i), label: `m.${n.measure + 1} · note ${per[n.measure]}` };
  });
  void per;
  const wrongDeg = played[errIdx].degree!, rightDeg = e.degree!;
  return {
    id: itemId('err', rng), type: 'error-detection', level,
    prompt: 'Follow the score. One note is played incorrectly — which one?',
    notation: { fifths, meter: m.meter, staves: [melodyStaff(m, 'treble')] },
    audio: [{ label: 'Play performance', events: melodyAudio(played, bpm) }],
    autoplay: false,
    input: { kind: 'choice', choices, answer: String(errIdx), columns: 3 },
    explanation: `In measure ${e.measure + 1}, the written ${solfege(rightDeg, 0, key.mode)} was played as ${solfege(wrongDeg, 0, key.mode)} (${delta > 0 ? 'higher' : 'lower'}). Track the score by beat while listening — conductors and section leaders do this constantly.`,
    timed: false, needsAudio: true, needsSinging: false,
  };
}

