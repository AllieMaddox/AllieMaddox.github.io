import { describe, expect, it } from 'vitest';
import { parsePitch, midi, pitchName, parsePc, pitchClass } from './pitch';
import { intervalBetween, intervalShort, transpose, semitones, parseInterval, intervalName } from './intervals';
import { keyFromFifths, fifthsOf, keyAccidental, relativeKey, keyName, vexKeySpec, closelyRelatedKeys } from './keys';
import { buildScale, stepPattern, SCALE_TYPES } from './scales';
import { buildChord, invert, diatonicChord, identifyQuality } from './chords';

const P = parsePitch;
const names = (ps: ReturnType<typeof P>[]) => ps.map(pitchName).join(' ');

describe('pitch', () => {
  it('computes midi numbers', () => {
    expect(midi(P('C4'))).toBe(60);
    expect(midi(P('A4'))).toBe(69);
    expect(midi(P('B#3'))).toBe(60);
    expect(midi(P('Cb4'))).toBe(59);
    expect(midi(P('Fx4'))).toBe(67);
  });
  it('treats enharmonics as equal pitch classes but different spellings', () => {
    expect(pitchClass(parsePc('F#'))).toBe(pitchClass(parsePc('Gb')));
  });
});

describe('intervals', () => {
  const cases: [string, string, string][] = [
    ['C4', 'E4', 'M3'], ['C4', 'Eb4', 'm3'], ['C4', 'F#4', 'A4'], ['C4', 'Gb4', 'd5'],
    ['E4', 'F4', 'm2'], ['B3', 'F4', 'd5'], ['F4', 'B4', 'A4'], ['D4', 'C5', 'm7'],
    ['C4', 'C5', 'P8'], ['C4', 'D5', 'M9'], ['Ab3', 'F4', 'M6'], ['G#4', 'F5', 'd7'],
    ['C4', 'C#4', 'A1'], ['Eb4', 'A4', 'A4'], ['A3', 'C4', 'm3'],
  ];
  it.each(cases)('%s → %s is %s', (a, b, want) => {
    expect(intervalShort(intervalBetween(P(a), P(b)))).toBe(want);
    expect(intervalShort(intervalBetween(P(b), P(a)))).toBe(want);
  });
  it('transposes with correct spelling', () => {
    expect(pitchName(transpose(P('E4'), parseInterval('M3'))!)).toBe('G♯4');
    expect(pitchName(transpose(P('Bb3'), parseInterval('P5'))!)).toBe('F4');
    expect(pitchName(transpose(P('F#4'), parseInterval('d5'))!)).toBe('C5');
    expect(pitchName(transpose(P('C5'), parseInterval('m3'), -1)!)).toBe('A4');
    expect(pitchName(transpose(P('D4'), parseInterval('m2'), -1)!)).toBe('C♯4');
  });
  it('round-trips every common interval from every natural/flat/sharp root', () => {
    for (const root of ['C4', 'D4', 'Eb4', 'F#4', 'Ab3', 'B3', 'Db4', 'G#3']) {
      for (const s of ['m2', 'M2', 'm3', 'M3', 'P4', 'A4', 'd5', 'P5', 'm6', 'M6', 'm7', 'M7', 'P8']) {
        const iv = parseInterval(s);
        const up = transpose(P(root), iv);
        if (!up) continue;
        expect(intervalShort(intervalBetween(P(root), up))).toBe(s);
        expect(midi(up) - midi(P(root))).toBe(semitones(iv));
      }
    }
  });
  it('names intervals', () => {
    expect(intervalName(parseInterval('m6'))).toBe('minor 6th');
    expect(intervalName(parseInterval('P8'))).toBe('Perfect octave');
  });
});

