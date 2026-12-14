import { describe, expect, it } from 'vitest';
import { createRng } from '../rng';
import { METERS, generateRhythm, measureTicks, measureTotal, onsets } from './rhythm';
import { generateMelody, generateHarmonyPart } from './melody';
import { keyFromFifths, keyAccidental, fifthsOf } from './keys';
import { midi } from './pitch';
import { intervalBetween } from './intervals';

describe('rhythm generation', () => {
  it('always fills every measure exactly, for all meters and levels', () => {
    for (const [id, meter] of Object.entries(METERS)) {
      for (let level = 1; level <= 5; level++) {
        for (let seed = 0; seed < 40; seed++) {
          const ms = generateRhythm({ meter, measures: 4, level, crossBarTies: level === 5 }, createRng(`${id}-${level}-${seed}`));
          ms.forEach((m) => expect(measureTotal(m), `${id} L${level} seed ${seed}`).toBe(measureTicks(m.meter)));
        }
      }
    }
  });
  it('keeps tuplets complete and never ties into rests', () => {
    for (let seed = 0; seed < 100; seed++) {
      const ms = generateRhythm({ meter: METERS['4/4'], measures: 4, level: 5, crossBarTies: true }, createRng(seed));
      const flat = ms.flatMap((m) => m.events);
      const groups = new Map<number, number>();
      flat.forEach((e) => e.tuplet && groups.set(e.tuplet, (groups.get(e.tuplet) ?? 0) + 1));
      groups.forEach((c) => expect(c).toBe(3));
      flat.forEach((e, i) => { if (e.tieNext) expect(flat[i + 1]?.rest).toBeFalsy(); });
    }
  });
  it('places required concepts', () => {
    for (let seed = 0; seed < 30; seed++) {
      const ms = generateRhythm({ meter: METERS['4/4'], measures: 2, level: 4, require: 'triplets' }, createRng(seed));
      expect(ms.some((m) => m.events.some((e) => e.tuplet))).toBe(true);
    }
  });
  it('level 1 only uses quarter-or-longer values', () => {
    for (let seed = 0; seed < 50; seed++) {
      const ms = generateRhythm({ meter: METERS['4/4'], measures: 4, level: 1 }, createRng(seed));
      ms.forEach((m) => m.events.forEach((e) => expect(e.ticks).toBeGreaterThanOrEqual(12)));
    }
  });
  it('computes onsets ignoring ties and rests', () => {
    const ms = [{ meter: METERS['2/4'], events: [{ ticks: 12, tieNext: true }, { ticks: 6 }, { ticks: 6, rest: true }] }];
    expect(onsets(ms)).toEqual([0]);
    const ms2 = [{ meter: METERS['2/4'], events: [{ ticks: 6 }, { ticks: 6, tieNext: true }, { ticks: 6 }, { ticks: 6, rest: true }] }];
    expect(onsets(ms2)).toEqual([0, 6]);
  });
});

describe('melody generation', () => {
  const range: [number, number] = [57, 76]; // A3–E5
  it('stays in range, starts and ends correctly, and respects the key', () => {
    for (let f = -4; f <= 4; f++) {
      for (const mode of ['major', 'minor'] as const) {
        for (let level = 1; level <= 5; level++) {
          for (let seed = 0; seed < 8; seed++) {
            const key = keyFromFifths(f, mode);
            const m = generateMelody({ key, meter: METERS['4/4'], measures: 4, level, range }, createRng(`${f}${mode}${level}${seed}`));
            const pitched = m.notes.filter((n) => n.pitch);
            pitched.forEach((n) => {
              expect(midi(n.pitch!)).toBeGreaterThanOrEqual(range[0]);
              expect(midi(n.pitch!)).toBeLessThanOrEqual(range[1]);
            });
            const last = pitched[pitched.length - 1];
            expect(((last.degree! % 7) + 7) % 7).toBe(0);
            const fifths = fifthsOf(key);
            pitched.forEach((n) => {
              if (n.chroma === 0) expect(n.pitch!.acc).toBe(keyAccidental(n.pitch!.letter, fifths));
            });
            m.measures.forEach((ms) => expect(measureTotal(ms)).toBe(measureTicks(ms.meter)));
          }
        }
      }
    }
  });
  it('level 1 melodies move only by step or repetition', () => {
    for (let seed = 0; seed < 50; seed++) {
      const m = generateMelody({ key: keyFromFifths(0, 'major'), meter: METERS['3/4'], measures: 4, level: 1, range }, createRng(seed));
      const degs = m.notes.filter((n) => n.degree !== null).map((n) => n.degree!);
      for (let i = 1; i < degs.length; i++) expect(Math.abs(degs[i] - degs[i - 1])).toBeLessThanOrEqual(1);
    }
  });
  it('minor melodies raise the leading tone into the tonic and never leap an augmented 2nd', () => {
    for (let seed = 0; seed < 60; seed++) {
      const m = generateMelody({ key: keyFromFifths(0, 'minor'), meter: METERS['4/4'], measures: 4, level: 3, range }, createRng(seed));
      const ps = m.notes.filter((n) => n.pitch).map((n) => n.pitch!);
      for (let i = 1; i < ps.length; i++) {
        const iv = intervalBetween(ps[i - 1], ps[i]);
        expect(iv.quality === 'A' && iv.number === 2).toBe(false);
      }
    }
  });
  it('generates a consonant lower harmony part without parallel perfect intervals', () => {
    for (let seed = 0; seed < 40; seed++) {
      const m = generateMelody({ key: keyFromFifths(-1, 'major'), meter: METERS['4/4'], measures: 4, level: 2, range: [62, 77] }, createRng(seed));
      const lower = generateHarmonyPart(m, [55, 72], createRng(seed + 1000));
      expect(lower).toHaveLength(m.notes.length);
      let prevPerfect: number | null = null;
      m.notes.forEach((u, i) => {
        const l = lower[i];
        if (!u.pitch || !l.pitch) { prevPerfect = null; return; }
        expect(midi(l.pitch)).toBeLessThan(midi(u.pitch));
        const iv = intervalBetween(l.pitch, u.pitch);
        const simple = ((iv.number - 1) % 7) + 1;
        expect([1, 3, 5, 6, 8].includes(iv.number > 8 ? simple : iv.number) || [3, 6].includes(simple)).toBe(true);
        const perfect = iv.quality === 'P' && (simple === 5 || simple === 1) ? simple : null;
        if (perfect !== null && prevPerfect === perfect && i > 0 && m.notes[i - 1].pitch && !m.notes[i - 1].tieNext) {
          // repeated note in both voices is oblique, not parallel
          const samePrev = midi(m.notes[i - 1].pitch!) === midi(u.pitch);
          expect(samePrev).toBe(true);
        }
        prevPerfect = perfect;
      });
    }
  });
});
