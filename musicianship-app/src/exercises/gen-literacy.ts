import type { Rng } from '../lib/rng';
import { type Pitch, type Letter, LETTERS, fromDiatonicIndex, pcName, pcId, diatonicIndex, midi, pitchClass, accidentalSymbol, pitchName } from '../lib/music/pitch';
import { keyFromFifths, keyName, keySignatureLetters, relativeKey, fifthsOf } from '../lib/music/keys';
import { generateMelody } from '../lib/music/melody';
import { METERS, measureTicks } from '../lib/music/rhythm';
import { intervalBetween } from '../lib/music/intervals';
import type { Choice, ExerciseItem, ExerciseParams, NMeasure, Articulation, Repetition } from './types';
import { clamp, freeSpec, itemId, shuffleChoices, melodyStaff, ordinalWord } from './common';

// Staff geometry as diatonic indices: bottom line / top line.
const STAFF = {
  treble: { bottom: 4 * 7 + 2, top: 5 * 7 + 3, lines: 'E G B D F', spaces: 'F A C E' }, // E4..F5
  bass: { bottom: 2 * 7 + 4, top: 3 * 7 + 5, lines: 'G B D F A', spaces: 'A C E G' }, // G2..A3
} as const;

function describePosition(p: Pitch, clef: 'treble' | 'bass'): string {
  const s = STAFF[clef];
  const idx = diatonicIndex(p);
  const off = idx - s.bottom;
  if (off >= 0 && off <= 8) {
    if (off % 2 === 0) return `It sits on line ${off / 2 + 1} (counting from the bottom) of the ${clef} staff. The ${clef} lines are ${s.lines}.`;
    return `It sits in space ${(off + 1) / 2} of the ${clef} staff. The ${clef} spaces spell ${s.spaces}.`;
  }
  if (off < 0) {
    const ledgers = Math.floor(-off / 2);
    if (ledgers === 0) return `It sits just below the ${clef} staff, one step below the bottom line.`;
    return `It sits ${-off % 2 === 0 ? 'on' : 'below'} ledger line ${ledgers} below the ${clef} staff. Count down by step from the bottom line (${s.lines[0]}).`;
  }
  const above = off - 8;
  const ledgers = Math.floor(above / 2);
  if (ledgers === 0) return `It sits just above the ${clef} staff, one step above the top line.`;
  return `It sits ${above % 2 === 0 ? 'on' : 'above'} ledger line ${ledgers} above the ${clef} staff. Count up by step from the top line (${s.lines[s.lines.length - 1]}).`;
}

export function genNoteId(level: number, params: ExerciseParams, rng: Rng): ExerciseItem {
  const clefParam = params.clef ?? 'treble';
  const clef: 'treble' | 'bass' = clefParam === 'mixed' || clefParam === 'grand' ? rng.pick(['treble', 'bass'] as const) : clefParam;
  const s = STAFF[clef];
  const ext = [0, 0, 1, 4, 6, 6][clamp(level, 1, 5)];
  const idx = rng.int(s.bottom - ext, s.top + ext);
  const useAcc = (params.accidentals ?? level >= 4) && rng.chance(0.6);
  const acc = useAcc ? rng.pick(level >= 5 ? [-1, 1, -1, 1, -2, 2] : [-1, 1]) : 0;
  const p = fromDiatonicIndex(idx, acc);
  const askOctave = level >= 5 && rng.chance(0.4);
  const name = pcName(p);
  if (askOctave) {
    const choices: Choice[] = [-1, 0, 1].map((d) => ({ id: `${p.letter}${p.octave + d}`, label: `${name}${p.octave + d}` }));
    return {
      id: itemId('note', rng), type: 'note-id', level,
      prompt: `Which octave is this ${name}? (Middle C = C4)`,
      notation: freeSpec(clef, [{ keys: [p] }]),
      input: { kind: 'choice', choices, answer: `${p.letter}${p.octave}` },
      explanation: `${describePosition(p, clef)} This is ${pitchName(p)}. Octave numbers change at C: B3 is directly below middle C (C4).`,
      timed: true, needsAudio: false, needsSinging: false,
    };
  }
  return {
    id: itemId('note', rng), type: 'note-id', level,
    prompt: 'Name this note.',
    notation: freeSpec(clef, [{ keys: [p] }]),
    input: { kind: 'note-name', answer: { letter: p.letter, acc: p.acc }, allowAccidentals: level >= 4 || useAcc },
    explanation: `${describePosition(p, clef)} The note is ${name}${acc ? ` — the ${accidentalSymbol(acc)} applies to ${p.letter}` : ''}.`,
    timed: true, needsAudio: false, needsSinging: false,
  };
}

