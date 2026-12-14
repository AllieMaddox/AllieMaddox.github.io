import type { Rng } from '../lib/rng';
import { type Pitch, LETTERS, fromDiatonicIndex, pcName, diatonicIndex, midi, letterIndex } from '../lib/music/pitch';
import { intervalBetween, intervalName, intervalShort, numberName, transpose, parseInterval, explainInterval } from '../lib/music/intervals';
import { keyFromFifths, keyName, keyAccidental, relativeKey, parallelKey, fifthsOf, closelyRelatedKeys, type Key, type Mode } from '../lib/music/keys';
import { buildScale, type ScaleType, SCALE_LABEL, stepPattern, DEGREE_NAMES, SOLFEGE_MAJOR } from '../lib/music/scales';
import { buildChord, invert, CHORD_LABEL, type ChordQuality, diatonicChord, INVERSION_LABEL, TRIAD_FIGURES, SEVENTH_FIGURES, isSeventh, chordName } from '../lib/music/chords';
import type { Choice, ExerciseItem, ExerciseParams, NotationSpec } from './types';
import { clamp, clefFor, freeSpec, itemId, shuffleChoices } from './common';

const lbl = (s: string): Choice => ({ id: s, label: s });

export function genIntervalWritten(level: number, params: ExerciseParams, rng: Rng): ExerciseItem {
  const harmonic = params.harmonic ?? (level >= 3 ? rng.chance(0.5) : false);
  let lo: Pitch, hi: Pitch;
  const clefChoice = params.clef === 'bass' || (level >= 5 && rng.chance(0.4)) ? 'bass' : 'treble';
  const base = clefChoice === 'bass' ? 2 * 7 + 3 : 4 * 7 + 0; // F2 / C4 region
  if (level <= 1) {
    const i = rng.int(base + 1, base + 6);
    lo = fromDiatonicIndex(i);
    hi = fromDiatonicIndex(i + rng.int(1, 7));
  } else if (level === 2) {
    const fifths = rng.int(-2, 2);
    const key = keyFromFifths(fifths, 'major');
    const tonicIdx = base + letterIndex(key.tonic.letter);
    lo = { ...fromDiatonicIndex(tonicIdx), acc: key.tonic.acc };
    const sc = buildScale(lo, 'major');
    hi = rng.pick(sc.slice(1));
  } else if (level === 3) {
    const fifths = rng.int(-3, 3);
    const i = rng.int(base, base + 6);
    const loL = fromDiatonicIndex(i);
    lo = { ...loL, acc: keyAccidental(loL.letter, fifths) };
    const hL = fromDiatonicIndex(i + rng.int(1, 7));
    hi = { ...hL, acc: keyAccidental(hL.letter, fifths) };
  } else {
    const pool = ['m2', 'M2', 'm3', 'M3', 'P4', 'A4', 'd5', 'P5', 'm6', 'M6', 'm7', 'M7', 'P8', 'A2', 'd7', 'A5', 'd4', 'A6'];
    if (level >= 5) pool.push('M9', 'm10', 'M10', 'P11', 'P12', 'm9');
    let res: Pitch | null = null;
    let tries = 0;
    do {
      lo = { ...fromDiatonicIndex(rng.int(base, base + 6)), acc: rng.pick([-1, 0, 0, 1]) };
      res = transpose(lo, parseInterval(rng.pick(pool)));
      tries++;
    } while ((!res || Math.abs(res.acc) > 1) && tries < 50);
    hi = res ?? { ...lo, octave: lo.octave + 1 };
  }
  const iv = intervalBetween(lo, hi);
  const numberOnly = level <= 1;
  let correct: Choice, distract: Choice[];
  if (numberOnly) {
    correct = lbl(numberName(iv.number));
    distract = [2, 3, 4, 5, 6, 7, 8].filter((n) => n !== iv.number).map((n) => lbl(numberName(n)));
  } else {
    correct = { id: intervalShort(iv), label: intervalName(iv) };
    const alts = ['P', 'M', 'm', 'A', 'd'].map((q) => `${q}${iv.number}`)
      .concat([`M${iv.number + 1}`, `m${iv.number - 1}`, `P${iv.number + 1}`, `P${iv.number - 1}`]);
    distract = alts.filter((s) => s !== intervalShort(iv)).flatMap((s) => {
      try { const p = parseInterval(s); if (p.number < 1) return []; void intervalName(p); return [{ id: s, label: intervalName(p) }]; } catch { return []; }
    }).filter((c) => {
      const p = parseInterval(c.id);
      const perfectType = [1, 4, 5, 8].includes(((p.number - 1) % 7) + 1);
      return perfectType ? ['P', 'A', 'd'].includes(p.quality) : ['M', 'm', 'A', 'd'].includes(p.quality);
    });
  }
  const notes = harmonic ? [{ keys: [lo, hi] }] : [{ keys: [lo] }, { keys: [hi] }];
  return {
    id: itemId('ivw', rng), type: 'interval-written', level,
    prompt: numberOnly ? 'What is the interval number (size)?' : 'Identify the interval (quality and size).',
    notation: freeSpec(clefChoice, notes),
    input: { kind: 'choice', choices: shuffleChoices(rng, correct, distract), answer: correct.id },
    explanation: explainInterval(lo, hi) + (level >= 2 && iv.number <= 8 ? ' Shortcut: if the top note is in the major scale of the bottom note, the interval is major (2, 3, 6, 7) or perfect (1, 4, 5, 8).' : ''),
    timed: true, needsAudio: false, needsSinging: false,
  };
}

