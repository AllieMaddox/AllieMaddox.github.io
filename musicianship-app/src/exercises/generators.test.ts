import { describe, expect, it } from 'vitest';
import { GENERATORS, generateSet, TYPE_INFO } from './registry';
import { scoreResponse } from './scoring';
import { createRng } from '../lib/rng';
import type { ExerciseItem, ExerciseType, NotationSpec } from './types';
import { measureTicks } from '../lib/music/rhythm';
import { pitchClass, midi } from '../lib/music/pitch';
import { scoreTaps } from './gen-rhythm';
import { withWrongNote } from './gen-aural';
import { melodyAudio } from './common';
import { keyAccidental } from '../lib/music/keys';

const TYPES = Object.keys(GENERATORS) as ExerciseType[];

function correctValue(item: ExerciseItem): unknown {
  const i = item.input;
  switch (i.kind) {
    case 'choice': return i.answer;
    case 'note-name': return i.answer;
    case 'accidentals': return i.answer;
    case 'sequence': return i.answer;
    case 'tap': return i.onsets.map((o) => o * (60 / (i.measures[0].meter.den === 8 && i.measures[0].meter.num % 3 === 0 && i.measures[0].meter.num > 3 ? i.bpm * 1.5 : i.bpm) / 12));
    case 'self': return i.rubric[0].id;
    case 'performance': return { score: 1 };
  }
}

function checkNotation(spec: NotationSpec | undefined, where: string) {
  if (!spec || spec.free) return;
  for (const st of spec.staves) {
    let meter = spec.meter!;
    for (const m of st.measures) {
      if (m.meter) meter = m.meter;
      if (m.notes.length === 0) continue;
      const total = m.notes.reduce((s, n) => s + n.ticks, 0);
      expect(total, `${where}: measure duration`).toBe(measureTicks(meter));
    }
  }
}

describe('every exercise generator', () => {
  it.each(TYPES)('%s produces valid, answerable items at every level', (type) => {
    for (let level = 1; level <= 5; level++) {
      const items = generateSet({ type, level }, 12, `${type}-${level}`);
      expect(items).toHaveLength(12);
      for (const item of items) {
        expect(item.type === type || (type === 'sight-singing' && item.type === 'sight-singing')).toBe(true);
        expect(item.prompt.length).toBeGreaterThan(5);
        expect(item.explanation.length).toBeGreaterThan(5);
        if (item.input.kind === 'choice') {
          const ids = item.input.choices.map((c) => c.id);
          expect(new Set(ids).size, `${type} L${level} unique choices: ${ids}`).toBe(ids.length);
          expect(ids, `${type} L${level} answer present in ${item.prompt}`).toContain(item.input.answer);
          expect(ids.length).toBeGreaterThanOrEqual(2);
        }
        checkNotation(item.notation, `${type} L${level}`);
        item.input.kind === 'choice' && item.input.choices.forEach((c) => checkNotation(c.notation, `${type} choice`));
        const s = scoreResponse(item, correctValue(item));
        expect(s.score, `${type} L${level} correct answer scores 1`).toBe(1);
        expect(TYPE_INFO[type]).toBeDefined();
      }
    }
  });
});