export function genEnharmonic(level: number, _params: ExerciseParams, rng: Rng): ExerciseItem {
  void _params;
  const maxAcc = level >= 5 ? 2 : 1;
  let pc: { letter: Letter; acc: number };
  const pool: { letter: Letter; acc: number }[] = [];
  for (const l of LETTERS) for (let a = -maxAcc; a <= maxAcc; a++) {
    if (a === 0 && level < 3) continue;
    if (a === 0 && !['B', 'C', 'E', 'F'].includes(l)) continue;
    pool.push({ letter: l, acc: a });
  }
  pc = rng.pick(pool);
  const target = pitchClass(pc);
  // all spellings of the same pitch class with different letters
  const equivalents: { letter: Letter; acc: number }[] = [];
  const near: { letter: Letter; acc: number }[] = [];
  for (const l of LETTERS) for (let a = -2; a <= 2; a++) {
    const c = { letter: l, acc: a };
    if (l === pc.letter) continue;
    if (Math.abs(a) > maxAcc && a !== 0) continue;
    if (pitchClass(c) === target) equivalents.push(c);
    else if (Math.abs(((pitchClass(c) - target + 18) % 12) - 6) >= 5 && Math.abs(a) <= 1) near.push(c);
  }
  if (!equivalents.length) return genEnharmonic(level, _params, rng);
  const ans = equivalents.sort((a, b) => Math.abs(a.acc) - Math.abs(b.acc))[0];
  const correct: Choice = { id: pcId(ans), label: pcName(ans) };
  const distract = near.filter((c) => Math.abs(pitchClass(c) - target) % 12 !== 0).map((c) => ({ id: pcId(c), label: pcName(c) }));
  return {
    id: itemId('enh', rng), type: 'enharmonic', level,
    prompt: `Which note is enharmonic to ${pcName(pc)} (same sound, different name)?`,
    input: { kind: 'choice', choices: shuffleChoices(rng, correct, distract), answer: correct.id },
    explanation: `${pcName(pc)} and ${pcName(ans)} sound the same pitch on the keyboard. Remember E–F and B–C are only a half step apart, so E♯ = F, B♯ = C, F♭ = E, C♭ = B.`,
    timed: true, needsAudio: false, needsSinging: false,
  };
}