function scaleForLevel(level: number, rng: Rng, params: ExerciseParams): { tonic: Pitch; type: ScaleType; fifths: number } {
  const types: ScaleType[] = level <= 2 ? ['major'] : level === 3 ? ['major', 'natural-minor'] : ['major', 'natural-minor', 'harmonic-minor', 'melodic-minor'];
  const minorTypes = types.filter((t) => t !== 'major');
  const type: ScaleType = params.mode === 'major' ? 'major' : params.mode === 'minor' ? rng.pick(minorTypes.length ? minorTypes : (['natural-minor'] as ScaleType[])) : rng.pick(types);
  const maxF = [2, 2, 4, 5, 5, 7][clamp(level, 1, 5)];
  const mode: Mode = type === 'major' ? 'major' : 'minor';
  const fifths = params.fifths ?? rng.int(-maxF, maxF);
  const key = keyFromFifths(fifths, mode);
  return { tonic: { ...key.tonic, octave: letterIndex(key.tonic.letter) >= 5 ? 3 : 4 }, type, fifths };
}

export function genScaleBuild(level: number, params: ExerciseParams, rng: Rng): ExerciseItem {
  const { tonic, type } = scaleForLevel(level, rng, params);
  const sc = buildScale(tonic, type).slice(0, 7);
  const name = `${pcName(tonic)} ${SCALE_LABEL[type]}`;
  return {
    id: itemId('scb', rng), type: 'scale-build', level,
    prompt: `Spell the ${name} scale.`,
    detail: 'Each letter appears once. Choose the accidental for each degree.',
    input: { kind: 'accidentals', letters: sc.map((p) => p.letter), answer: sc.map((p) => p.acc), given: [0], maxAcc: level >= 5 ? 2 : 1, labels: ['1', '2', '3', '4', '5', '6', '7'] },
    explanation: `${name}: ${sc.map(pcName).join(' – ')}. Pattern: ${stepPattern(type).join(' ')} (W = whole step, H = half step${type === 'harmonic-minor' ? ', A2 = augmented second' : ''}).`,
    timed: false, needsAudio: false, needsSinging: false,
  };
}

export function genScaleId(level: number, params: ExerciseParams, rng: Rng): ExerciseItem {
  const { tonic, type } = scaleForLevel(Math.max(level, 3), rng, params);
  const sc = buildScale(tonic, type);
  const correct: Choice = { id: `${pcName(tonic)}|${type}`, label: `${pcName(tonic)} ${SCALE_LABEL[type]}` };
  const distract: Choice[] = (['major', 'natural-minor', 'harmonic-minor', 'melodic-minor'] as ScaleType[]).filter((t) => t !== type).map((t) => ({ id: `${pcName(tonic)}|${t}`, label: `${pcName(tonic)} ${SCALE_LABEL[t]}` }));
  return {
    id: itemId('sci', rng), type: 'scale-id', level,
    prompt: 'Which scale is this?',
    notation: freeSpec(clefFor(sc), sc.map((p) => ({ keys: [p], ticks: 12 }))),
    input: { kind: 'choice', choices: shuffleChoices(rng, correct, distract), answer: correct.id },
    explanation: `Check degrees 3, 6 and 7 against the major scale. ${correct.label}: ${sc.map(pcName).join(' ')} — pattern ${stepPattern(type).join(' ')}.`,
    timed: false, needsAudio: false, needsSinging: false,
  };
}

