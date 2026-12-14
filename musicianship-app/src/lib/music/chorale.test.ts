import { describe, expect, it } from 'vitest';
import { generateChorale, VOICE_RANGES } from './chorale';
import { keyFromFifths } from './keys';
import { createRng } from '../rng';
import { midi, diatonicIndex } from './pitch';
import { buildChord, diatonicChord } from './chords';

const pc = (m: number) => ((m % 12) + 12) % 12;

describe('four-part chorale generator', () => {
  it('follows the part-writing rules in every key, mode and level', () => {
    let n = 0;
    for (let level = 1; level <= 5; level++) {
      for (let seed = 0; seed < 40; seed++) {
        const rng = createRng(`ch-${level}-${seed}`);
        const fifths = rng.int(-4, 4);
        const mode = level >= 3 && rng.chance(0.3) ? 'minor' : 'major';
        const key = keyFromFifths(fifths, mode);
        const meter = level >= 3 && rng.chance(0.4) ? '3/4' : '4/4';
        const ch = generateChorale({ level, key, meter }, rng);
        n++;
        const tonic = pc(midi({ ...key.tonic, octave: 4 }));
        const lt = (tonic + 11) % 12;
        ch.chords.forEach((c, i) => {
          const m = c.voices.map(midi);
          // ranges and order
          m.forEach((x, v) => { expect(x).toBeGreaterThanOrEqual(VOICE_RANGES[v][0]); expect(x).toBeLessThanOrEqual(VOICE_RANGES[v][1]); });
          expect(m[0]).toBeGreaterThan(m[1]); expect(m[1]).toBeGreaterThan(m[2]); expect(m[2]).toBeGreaterThan(m[3]);
          expect(m[0] - m[1]).toBeLessThanOrEqual(12); expect(m[1] - m[2]).toBeLessThanOrEqual(12);
          // chord tones, spelled correctly, bass matches inversion
          const d = diatonicChord(key, c.spec.degree, !!c.spec.seventh);
          const tones = buildChord({ ...d.root, octave: 4 }, d.quality);
          const ids = tones.map((t) => `${t.letter}${t.acc}`);
          c.voices.forEach((p) => expect(ids).toContain(`${p.letter}${p.acc}`));
          expect(`${c.voices[3].letter}${c.voices[3].acc}`).toBe(ids[c.spec.inversion]);
          expect(ids.slice(0, 2).every((id) => c.voices.some((p) => `${p.letter}${p.acc}` === id))).toBe(true);
          // leading tone never doubled
          expect(m.filter((x) => pc(x) === lt).length).toBeLessThanOrEqual(1);
          if (i === 0) return;
          const pm = ch.chords[i - 1].voices.map(midi);
          for (let a = 0; a < 4; a++) for (let b = a + 1; b < 4; b++) {
            const pi = (pm[a] - pm[b]) % 12, ci = (m[a] - m[b]) % 12;
            const moved = pm[a] !== m[a] || pm[b] !== m[b];
            if (moved) expect(pi === ci && (pi === 0 || pi === 7), `parallel ${pi} voices ${a},${b} at chord ${i}`).toBe(false);
          }
          // no augmented 2nds / tritone leaps
          for (let v = 0; v < 4; v++) {
            const s = Math.abs(m[v] - pm[v]);
            const dd = Math.abs(diatonicIndex(c.voices[v]) - diatonicIndex(ch.chords[i - 1].voices[v]));
            expect(dd === 1 && s === 3).toBe(false);
            expect(s === 6).toBe(false);
          }
        });
        const last = ch.chords[ch.chords.length - 1];
        expect(last.spec).toEqual({ degree: 1, inversion: 0 });
        expect(pc(midi(last.voices[0]))).toBe(tonic);
        expect(ch.chords[ch.chords.length - 2].spec.degree).toBe(5);
        // measures add up
        const bar = meter === '3/4' ? 36 : 48;
        const per = new Map<number, number>();
        ch.chords.forEach((c) => per.set(c.measure, (per.get(c.measure) ?? 0) + c.ticks));
        [...per.values()].forEach((t) => expect(t).toBe(bar));
      }
    }
    expect(n).toBe(200);
  });
});