export function genKeySig(level: number, params: ExerciseParams, rng: Rng): ExerciseItem {
  const maxF = [1, 1, 3, 5, 7, 7][clamp(level, 1, 5)];
  const mode = params.mode === 'minor' ? 'minor' : params.mode === 'both' || level >= 5 ? rng.pick(['major', 'minor'] as const) : 'major';
  const fifths = params.fifths ?? rng.int(-maxF, maxF);
  const key = keyFromFifths(fifths, mode);
  const correct: Choice = { id: keyName(key), label: keyName(key) };
  const distract: Choice[] = [];
  for (const df of [-2, -1, 1, 2, 7, -7]) {
    const f = fifths + df;
    if (f >= -7 && f <= 7) distract.push({ id: keyName(keyFromFifths(f, mode)), label: keyName(keyFromFifths(f, mode)) });
  }
  const rel = relativeKey(key);
  if (mode === 'minor') distract.push({ id: keyName(rel), label: keyName(rel) });
  const accs = keySignatureLetters(fifths);
  let rule: string;
  if (fifths === 0) rule = 'No sharps or flats: C major / A minor.';
  else if (fifths > 0) {
    const last = accs[accs.length - 1];
    rule = `The last sharp (${pcName(last)}) is ti, the leading tone; do is a half step higher. ${fifths} sharp${fifths > 1 ? 's' : ''} = ${keyName(keyFromFifths(fifths, 'major'))}.`;
  } else if (fifths === -1) rule = 'One flat (B♭) is F major.';
  else rule = `The second-to-last flat (${pcName(accs[accs.length - 2])}) names the major key: ${keyName(keyFromFifths(fifths, 'major'))}.`;
  if (mode === 'minor') rule += ` The relative minor is a minor 3rd below (la): ${keyName(key)}.`;
  return {
    id: itemId('ks', rng), type: 'key-sig-id', level,
    prompt: `Which ${mode} key has this key signature?`,
    notation: { fifths, free: true, staves: [{ clef: rng.chance(0.25) && level >= 3 ? 'bass' : 'treble', measures: [{ notes: [] }] }] },
    input: { kind: 'choice', choices: shuffleChoices(rng, correct, distract), answer: correct.id },
    explanation: rule,
    timed: true, needsAudio: false, needsSinging: false,
  };
}

interface SymbolDef { id: string; label: string; level: number; kind: 'articulation' | 'dynamic' | 'repeat' | 'hairpin' | 'term'; art?: Articulation; dyn?: string; rep?: Repetition | 'repeat-begin' | 'repeat-end'; hp?: 'cresc' | 'decresc'; term?: string; meaning: string; group: string }