export function genDegreeName(level: number, params: ExerciseParams, rng: Rng): ExerciseItem {
  const maxF = [1, 1, 3, 7, 5, 7][clamp(level, 1, 5)];
  const mode: Mode = level >= 4 && rng.chance(0.5) ? 'minor' : 'major';
  const fifths = params.fifths ?? rng.int(-maxF, maxF);
  const key = keyFromFifths(fifths, mode);
  const sc = buildScale({ ...key.tonic, octave: 4 }, mode === 'major' ? 'major' : 'natural-minor');
  const deg = rng.int(1, 7);
  const q = rng.pick(['note-of', 'name-of', 'solfege']);
  const note = pcName(sc[deg - 1]);
  const minorNames = ['tonic', 'supertonic', 'mediant', 'subdominant', 'dominant', 'submediant', 'subtonic'];
  const names = mode === 'major' ? DEGREE_NAMES : minorNames;
  if (q === 'note-of') {
    const correct = lbl(note);
    const distract = sc.filter((_, i) => i !== deg - 1).map((p) => lbl(pcName(p)));
    return {
      id: itemId('deg', rng), type: 'degree-name', level,
      prompt: `In ${keyName(key)}, which note is the ${names[deg - 1]} (scale degree ${deg})?`,
      input: { kind: 'choice', choices: shuffleChoices(rng, correct, distract), answer: correct.id },
      explanation: `${keyName(key)}: ${sc.slice(0, 7).map((p, i) => `${i + 1}=${pcName(p)}`).join(', ')}. The ${names[deg - 1]} is ${note}.${mode === 'minor' && deg === 7 ? ' In harmonic minor this degree is raised a half step and becomes the leading tone.' : ''}`,
      timed: true, needsAudio: false, needsSinging: false,
    };
  }
  if (q === 'name-of') {
    const correct = lbl(names[deg - 1]);
    const distract = names.filter((_, i) => i !== deg - 1).map(lbl);
    return {
      id: itemId('deg', rng), type: 'degree-name', level,
      prompt: `In ${keyName(key)}, ${note} is which scale degree?`,
      input: { kind: 'choice', choices: shuffleChoices(rng, correct, distract), answer: correct.id },
      explanation: `Count up from the tonic ${pcName(key.tonic)}: ${note} is degree ${deg}, the ${names[deg - 1]}.`,
      timed: true, needsAudio: false, needsSinging: false,
    };
  }
  const syl = mode === 'major' ? SOLFEGE_MAJOR : ['do', 're', 'me', 'fa', 'sol', 'le', 'te'];
  const correct = lbl(syl[deg - 1]);
  const distract = ['do', 're', 'mi', 'me', 'fa', 'sol', 'la', 'le', 'ti', 'te'].filter((s) => s !== syl[deg - 1]).map(lbl);
  return {
    id: itemId('deg', rng), type: 'degree-name', level,
    prompt: `In ${keyName(key)} (movable do${mode === 'minor' ? ', do-based minor' : ''}), what syllable is ${note}?`,
    input: { kind: 'choice', choices: shuffleChoices(rng, correct, distract), answer: correct.id },
    explanation: `${note} is degree ${deg} in ${keyName(key)}, sung as “${syl[deg - 1]}”. ${mode === 'minor' ? 'Do-based minor lowers mi, la and ti to me, le, te.' : 'Movable do: the tonic is always do.'}`,
    timed: true, needsAudio: false, needsSinging: false,
  };
}

export function genCircle(level: number, _params: ExerciseParams, rng: Rng): ExerciseItem {
  void _params;
  const maxF = [2, 2, 4, 7, 7, 7][clamp(level, 1, 5)];
  const f = rng.int(-maxF, maxF);
  const maj = keyFromFifths(f, 'major');
  const kinds = ['count', 'from-count', 'relative', 'neighbor'];
  if (level >= 3) kinds.push('parallel');
  if (level >= 4) kinds.push('related');
  const kind = rng.pick(kinds);
  const accWord = (n: number) => (n === 0 ? 'no sharps or flats' : `${Math.abs(n)} ${n > 0 ? 'sharp' : 'flat'}${Math.abs(n) > 1 ? 's' : ''}`);
  let prompt: string, correct: Choice, distract: Choice[], why: string;
  switch (kind) {
    case 'count':
      prompt = `How many sharps or flats does ${keyName(maj)} have?`;
      correct = lbl(accWord(f));
      distract = [f - 1, f + 1, -f, f + 2, f - 2].filter((x) => x >= -7 && x <= 7 && x !== f).map((x) => lbl(accWord(x)));
      why = `${keyName(maj)} is ${Math.abs(f)} step${Math.abs(f) === 1 ? '' : 's'} ${f >= 0 ? 'clockwise (sharp side)' : 'counter-clockwise (flat side)'} from C on the circle of fifths: ${accWord(f)}.`;
      break;
    case 'from-count':
      prompt = `Which major key has ${accWord(f)}?`;
      correct = lbl(keyName(maj));
      distract = [f - 1, f + 1, -f, f + 2].filter((x) => x >= -7 && x <= 7 && x !== f).map((x) => lbl(keyName(keyFromFifths(x, 'major'))));
      why = `Sharps add clockwise from C (G, D, A, E, B, F♯, C♯); flats add counter-clockwise (F, B♭, E♭, A♭, D♭, G♭, C♭). ${accWord(f)} = ${keyName(maj)}.`;
      break;
    case 'relative': {
      const rel = relativeKey(maj);
      prompt = `What is the relative minor of ${keyName(maj)}?`;
      correct = lbl(keyName(rel));
      distract = [keyName(parallelKey(maj)), keyName(keyFromFifths(clamp(f + 1, -7, 7), 'minor')), keyName(keyFromFifths(clamp(f - 1, -7, 7), 'minor'))].map(lbl);
      why = `The relative minor shares the key signature and starts on la (scale degree 6), a minor 3rd below do: ${keyName(rel)}.`;
      break;
    }
    case 'parallel': {
      const par = parallelKey(maj);
      let pf: number;
      try { pf = fifthsOf(par); } catch { return genCircle(level, _params, rng); }
      prompt = `How many sharps or flats does ${keyName(par)} (the parallel minor of ${keyName(maj)}) have?`;
      correct = lbl(accWord(pf));
      distract = [pf - 1, pf + 1, f, pf + 3].filter((x) => x >= -7 && x <= 7 && x !== pf).map((x) => lbl(accWord(x)));
      why = `Parallel keys share a tonic. The minor key has three more flats (or three fewer sharps) than its parallel major: ${accWord(f)} → ${accWord(pf)}.`;
      break;
    }
    case 'related': {
      const rel = closelyRelatedKeys(maj);
      const ans = rng.pick(rel);
      prompt = `Which key is closely related to ${keyName(maj)}?`;
      correct = lbl(keyName(ans));
      distract = [f + 3, f - 3, f + 4].filter((x) => x >= -7 && x <= 7).map((x) => lbl(keyName(keyFromFifths(x, rng.pick(['major', 'minor'] as const)))));
      why = `Closely related keys differ by at most one accidental: ${rel.map(keyName).join(', ')}.`;
      break;
    }
    default: {
      const dir = rng.chance(0.5) ? 1 : -1;
      const nf = clamp(f + dir, -7, 7);
      if (nf === f) return genCircle(level, _params, rng);
      prompt = `Moving one step ${dir > 0 ? 'clockwise (up a 5th)' : 'counter-clockwise (down a 5th)'} from ${keyName(maj)} on the circle of fifths gives…`;
      correct = lbl(keyName(keyFromFifths(nf, 'major')));
      distract = [f - dir, f + 2 * dir, f].filter((x) => x >= -7 && x <= 7).map((x) => lbl(keyName(keyFromFifths(x, 'major'))));
      why = `Each clockwise step goes up a perfect 5th and adds a sharp (or removes a flat). ${keyName(maj)} → ${correct.label}.`;
    }
  }
  return {
    id: itemId('circ', rng), type: 'circle', level, prompt,
    input: { kind: 'choice', choices: shuffleChoices(rng, correct, distract), answer: correct.id },
    explanation: why, timed: true, needsAudio: false, needsSinging: false,
  };
}