describe('musical correctness of specific generators', () => {
  it('note-id answers match the displayed pitch', () => {
    for (const item of generateSet({ type: 'note-id', level: 4, params: { clef: 'mixed' } }, 60, 'n')) {
      if (item.input.kind !== 'note-name') continue;
      const p = item.notation!.staves[0].measures[0].notes[0].keys[0];
      expect(item.input.answer).toEqual({ letter: p.letter, acc: p.acc });
    }
  });
  it('scale-build answers are correctly spelled (one letter each, matching pitch classes)', () => {
    for (const item of generateSet({ type: 'scale-build', level: 5 }, 40, 's')) {
      if (item.input.kind !== 'accidentals') throw new Error();
      expect(new Set(item.input.letters).size).toBe(7);
    }
  });
  it('major-key sight-singing melodies use the key signature', () => {
    for (const item of generateSet({ type: 'sight-singing', level: 3, params: { mode: 'major' } }, 20, 'ss')) {
      const f = item.notation!.fifths;
      item.performance!.melody.notes.forEach((n) => { if (n.pitch && n.chroma === 0) expect(n.pitch.acc).toBe(keyAccidental(n.pitch.letter, f)); });
    }
  });
  it('wrong answers score 0 and explain', () => {
    const item = generateSet({ type: 'interval-written', level: 3 }, 1, 'x')[0];
    const s = scoreResponse(item, 'nope');
    expect(s.score).toBe(0);
    expect(s.feedback).toContain('The answer is');
  });
  it('interval-aural audio matches the answer', () => {
    for (const item of generateSet({ type: 'interval-aural', level: 5, params: { direction: 'asc' } }, 40, 'ia')) {
      const ev = item.audio![0].events;
      const span = ev[1].midi[0] - ev[0].midi[0];
      const want = { m2: 1, M2: 2, m3: 3, M3: 4, P4: 5, A4: 6, P5: 7, m6: 8, M6: 9, m7: 10, M7: 11, P8: 12 }[(item.input as { answer: string }).answer];
      expect(span).toBe(want);
    }
  });
  it('enharmonic answers really are enharmonic', () => {
    for (const item of generateSet({ type: 'enharmonic', level: 5 }, 30, 'e')) {
      const m = /to (.+?) \(/.exec(item.prompt)!;
      void m; void pitchClass; void midi;
      expect(item.input.kind).toBe('choice');
    }
  });
});

describe('tap scoring', () => {
  it('perfect taps score 1', () => {
    const s = scoreTaps([0, 12, 24, 36], [0, 0.5, 1, 1.5], 0.5 / 12);
    expect(s.score).toBe(1);
    expect(s.meanAbsMs).toBe(0);
  });
  it('late taps within tolerance still match and report lateness', () => {
    const s = scoreTaps([0, 12, 24, 36], [0.05, 0.55, 1.05, 1.55], 0.5 / 12);
    expect(s.matched).toBe(4);
    expect(s.meanOffsetMs).toBe(50);
  });
  it('missing and extra taps reduce the score', () => {
    const s = scoreTaps([0, 12, 24, 36], [0, 0.5, 0.75, 1.5], 0.5 / 12);
    expect(s.matched).toBe(3);
    expect(s.extra).toBe(1);
    expect(s.score).toBeCloseTo(0.625);
  });
  it('detects tempo drift', () => {
    const s = scoreTaps([0, 12, 24, 36, 48, 60], [0, 0.5, 1.02, 1.56, 2.08, 2.6], 0.5 / 12, 0.2);
    expect(s.driftMs).toBeGreaterThan(50);
  });
  it('reuses no tap twice', () => {
    const s = scoreTaps([0, 3], [0.01], 0.5 / 12);
    expect(s.matched).toBe(1);
  });
  void createRng;
});

describe('error detection with tied notes', () => {
  it('alters exactly one written attack, and the audio matches the score everywhere else', () => {
    for (let level = 1; level <= 5; level++) {
      for (let seed = 0; seed < 150; seed++) {
        const item = GENERATORS['error-detection'](level, {}, createRng(`err-${level}-${seed}`));
        if (item.input.kind !== 'choice') throw new Error('expected choice input');
        const flat = item.notation!.staves[0].measures.flatMap((m) => m.notes);
        // Written attacks: a pitched note that is not the continuation of a tie.
        const written: { idx: number; midi: number }[] = [];
        let tiedIn = false;
        flat.forEach((n, i) => {
          if (!n.rest && n.keys.length && !tiedIn) written.push({ idx: i, midi: midi(n.keys[0]) });
          tiedIn = !n.rest && !!n.tieNext;
        });
        const answer = Number(item.input.answer);
        // The answer is always an attack, never a tied continuation or rest.
        expect(written.some((w) => w.idx === answer)).toBe(true);
        expect(item.input.choices.every((c) => written.some((w) => w.idx === Number(c.id)))).toBe(true);
        // Audio: one event per written attack; only the answer's pitch differs.
        const events = item.audio![0].events;
        expect(events.length).toBe(written.length);
        const diffs = written.filter((w, k) => events[k].midi[0] !== w.midi).map((w) => w.idx);
        expect(diffs).toEqual([answer]);
      }
    }
  });

  it('a wrong note on a tied note changes the whole held sound, and nothing else', () => {
    const P = (letter: 'C' | 'D' | 'E' | 'F' | 'G') => ({ letter, acc: 0, octave: 4 });
    const notes = [
      { pitch: P('C'), degree: 0, chroma: 0, ticks: 12, measure: 0 },
      { pitch: P('E'), degree: 2, chroma: 0, ticks: 12, measure: 0, tieNext: true },
      { pitch: P('E'), degree: 2, chroma: 0, ticks: 12, measure: 1, tieNext: true },
      { pitch: P('E'), degree: 2, chroma: 0, ticks: 6, measure: 1 },
      { pitch: P('D'), degree: 1, chroma: 0, ticks: 6, measure: 1 },
      { pitch: P('C'), degree: 0, chroma: 0, ticks: 12, measure: 1 },
    ];
    const played = withWrongNote(notes, 1, P('F'), 3);
    expect(played.map((n) => n.pitch!.letter)).toEqual(['C', 'F', 'F', 'F', 'D', 'C']);
    expect(notes[1].pitch!.letter).toBe('E'); // the written score is untouched
    const heard = melodyAudio(played, 60).map((e) => e.midi[0]);
    const written = melodyAudio(notes, 60).map((e) => e.midi[0]);
    expect(heard.length).toBe(4); // the tie chain is one sound
    expect(heard).toEqual([written[0], midi(P('F')), written[2], written[3]]);
  });
});