const SYMBOLS: SymbolDef[] = [
  { id: 'p', label: 'piano — soft', level: 1, kind: 'dynamic', dyn: 'p', meaning: 'p (piano) means soft.', group: 'dyn' },
  { id: 'f', label: 'forte — loud', level: 1, kind: 'dynamic', dyn: 'f', meaning: 'f (forte) means loud.', group: 'dyn' },
  { id: 'mp', label: 'mezzo piano — moderately soft', level: 1, kind: 'dynamic', dyn: 'mp', meaning: 'mp (mezzo piano) means moderately soft.', group: 'dyn' },
  { id: 'mf', label: 'mezzo forte — moderately loud', level: 1, kind: 'dynamic', dyn: 'mf', meaning: 'mf (mezzo forte) means moderately loud.', group: 'dyn' },
  { id: 'pp', label: 'pianissimo — very soft', level: 2, kind: 'dynamic', dyn: 'pp', meaning: 'pp (pianissimo) means very soft.', group: 'dyn' },
  { id: 'ff', label: 'fortissimo — very loud', level: 2, kind: 'dynamic', dyn: 'ff', meaning: 'ff (fortissimo) means very loud.', group: 'dyn' },
  { id: 'sfz', label: 'sforzando — sudden strong accent', level: 4, kind: 'dynamic', dyn: 'sfz', meaning: 'sfz (sforzando) is a sudden, strong accent on one note.', group: 'dyn' },
  { id: 'fermata', label: 'fermata — hold longer', level: 1, kind: 'articulation', art: 'fermata', meaning: 'A fermata means hold the note longer than written, at the conductor’s or performer’s discretion.', group: 'art' },
  { id: 'staccato', label: 'staccato — short, detached', level: 2, kind: 'articulation', art: 'staccato', meaning: 'A dot above or below the notehead is staccato: short and detached.', group: 'art' },
  { id: 'accent', label: 'accent — emphasise the attack', level: 2, kind: 'articulation', art: 'accent', meaning: 'The > sign is an accent: emphasise the start of the note.', group: 'art' },
  { id: 'tenuto', label: 'tenuto — full value, slight weight', level: 2, kind: 'articulation', art: 'tenuto', meaning: 'A short line is tenuto: hold the note for its full value with slight weight.', group: 'art' },
  { id: 'marcato', label: 'marcato — strongly accented', level: 4, kind: 'articulation', art: 'marcato', meaning: 'The ^ sign is marcato: a strong, marked accent.', group: 'art' },
  { id: 'repeat', label: 'repeat signs — play the section twice', level: 1, kind: 'repeat', rep: 'repeat-end', meaning: 'Double bar lines with two dots are repeat signs: go back to the facing repeat sign (or the beginning) and perform the section again.', group: 'nav' },
  { id: 'cresc', label: 'crescendo — gradually louder', level: 3, kind: 'hairpin', hp: 'cresc', meaning: 'An opening hairpin (<) is a crescendo: gradually louder.', group: 'dyn2' },
  { id: 'decresc', label: 'decrescendo — gradually softer', level: 3, kind: 'hairpin', hp: 'decresc', meaning: 'A closing hairpin (>) is a decrescendo/diminuendo: gradually softer.', group: 'dyn2' },
  { id: 'dc-al-fine', label: 'D.C. al Fine — from the beginning to Fine', level: 3, kind: 'repeat', rep: 'dc-al-fine', meaning: 'D.C. al Fine (da capo al fine): go back to the beginning and stop at Fine.', group: 'nav' },
  { id: 'ds-al-coda', label: 'D.S. al Coda — from the sign, then jump to the coda', level: 4, kind: 'repeat', rep: 'ds-al-coda', meaning: 'D.S. al Coda (dal segno): go back to the segno sign, play to “To Coda”, then jump to the coda.', group: 'nav' },
  { id: 'segno', label: 'segno — the sign D.S. returns to', level: 4, kind: 'repeat', rep: 'segno', meaning: 'The segno is the sign that a D.S. instruction sends you back to.', group: 'nav' },
  { id: 'coda', label: 'coda — ending section', level: 4, kind: 'repeat', rep: 'coda', meaning: 'The coda symbol marks the ending section you jump to from “To Coda”.', group: 'nav' },
  { id: 'adagio', label: 'slow', level: 2, kind: 'term', term: 'Adagio', meaning: 'Adagio means slow (roughly 55–75 bpm).', group: 'tempo' },
  { id: 'andante', label: 'at a walking pace', level: 2, kind: 'term', term: 'Andante', meaning: 'Andante means at a walking pace (roughly 75–100 bpm).', group: 'tempo' },
  { id: 'allegro', label: 'fast and lively', level: 2, kind: 'term', term: 'Allegro', meaning: 'Allegro means fast and lively (roughly 120–155 bpm).', group: 'tempo' },
  { id: 'moderato', label: 'moderate tempo', level: 2, kind: 'term', term: 'Moderato', meaning: 'Moderato means at a moderate tempo.', group: 'tempo' },
  { id: 'rit', label: 'gradually slower', level: 3, kind: 'term', term: 'rit.', meaning: 'rit. (ritardando) means gradually slower.', group: 'tempo' },
  { id: 'atempo', label: 'return to the original tempo', level: 3, kind: 'term', term: 'a tempo', meaning: 'a tempo means return to the original tempo.', group: 'tempo' },
  { id: 'accel', label: 'gradually faster', level: 3, kind: 'term', term: 'accel.', meaning: 'accel. (accelerando) means gradually faster.', group: 'tempo' },
  { id: 'legato', label: 'smooth and connected', level: 3, kind: 'term', term: 'legato', meaning: 'legato means smooth and connected.', group: 'expr' },
  { id: 'dolce', label: 'sweetly', level: 4, kind: 'term', term: 'dolce', meaning: 'dolce means sweetly.', group: 'expr' },
  { id: 'subito', label: 'suddenly', level: 4, kind: 'term', term: 'subito', meaning: 'subito means suddenly (e.g. subito p = suddenly soft).', group: 'expr' },
  { id: 'molto', label: 'very / much', level: 4, kind: 'term', term: 'molto', meaning: 'molto means very or much (molto rit. = much slower).', group: 'expr' },
  { id: 'rubato', label: 'flexible tempo for expression', level: 5, kind: 'term', term: 'rubato', meaning: 'rubato means flexible, expressive give-and-take in tempo.', group: 'expr' },
  { id: 'tacet', label: 'be silent (do not perform)', level: 5, kind: 'term', term: 'tacet', meaning: 'tacet means this part is silent for the passage or verse.', group: 'expr' },
  { id: 'colla-voce', label: 'accompaniment follows the voice', level: 5, kind: 'term', term: 'colla voce', meaning: 'colla voce means the accompaniment follows the singer’s timing.', group: 'expr' },
];