function chordQualityPool(level: number): ChordQuality[] {
  if (level <= 1) return ['major', 'minor'];
  if (level === 2) return ['major', 'minor', 'diminished'];
  if (level === 3) return ['major', 'minor', 'diminished', 'augmented'];
  if (level === 4) return ['major', 'minor', 'diminished', 'augmented', 'dominant7', 'major7', 'minor7'];
  return ['major', 'minor', 'diminished', 'augmented', 'dominant7', 'major7', 'minor7', 'half-diminished7', 'diminished7'];
}

function randomRoot(level: number, rng: Rng): Pitch {
  const letter = rng.pick(LETTERS);
  const acc = level >= 2 ? rng.pick([-1, 0, 0, 1]) : 0;
  return { letter, acc, octave: letterIndex(letter) >= 4 ? 3 : 4 };
}

export function genChordId(level: number, _params: ExerciseParams, rng: Rng): ExerciseItem {
  void _params;
  const pool = chordQualityPool(level);
  let q = rng.pick(pool);
  let root = randomRoot(level, rng);
  let chord: Pitch[] = [];
  for (let i = 0; i < 30; i++) {
    try { chord = buildChord(root, q); if (chord.every((p) => Math.abs(p.acc) <= 1) || level >= 5) break; } catch { /* retry */ }
    root = randomRoot(level, rng); q = rng.pick(pool);
  }
  const inv = level >= 4 && rng.chance(0.5) ? rng.int(1, isSeventh(q) ? 3 : 2) : 0;
  const shown = invert(chord, inv);
  const withInv = level >= 4;
  const id = (r: string, qq: ChordQuality, i: number) => `${r}|${qq}${withInv ? `|${i}` : ''}`;
  const label = (r: string, qq: ChordQuality, i: number) => `${r} ${CHORD_LABEL[qq]}${withInv ? `, ${INVERSION_LABEL[i]}` : ''}`;
  const rn = pcName(root);
  const correct: Choice = { id: id(rn, q, inv), label: label(rn, q, inv) };
  const distract: Choice[] = [];
  for (const qq of pool) if (qq !== q) distract.push({ id: id(rn, qq, inv), label: label(rn, qq, inv) });
  if (withInv) for (let i = 0; i <= (isSeventh(q) ? 3 : 2); i++) if (i !== inv) distract.push({ id: id(rn, q, i), label: label(rn, q, i) });
  // A common error: naming the bass note as the root
  if (inv > 0) { const b = pcName(shown[0]); distract.push({ id: id(b, q, 0), label: label(b, q, 0) }); }
  return {
    id: itemId('chid', rng), type: 'chord-id', level,
    prompt: withInv ? 'Identify the chord: root, quality and inversion.' : 'Identify the chord: root and quality.',
    notation: freeSpec(clefFor(shown), [{ keys: shown }]),
    input: { kind: 'choice', choices: shuffleChoices(rng, correct, distract), answer: correct.id },
    explanation: `Stack the notes in thirds to find the root: ${chord.map(pcName).join('–')}. Root ${rn}; ${CHORD_LABEL[q]} (${q === 'major' ? 'M3 + m3' : q === 'minor' ? 'm3 + M3' : q === 'diminished' ? 'm3 + m3' : q === 'augmented' ? 'M3 + M3' : 'triad plus a 7th above the root'}).${inv ? ` The lowest note is ${pcName(shown[0])}, so it is in ${INVERSION_LABEL[inv]}.` : ''}`,
    timed: true, needsAudio: false, needsSinging: false,
  };
}