describe('keys', () => {
  it('maps fifths to tonics', () => {
    expect(keyName(keyFromFifths(0, 'major'))).toBe('C major');
    expect(keyName(keyFromFifths(-3, 'major'))).toBe('E♭ major');
    expect(keyName(keyFromFifths(4, 'minor'))).toBe('C♯ minor');
    expect(keyName(keyFromFifths(-7, 'major'))).toBe('C♭ major');
    expect(keyName(keyFromFifths(7, 'minor'))).toBe('A♯ minor');
  });
  it('applies signature accidentals in the correct order', () => {
    expect(keyAccidental('F', 1)).toBe(1);
    expect(keyAccidental('C', 1)).toBe(0);
    expect(keyAccidental('B', -1)).toBe(-1);
    expect(keyAccidental('E', -1)).toBe(0);
    expect(keyAccidental('B', 7)).toBe(1);
  });
  it('relative and closely related keys', () => {
    expect(keyName(relativeKey(keyFromFifths(-2, 'major')))).toBe('G minor');
    expect(closelyRelatedKeys(keyFromFifths(1, 'major')).map(keyName).sort()).toEqual(['A minor', 'B minor', 'C major', 'D major', 'E minor'].sort());
    expect(fifthsOf({ tonic: parsePc('F#'), mode: 'minor' })).toBe(3);
    expect(vexKeySpec(-6)).toBe('Gb');
  });
});

describe('scales', () => {
  it('spells major scales with one of each letter', () => {
    for (let f = -7; f <= 7; f++) {
      const k = keyFromFifths(f, 'major');
      const sc = buildScale({ ...k.tonic, octave: 4 }, 'major');
      const letters = sc.slice(0, 7).map((p) => p.letter);
      expect(new Set(letters).size).toBe(7);
      // Every note matches the key signature
      sc.forEach((p) => expect(p.acc).toBe(keyAccidental(p.letter, f)));
    }
  });
  it('spells minor variants', () => {
    expect(names(buildScale(P('A4'), 'harmonic-minor'))).toBe('A4 B4 C5 D5 E5 F5 G♯5 A5');
    expect(names(buildScale(P('C4'), 'melodic-minor'))).toBe('C4 D4 E♭4 F4 G4 A4 B4 C5');
    expect(names(buildScale(P('F#4'), 'natural-minor'))).toBe('F♯4 G♯4 A4 B4 C♯5 D5 E5 F♯5');
    expect(names(buildScale(P('D#4'), 'harmonic-minor'))).toBe('D♯4 E♯4 F♯4 G♯4 A♯4 B4 C𝄪5 D♯5');
  });
  it('has correct step patterns', () => {
    expect(stepPattern('major').join('')).toBe('WWHWWWH');
    expect(stepPattern('natural-minor').join('')).toBe('WHWWHWW');
    expect(stepPattern('harmonic-minor').join(' ')).toBe('W H W W H A2 H');
    expect(SCALE_TYPES).toHaveLength(4);
  });
});

describe('chords', () => {
  it('builds triads and sevenths', () => {
    expect(names(buildChord(P('D4'), 'major'))).toBe('D4 F♯4 A4');
    expect(names(buildChord(P('B3'), 'diminished'))).toBe('B3 D4 F4');
    expect(names(buildChord(P('Eb4'), 'augmented'))).toBe('E♭4 G4 B4');
    expect(names(buildChord(P('G4'), 'dominant7'))).toBe('G4 B4 D5 F5');
    expect(names(buildChord(P('C#4'), 'diminished7'))).toBe('C♯4 E4 G4 B♭4');
    expect(names(buildChord(P('F#4'), 'half-diminished7'))).toBe('F♯4 A4 C5 E5');
  });
  it('inverts chords', () => {
    expect(names(invert(buildChord(P('C4'), 'major'), 1))).toBe('E4 G4 C5');
    expect(names(invert(buildChord(P('C4'), 'major'), 2))).toBe('G4 C5 E5');
  });
  it('identifies qualities', () => {
    expect(identifyQuality(buildChord(P('Ab3'), 'minor7'))).toBe('minor7');
  });
  it('builds diatonic harmony', () => {
    const C = keyFromFifths(0, 'major');
    expect([1, 2, 3, 4, 5, 6, 7].map((d) => diatonicChord(C, d).numeral)).toEqual(['I', 'ii', 'iii', 'IV', 'V', 'vi', 'vii°']);
    const a = keyFromFifths(0, 'minor');
    expect([1, 2, 3, 4, 5, 6, 7].map((d) => diatonicChord(a, d).numeral)).toEqual(['i', 'ii°', 'III', 'iv', 'V', 'VI', 'vii°']);
    expect(diatonicChord(C, 5, true).numeral).toBe('V7');
    expect(diatonicChord(a, 7, true).numeral).toBe('vii°7');
  });
});