export function genSymbol(level: number, params: ExerciseParams, rng: Rng): ExerciseItem {
  const groups = params.variant === 'navigation' ? ['nav'] : params.variant === 'terms' ? ['tempo', 'expr'] : undefined;
  const pool = SYMBOLS.filter((s) => s.level <= level && (!groups || groups.includes(s.group)));
  const sym = rng.pick(pool.length ? pool : SYMBOLS.filter((s) => s.level <= Math.max(level, 3)));
  const correct: Choice = { id: sym.id, label: sym.label };
  const distract = SYMBOLS.filter((s) => s.id !== sym.id && (s.group === sym.group || s.kind === sym.kind)).map((s) => ({ id: s.id, label: s.label }));
  const filler = SYMBOLS.filter((s) => s.id !== sym.id).map((s) => ({ id: s.id, label: s.label }));
  const choices = shuffleChoices(rng, correct, distract.length >= 3 ? distract : [...distract, ...filler]);
  if (sym.kind === 'term') {
    return {
      id: itemId('sym', rng), type: 'symbol-id', level,
      prompt: `What does “${sym.term}” mean?`,
      input: { kind: 'choice', choices, answer: correct.id },
      explanation: sym.meaning,
      timed: true, needsAudio: false, needsSinging: false,
    };
  }
  const base: Pitch[] = [{ letter: 'G', acc: 0, octave: 4 }, { letter: 'A', acc: 0, octave: 4 }, { letter: 'B', acc: 0, octave: 4 }, { letter: 'C', acc: 0, octave: 5 }];
  const measure: NMeasure = { notes: base.map((p) => ({ keys: [p], ticks: 12 })) };
  if (sym.kind === 'dynamic') measure.notes[0].dynamic = sym.dyn;
  if (sym.kind === 'articulation') measure.notes[sym.art === 'fermata' ? 3 : 1].articulation = sym.art;
  if (sym.kind === 'hairpin') measure.hairpin = sym.hp;
  const measures: NMeasure[] = [measure];
  if (sym.kind === 'repeat') {
    if (sym.rep === 'repeat-end') { measure.begBar = 'repeat-begin'; measure.endBar = 'repeat-end'; }
    else measure.repetition = sym.rep as Repetition;
  }
  return {
    id: itemId('sym', rng), type: 'symbol-id', level,
    prompt: 'What does the marked symbol mean?',
    notation: { fifths: 0, meter: METERS['4/4'], staves: [{ clef: 'treble', measures }] },
    input: { kind: 'choice', choices, answer: correct.id },
    explanation: sym.meaning,
    timed: true, needsAudio: false, needsSinging: false,
  };
}