export function genChordBuild(level: number, _params: ExerciseParams, rng: Rng): ExerciseItem {
  void _params;
  const pool = chordQualityPool(level);
  let q = rng.pick(pool), root = randomRoot(level, rng), chord: Pitch[] = [];
  for (let i = 0; i < 30; i++) {
    try { chord = buildChord(root, q); if (chord.every((p) => Math.abs(p.acc) <= (level >= 5 ? 2 : 1))) break; } catch { /* retry */ }
    root = randomRoot(level, rng); q = rng.pick(pool);
  }
  return {
    id: itemId('chb', rng), type: 'chord-build', level,
    prompt: `Spell a${/^[AEF]/.test(pcName(root)) ? 'n' : ''} ${chordName(root, q)} chord (root position).`,
    detail: 'The letters are stacked in thirds. Choose the accidental for each chord tone.',
    input: { kind: 'accidentals', letters: chord.map((p) => p.letter), answer: chord.map((p) => p.acc), given: [0], maxAcc: level >= 5 ? 2 : 1, labels: ['Root', '3rd', '5th', '7th'] },
    explanation: `${chordName(root, q)}: ${chord.map(pcName).join(' – ')}.`,
    timed: false, needsAudio: false, needsSinging: false,
  };
}

function chordInKey(key: Key, degree: number, seventh: boolean, inversion: number): { tones: Pitch[]; numeral: string; quality: ChordQuality } {
  const c = diatonicChord(key, degree, seventh);
  const rootOct = letterIndex(c.root.letter) >= 5 ? 3 : 4;
  const tones = buildChord({ ...c.root, octave: rootOct }, c.quality);
  return { tones: invert(tones, inversion), numeral: c.numeral, quality: c.quality };
}

export function genRoman(level: number, params: ExerciseParams, rng: Rng): ExerciseItem {
  const mode: Mode = level >= 3 && rng.chance(0.5) ? 'minor' : 'major';
  const maxF = [1, 1, 3, 3, 4, 5][clamp(level, 1, 5)];
  const fifths = params.fifths ?? rng.int(-maxF, maxF);
  const key = keyFromFifths(fifths, mode);
  const degrees = level <= 1 ? [1, 4, 5] : [1, 2, 3, 4, 5, 6, 7];
  const deg = rng.pick(degrees);
  const seventh = level >= 5 && [2, 5, 7].includes(deg) && rng.chance(0.6);
  const inv = level >= 4 && rng.chance(0.6) ? rng.int(1, seventh ? 3 : 2) : 0;
  const { tones, numeral } = chordInKey(key, deg, seventh, inv);
  const fig = inv ? (seventh ? SEVENTH_FIGURES[inv] : TRIAD_FIGURES[inv]) : '';
  const full = seventh && inv ? numeral.replace('7', '') + fig : numeral + fig;
  const correct = lbl(full);
  const distract: Choice[] = [];
  for (const d of degrees) if (d !== deg) {
    const n = diatonicChord(key, d, seventh).numeral;
    distract.push(lbl(seventh && inv ? n.replace('7', '') + fig : n + fig));
  }
  if (inv) distract.push(lbl(numeral), lbl(numeral + (seventh ? SEVENTH_FIGURES[(inv % 3) + 1] : TRIAD_FIGURES[inv === 1 ? 2 : 1])));
  return {
    id: itemId('rom', rng), type: 'roman', level,
    prompt: `In ${keyName(key)}, what is the Roman numeral${inv ? ' with inversion figure' : ''}?`,
    notation: { fifths, free: true, staves: [{ clef: clefFor(tones), measures: [{ notes: [{ keys: tones, ticks: 48 }] }] }] },
    input: { kind: 'choice', choices: shuffleChoices(rng, correct, distract), answer: correct.id },
    explanation: `The root is ${pcName(diatonicChord(key, deg).root)}, degree ${deg} of ${keyName(key)}. Its quality gives ${numeral} (upper case = major, lower case = minor, ° = diminished).${inv ? ` The bass is not the root, so add the inversion figure ${fig} (${INVERSION_LABEL[inv]}).` : ''}${mode === 'minor' && (deg === 5 || deg === 7) ? ' In minor, V and vii° use the raised leading tone.' : ''}`,
    timed: true, needsAudio: false, needsSinging: false,
  };
}