interface ChoralQ { level: number; q: string; a: string; wrong: string[]; why: string }
const CHORAL: ChoralQ[] = [
  { level: 1, q: 'In an SATB score, which voice part is written on the top staff (or top line of a two-staff layout)?', a: 'Soprano', wrong: ['Alto', 'Tenor', 'Bass'], why: 'SATB scores list voices high to low: Soprano, Alto, Tenor, Bass.' },
  { level: 1, q: 'In a two-staff (closed) SATB score, which parts share the treble staff?', a: 'Soprano and alto', wrong: ['Soprano and tenor', 'Alto and tenor', 'Tenor and bass'], why: 'Soprano and alto share the treble staff (soprano stems up, alto stems down); tenor and bass share the bass staff.' },
  { level: 2, q: 'A treble clef with a small 8 below it (common for tenor parts) means…', a: 'Sung an octave lower than written', wrong: ['Sung an octave higher than written', 'Sung as written', 'Sung two octaves lower'], why: 'The small 8 below the clef (treble-8 / “tenor clef” in choral music) means the part sounds an octave below the written pitch.' },
  { level: 2, q: 'Which marking means “without instrumental accompaniment”?', a: 'a cappella', wrong: ['colla voce', 'tutti', 'divisi'], why: 'a cappella means unaccompanied voices.' },
  { level: 2, q: 'A brace or bracket at the left edge connecting several staves shows…', a: 'Those staves are performed together as one system', wrong: ['A repeat', 'A key change', 'The end of the piece'], why: 'Staves joined at the left form a system: read them simultaneously, then move to the next system.' },
  { level: 3, q: '“div.” (divisi) in your part means…', a: 'Your section splits into two or more parts', wrong: ['Sing louder', 'Everyone sings in unison', 'Skip to the next verse'], why: 'divisi splits a section; “unis.” returns it to one part.' },
  { level: 3, q: '“unis.” after a divisi passage means…', a: 'Return to a single shared part', wrong: ['Divide into parts', 'Only soloist sings', 'Stop singing'], why: 'unis. (unison) means everyone in the section sings the same notes again.' },
  { level: 3, q: 'When your part ends a system mid-phrase, the best reading habit is to…', a: 'Look ahead to the next system before you reach the end of the line', wrong: ['Stop at the barline and find your place', 'Watch only your current note', 'Follow the piano part instead'], why: 'Reading ahead across system breaks keeps the phrase moving; your eyes should lead your voice.' },
  { level: 4, q: 'Small-sized notes in a vocal part usually indicate…', a: 'Cue notes (another part, for reference — not sung)', wrong: ['Notes to sing softly', 'Grace notes for everyone', 'Optional high notes for altos'], why: 'Cue notes help you find your entrance; they are not sung unless marked.' },
  { level: 4, q: 'An “ossia” passage is…', a: 'An alternative version you may sing instead', wrong: ['A mandatory repeat', 'A rest for the section', 'A tempo change'], why: 'ossia offers an alternative (often easier or higher) version of a passage.' },
  { level: 5, q: 'In an open score, a melody line with lyrics underneath and hyphens between syllables shows…', a: 'One word sung across several notes, syllable by syllable', wrong: ['A spoken passage', 'A repeat', 'A change of meter'], why: 'Hyphens split syllables of a word; a line (extender) after a syllable means it continues over a melisma.' },
  { level: 5, q: 'A curved line connecting different pitches over a single syllable is…', a: 'A slur showing a melisma', wrong: ['A tie', 'A breath mark', 'A fermata'], why: 'In vocal music, slurs often show notes sung on one syllable (melisma). Ties connect the same pitch.' },
];

export function genChoral(level: number, _params: ExerciseParams, rng: Rng): ExerciseItem {
  void _params;
  const pool = CHORAL.filter((c) => c.level <= level);
  const q = rng.pick(pool);
  const correct: Choice = { id: 'a', label: q.a };
  const choices = rng.shuffle([correct, ...q.wrong.map((w, i) => ({ id: `w${i}`, label: w }))]);
  return {
    id: itemId('choral', rng), type: 'choral', level,
    prompt: q.q,
    input: { kind: 'choice', choices, answer: 'a' },
    explanation: q.why,
    timed: false, needsAudio: false, needsSinging: false,
  };
}

export function genScoreAnalysis(level: number, params: ExerciseParams, rng: Rng): ExerciseItem {
  const maxF = [1, 1, 2, 3, 4, 5][clamp(level, 1, 5)];
  const mode = level >= 3 && rng.chance(0.4) ? 'minor' : 'major';
  const fifths = params.fifths ?? rng.int(-maxF, maxF);
  const key = keyFromFifths(fifths, mode);
  const meterId = params.meter ?? rng.pick(level >= 3 ? ['3/4', '4/4', '6/8', '2/4'] : ['3/4', '4/4']);
  const meter = METERS[meterId];
  const melody = generateMelody({ key, meter, measures: 4, level: clamp(level, 1, 5), range: params.range ?? [57, 77] }, rng);
  const pitched = melody.notes.filter((n) => n.pitch);
  const kind = rng.pick(['highest', 'lowest', 'leap', 'key', 'beats', 'count'].filter((k) => level >= 2 || ['highest', 'lowest', 'beats'].includes(k)));
  let prompt = '', correct: Choice, distract: Choice[] = [], why = '';
  const pname = (p: Pitch) => pcName(p);
  switch (kind) {
    case 'highest':
    case 'lowest': {
      const sorted = [...pitched].sort((a, b) => midi(a.pitch!) - midi(b.pitch!));
      const t = kind === 'highest' ? sorted[sorted.length - 1] : sorted[0];
      prompt = `What is the ${kind} note in this melody?`;
      correct = { id: pname(t.pitch!), label: pname(t.pitch!) };
      distract = pitched.map((n) => ({ id: pname(n.pitch!), label: pname(n.pitch!) }));
      for (const l of LETTERS) distract.push({ id: l, label: l });
      why = `Scan the whole line before singing: the ${kind} note is ${pname(t.pitch!)} in measure ${t.measure + 1}. Knowing the range in advance helps you place your voice.`;
      break;
    }
    case 'leap': {
      let best = { size: 0, measure: 0 };
      for (let i = 1; i < pitched.length; i++) {
        const sz = Math.abs(diatonicIndex(pitched[i].pitch!) - diatonicIndex(pitched[i - 1].pitch!));
        if (sz > best.size) best = { size: sz, measure: pitched[i].measure };
      }
      if (best.size < 2) return genScoreAnalysis(level, params, rng);
      // Ensure unique answer: if multiple measures tie, ask instead for size.
      const ties = new Set<number>();
      for (let i = 1; i < pitched.length; i++) {
        const sz = Math.abs(diatonicIndex(pitched[i].pitch!) - diatonicIndex(pitched[i - 1].pitch!));
        if (sz === best.size) ties.add(pitched[i].measure);
      }
      if (ties.size > 1) {
        prompt = 'What is the largest melodic leap in this melody (by interval number)?';
        const name = ['', '', '2nd', '3rd', '4th', '5th', '6th', '7th', 'octave'][best.size + 1];
        correct = { id: name, label: name };
        distract = ['2nd', '3rd', '4th', '5th', '6th', 'octave'].map((x) => ({ id: x, label: x }));
        why = `The largest leap spans a ${name}. Spotting leaps before you sing lets you prepare them (hear the target in your head first).`;
      } else {
        prompt = 'Which measure contains the largest leap?';
        correct = { id: String(best.measure + 1), label: `Measure ${best.measure + 1}` };
        distract = [1, 2, 3, 4].map((m) => ({ id: String(m), label: `Measure ${m}` }));
        why = `The biggest leap arrives in measure ${best.measure + 1}. Scanning for leaps before you sing is part of reading ahead.`;
      }
      break;
    }
    case 'key': {
      prompt = 'This melody begins and ends on its tonic. What key is it in?';
      correct = { id: keyName(key), label: keyName(key) };
      const rel = relativeKey(key);
      distract = [{ id: keyName(rel), label: keyName(rel) }];
      for (const df of [-1, 1]) {
        const f = fifthsOf(key) + df;
        if (f >= -7 && f <= 7) distract.push({ id: keyName(keyFromFifths(f, mode)), label: keyName(keyFromFifths(f, mode)) });
      }
      why = `The key signature fits both ${keyName(key)} and ${keyName(rel)}. The melody's final note ${pname(pitched[pitched.length - 1].pitch!)}${mode === 'minor' ? ' and any raised 7th (leading tone)' : ''} confirm ${keyName(key)}.`;
      break;
    }
    case 'beats': {
      const ticks = measureTicks(meter);
      const compound = meter.den === 8;
      prompt = compound ? `In ${meterId}, how many eighth notes fill one measure?` : `In ${meterId}, how many quarter-note beats fill one measure?`;
      const ans = compound ? ticks / 6 : ticks / 12;
      correct = { id: String(ans), label: String(ans) };
      distract = [2, 3, 4, 6, 9, 12].map((x) => ({ id: String(x), label: String(x) }));
      why = compound ? `${meterId} has ${meter.num} eighth notes per measure, felt in ${meter.num / 3} dotted-quarter beats.` : `${meterId} has ${meter.num} quarter-note beats per measure.`;
      break;
    }
    default: {
      const m2 = melody.notes.filter((n) => n.measure === 1 && n.pitch);
      let attacks = 0, tied = false;
      for (const n of melody.notes) {
        if (n.measure === 1 && n.pitch && !tied) attacks++;
        tied = !!n.pitch && !!n.tieNext;
      }
      void m2;
      prompt = 'How many notes are sung (new attacks) in measure 2?';
      correct = { id: String(attacks), label: String(attacks) };
      distract = [attacks - 2, attacks - 1, attacks + 1, attacks + 2].filter((x) => x > 0).map((x) => ({ id: String(x), label: String(x) }));
      why = `Measure 2 has ${attacks} sung note${attacks === 1 ? '' : 's'} (tied notes count once). Grouping notes by beat makes busy measures easier to take in at a glance.`;
    }
  }
  return {
    id: itemId('score', rng), type: 'score-analysis', level,
    prompt,
    detail: 'Read the score without singing.',
    notation: { fifths, meter, staves: [melodyStaff(melody, 'treble')] },
    input: { kind: 'choice', choices: shuffleChoices(rng, correct, distract), answer: correct.id },
    explanation: why,
    timed: false, needsAudio: false, needsSinging: false,
  };
}