/** Simple SATB-style progression notation: bass on bass staff, upper triad on treble staff. */
export function progressionSpec(key: Key, numerals: { degree: number; seventh?: boolean; inversion?: number }[]): NotationSpec {
  const fifths = fifthsOf(key);
  const treble: Pitch[][] = [];
  const bass: Pitch[] = [];
  let prevTop: number[] | null = null;
  for (const n of numerals) {
    const c = diatonicChord(key, n.degree, n.seventh);
    const root: Pitch = { ...c.root, octave: 3 };
    const tones = buildChord(root, c.quality);
    const b = invert(tones, n.inversion ?? 0)[0];
    bass.push(b.octave >= 4 || diatonicIndex(b) > diatonicIndex({ letter: 'C', acc: 0, octave: 4 }) ? { ...b, octave: b.octave - 1 } : b);
    // upper voices: closest voicing to previous within C4..G5
    const pcs = tones.map((t) => ({ letter: t.letter, acc: t.acc }));
    const options: Pitch[][] = [];
    for (let inv = 0; inv < 3; inv++) for (const oct of [4, 5]) {
      const st = invert(pcs.slice(0, 3).map((p) => ({ ...p, octave: oct })), inv).map((p) => ({ ...p }));
      // normalize ascending
      for (let i = 1; i < st.length; i++) while (midi(st[i]) <= midi(st[i - 1])) st[i].octave++;
      if (midi(st[0]) >= 60 && midi(st[2]) <= 79) options.push(st);
    }
    let best = options[0];
    if (prevTop) {
      const cost = (o: Pitch[]) => o.reduce((s, p, i) => s + Math.abs(midi(p) - prevTop![i]), 0);
      best = options.sort((a, b2) => cost(a) - cost(b2))[0];
    }
    treble.push(best);
    prevTop = best.map(midi);
  }
  return {
    fifths, free: true, brace: true,
    staves: [
      { clef: 'treble', measures: [{ notes: treble.map((k) => ({ keys: k, ticks: 24 })) }] },
      { clef: 'bass', measures: [{ notes: bass.map((k) => ({ keys: [k], ticks: 24 })) }] },
    ],
  };
}

export function genCadence(level: number, params: ExerciseParams, rng: Rng): ExerciseItem {
  const mode: Mode = level >= 3 && rng.chance(0.4) ? 'minor' : 'major';
  const fifths = params.fifths ?? rng.int(-2, 2);
  const key = keyFromFifths(fifths, mode);
  const kinds = level <= 1 ? ['authentic', 'half'] : level === 2 ? ['authentic', 'half', 'plagal'] : ['authentic', 'half', 'plagal', 'deceptive'];
  const asFunction = level >= 2 && rng.chance(0.3);
  if (asFunction) {
    const deg = rng.pick([1, 2, 4, 5, 6, 7]);
    const fn = deg === 1 || deg === 6 ? 'Tonic' : deg === 2 || deg === 4 ? 'Predominant' : 'Dominant';
    const numeral = diatonicChord(key, deg).numeral;
    return {
      id: itemId('cad', rng), type: 'cadence', level,
      prompt: `In ${keyName(key)}, what harmonic function does ${numeral} usually serve?`,
      input: { kind: 'choice', choices: [lbl('Tonic'), lbl('Predominant'), lbl('Dominant')], answer: fn, columns: 3 },
      explanation: `Functional harmony groups chords by role: tonic (I, vi — rest/home), predominant (ii, IV — moving away), dominant (V, vii° — tension that resolves to tonic). ${numeral} is ${fn.toLowerCase()}.`,
      timed: true, needsAudio: false, needsSinging: false,
    };
  }
  const kind = rng.pick(kinds);
  const pre = rng.pick([2, 4]);
  const prog = kind === 'authentic' ? [pre, 5, 1] : kind === 'half' ? [1, pre, 5] : kind === 'plagal' ? [1, 4, 1] : [pre, 5, 6];
  const spec = progressionSpec(key, prog.map((d) => ({ degree: d })));
  const names: Record<string, string> = { authentic: 'Authentic (V–I)', half: 'Half (ends on V)', plagal: 'Plagal (IV–I)', deceptive: 'Deceptive (V–vi)' };
  const numerals = prog.map((d) => diatonicChord(key, d).numeral).join(' – ');
  return {
    id: itemId('cad', rng), type: 'cadence', level,
    prompt: `This phrase ending is in ${keyName(key)}. Which cadence is it?`,
    notation: spec,
    input: { kind: 'choice', choices: kinds.map((k) => ({ id: k, label: names[k] })), answer: kind },
    explanation: `The chords are ${numerals}. ${names[kind]}: ${kind === 'authentic' ? 'dominant resolving to tonic — the strongest “full stop”.' : kind === 'half' ? 'the phrase pauses on V — a “comma”.' : kind === 'plagal' ? 'IV to I, the “Amen” cadence common in hymns.' : 'V moves to vi instead of I — a surprise that extends the phrase.'}`,
    timed: false, needsAudio: false, needsSinging: false,
  };
}