/** Whole/half steps between adjacent letters. */
export function genSteps(level: number, _params: ExerciseParams, rng: Rng): ExerciseItem {
  void _params;
  const l1 = rng.pick(LETTERS);
  const idx = LETTERS.indexOf(l1);
  const up = rng.chance(0.5) || idx === 6;
  const a: Pitch = { letter: l1, acc: level >= 2 ? rng.pick([-1, 0, 0, 1]) : 0, octave: 4 };
  let b: Pitch = fromDiatonicIndex(diatonicIndex(a) + (up ? 1 : -1), level >= 2 ? rng.pick([-1, 0, 0, 1]) : 0);
  // At level 3+, occasionally ask about a chromatic half step (same letter).
  const chromatic = level >= 3 && rng.chance(0.25);
  if (chromatic) b = { ...a, acc: a.acc + (rng.chance(0.5) ? 1 : -1) };
  const semis = Math.abs(midi(b) - midi(a));
  const ans = semis === 1 ? 'half' : semis === 2 ? 'whole' : 'neither';
  const choices: Choice[] = [{ id: 'half', label: 'Half step' }, { id: 'whole', label: 'Whole step' }, { id: 'neither', label: 'Neither' }];
  const iv = semis > 0 ? intervalBetween(a, b) : null;
  return {
    id: itemId('steps', rng), type: 'steps', level,
    prompt: 'Is this a half step, a whole step, or neither?',
    notation: freeSpec('treble', [{ keys: [a] }, { keys: [b] }]),
    input: { kind: 'choice', choices, answer: ans, columns: 3 },
    explanation: `${pcName(a)} to ${pcName(b)} spans ${semis} half step${semis === 1 ? '' : 's'}${iv ? ` (${iv.quality === 'A' && iv.number === 1 ? 'a chromatic half step' : iv.quality === 'm' && iv.number === 2 ? 'a diatonic half step' : iv.quality === 'M' && iv.number === 2 ? 'a whole step' : 'neither a half nor a whole step'})` : ''}. Natural half steps occur only between E–F and B–C.`,
    timed: true, needsAudio: false, needsSinging: false,
  };
}

export { ordinalWord };