export function genChromaticHarmony(level: number, params: ExerciseParams, rng: Rng): ExerciseItem {
  const fifths = params.fifths ?? rng.int(-3, 3);
  const key = keyFromFifths(fifths, 'major');
  const targets = level >= 5 ? [2, 3, 4, 5, 6] : [5, 2, 6];
  const t = rng.pick(targets);
  const target = diatonicChord(key, t);
  if (target.quality === 'diminished') return genChromaticHarmony(level, params, rng);
  const targetRoot: Pitch = { ...target.root, octave: 4 };
  const secRoot = transpose(targetRoot, parseInterval('P5'))!;
  const rootPc = { letter: secRoot.letter, acc: secRoot.acc };
  const ask = level >= 4 && rng.chance(0.5) ? 'raised' : 'name';
  const numeral = `V/${target.numeral}`;
  const tones = buildChord({ ...rootPc, octave: 4 }, 'major');
  const diatonic = tones.map((p) => ({ ...p, acc: keyAccidental(p.letter, fifths) }));
  const altered = tones.filter((p, i) => p.acc !== diatonic[i].acc);
  if (ask === 'raised' && altered.length) {
    const alt = altered[0];
    const correct = lbl(pcName(alt));
    const distract = tones.filter((p) => p !== alt).map((p) => lbl(pcName(p))).concat(diatonic.map((p) => lbl(pcName(p))));
    return {
      id: itemId('chr', rng), type: 'chromatic-harmony', level,
      prompt: `${numeral} in ${keyName(key)} contains which chromatic (non-diatonic) note?`,
      input: { kind: 'choice', choices: shuffleChoices(rng, correct, distract), answer: correct.id },
      explanation: `${numeral} is the major chord a perfect 5th above ${pcName(target.root)}: ${tones.map(pcName).join('–')}. ${pcName(alt)} is not in ${keyName(key)}; it acts as a temporary leading tone to ${pcName(target.root)}.`,
      timed: false, needsAudio: false, needsSinging: false,
    };
  }
  const correct = lbl(`${pcName(rootPc)} major`);
  const distract = [pcName(target.root), pcName(diatonic[0]), pcName(transpose(targetRoot, parseInterval('P4'))!)].map((r) => lbl(`${r} major`)).concat([lbl(`${pcName(rootPc)} minor`)]);
  return {
    id: itemId('chr', rng), type: 'chromatic-harmony', level,
    prompt: `In ${keyName(key)}, what chord is ${numeral} (“five of ${target.numeral}”)?`,
    input: { kind: 'choice', choices: shuffleChoices(rng, correct, distract), answer: correct.id },
    explanation: `A secondary dominant is the dominant (V) of a chord other than I. Find the root a perfect 5th above ${pcName(target.root)}: ${pcName(rootPc)}, and make it major: ${tones.map(pcName).join('–')}.`,
    timed: false, needsAudio: false, needsSinging: false,
  };
}

export function genModulation(level: number, params: ExerciseParams, rng: Rng): ExerciseItem {
  const f = params.fifths ?? rng.int(-3, 3);
  const key = keyFromFifths(f, 'major');
  const kind = rng.pick(level >= 4 ? ['accidental', 'pivot', 'related'] : ['accidental', 'related']);
  if (kind === 'accidental') {
    const dir = rng.chance(0.6) ? 1 : -1;
    const newKey = keyFromFifths(f + dir, 'major');
    const sc = buildScale({ ...newKey.tonic, octave: 4 }, 'major');
    const added = sc.find((p) => p.acc !== keyAccidental(p.letter, f))!;
    const correct = lbl(keyName(newKey));
    const distract = [keyFromFifths(f - dir, 'major'), relativeKey(key), keyFromFifths(f + 2 * dir, 'major')].map((k) => lbl(keyName(k)));
    return {
      id: itemId('mod', rng), type: 'modulation', level,
      prompt: `A passage in ${keyName(key)} begins using ${pcName(added)} consistently and cadences on ${pcName(newKey.tonic)}. What is the most likely new key?`,
      input: { kind: 'choice', choices: shuffleChoices(rng, correct, distract), answer: correct.id },
      explanation: `${pcName(added)} is the one note that changes between ${keyName(key)} and ${keyName(newKey)} (${dir > 0 ? 'the dominant key' : 'the subdominant key'}). A new accidental plus a cadence on its tonic signals a modulation. For singers: the new note often becomes the new ti${dir > 0 ? '' : ' or fa'}.`,
      timed: false, needsAudio: false, needsSinging: false,
    };
  }
  if (kind === 'related') {
    const rel = closelyRelatedKeys(key);
    const ans = rng.pick(rel);
    const far = [keyFromFifths(clamp(f + 3, -7, 7), 'major'), keyFromFifths(clamp(f - 3, -7, 7), 'minor'), parallelKey(key)];
    return {
      id: itemId('mod', rng), type: 'modulation', level,
      prompt: `Which of these is a closely related key to ${keyName(key)} (a common modulation target)?`,
      input: { kind: 'choice', choices: shuffleChoices(rng, lbl(keyName(ans)), far.map((k) => lbl(keyName(k))).filter((c) => !rel.some((r) => keyName(r) === c.id))), answer: keyName(ans) },
      explanation: `Closely related keys are within one accidental: ${rel.map(keyName).join(', ')}. ${keyName(parallelKey(key))} shares the tonic but differs by three accidentals.`,
      timed: false, needsAudio: false, needsSinging: false,
    };
  }
  // pivot chord
  const newKey = keyFromFifths(f + 1, 'major');
  const pivots: string[] = [];
  for (let d = 1; d <= 7; d++) {
    const c = diatonicChord(key, d);
    for (let e = 1; e <= 7; e++) {
      const c2 = diatonicChord(newKey, e);
      if (c2.root.letter === c.root.letter && c2.root.acc === c.root.acc && c2.quality === c.quality) pivots.push(`${c.numeral} = ${c2.numeral}`);
    }
  }
  const ans = rng.pick(pivots);
  const wrong = [`V = I`, `iii = ii`, `vii° = vi`, `IV = V`].filter((w) => !pivots.includes(w));
  return {
    id: itemId('mod', rng), type: 'modulation', level,
    prompt: `Modulating from ${keyName(key)} to ${keyName(newKey)}, which could serve as a pivot chord (old key = new key)?`,
    input: { kind: 'choice', choices: rng.shuffle([lbl(ans), ...wrong.slice(0, 3).map(lbl)]), answer: ans },
    explanation: `A pivot chord belongs to both keys. Shared chords here: ${pivots.join('; ')}.`,
    timed: false, needsAudio: false, needsSinging: false,
  };
}

export function genVoiceLeading(level: number, _params: ExerciseParams, rng: Rng): ExerciseItem {
  void _params;
  // Two voices, two notes each. Build a motion type deliberately.
  const kinds = level >= 3 ? ['parallel', 'similar', 'contrary', 'oblique', 'p5', 'p8'] : ['parallel', 'similar', 'contrary', 'oblique'];
  const kind = rng.pick(kinds);
  const lowStart = rng.int(4 * 7 + 0, 4 * 7 + 3); // C4..F4
  const consonant = [2, 4, 5, 7]; // 3rd, 5th, 6th, octave in steps
  let l1 = lowStart, u1 = l1 + rng.pick(consonant);
  let l2 = l1, u2 = u1;
  const step = rng.pick([-2, -1, 1, 2]);
  switch (kind) {
    case 'parallel': u1 = l1 + rng.pick([2, 5]); l2 = l1 + step; u2 = u1 + step; break;
    case 'similar': u1 = l1 + rng.pick([4, 5]); l2 = l1 + step; u2 = u1 + step * 2; break;
    case 'contrary': l2 = l1 - Math.abs(step); u2 = u1 + Math.abs(step); break;
    case 'oblique': l2 = l1; u2 = u1 + step; break;
    case 'p5': u1 = l1 + 4; l2 = l1 + step; u2 = u1 + step; break;
    case 'p8': u1 = l1 + 7; l2 = l1 + step; u2 = u1 + step; break;
  }
  const lo1 = fromDiatonicIndex(l1), up1 = fromDiatonicIndex(u1), lo2 = fromDiatonicIndex(l2), up2 = fromDiatonicIndex(u2);
  // Make perfect intervals truly perfect (avoid B–F diminished 5ths in p5 case)
  const fix = (lo: Pitch, up: Pitch): Pitch => {
    const iv = intervalBetween(lo, up);
    if (iv.number === 5 && iv.quality !== 'P') return { ...up, acc: up.acc + (iv.quality === 'd' ? 1 : -1) };
    return up;
  };
  const U1 = fix(lo1, up1), U2 = fix(lo2, up2);
  const spec: NotationSpec = { fifths: 0, free: true, staves: [{ clef: 'treble', measures: [{ notes: [{ keys: [lo1, U1], ticks: 24 }, { keys: [lo2, U2], ticks: 24 }] }] }] };
  const asParallelQ = level >= 3 && rng.chance(0.5);
  const isPP = kind === 'p5' || kind === 'p8';
  if (asParallelQ) {
    return {
      id: itemId('vl', rng), type: 'voice-leading', level,
      prompt: 'Does this two-voice progression contain parallel perfect 5ths or octaves?',
      notation: spec,
      input: { kind: 'choice', choices: [lbl('Yes'), lbl('No')], answer: isPP ? 'Yes' : 'No', columns: 2 },
      explanation: isPP ? `Both chords form a perfect ${kind === 'p5' ? '5th' : 'octave'} and both voices move in the same direction: parallel ${kind === 'p5' ? '5ths' : 'octaves'}, avoided in traditional part-writing because the voices lose independence.` : 'No consecutive perfect 5ths or octaves occur, so the voices stay independent.',
      timed: false, needsAudio: false, needsSinging: false,
    };
  }
  const motion = kind === 'p5' || kind === 'p8' ? 'parallel' : kind;
  const names: Record<string, string> = { parallel: 'Parallel', similar: 'Similar', contrary: 'Contrary', oblique: 'Oblique' };
  return {
    id: itemId('vl', rng), type: 'voice-leading', level,
    prompt: 'What type of motion do the two voices make?',
    notation: spec,
    input: { kind: 'choice', choices: Object.entries(names).map(([id, label]) => ({ id, label })), answer: motion, columns: 2 },
    explanation: 'Parallel: same direction, same interval. Similar: same direction, interval changes. Contrary: opposite directions. Oblique: one voice holds while the other moves. Contrary and oblique motion keep harmony parts independent — useful to recognise when you learn an alto or tenor line.',
    timed: false, needsAudio: false, needsSinging: false,
  };
}

export { DEGREE_NAMES };
