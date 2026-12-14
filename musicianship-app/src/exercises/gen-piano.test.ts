import { describe, expect, it } from 'vitest';
import { SCALE_FINGERING, WEEKLY_HYMNS, MONTHLY_HYMNS, genHymnPractice, genHymnSight, genPianoScale } from './gen-piano';
import { buildScale } from '../lib/music/scales';
import { pcName, type Letter } from '../lib/music/pitch';
import { createRng } from '../lib/rng';

const isWhite = (p: { letter: string; acc: number }) => p.acc === 0;

describe('piano exercises', () => {
  it('scale fingerings: eight fingers per hand, thumb always on a white key', () => {
    for (const [name, f] of Object.entries(SCALE_FINGERING)) {
      const notes = buildScale({ letter: name[0] as Letter, acc: name.includes('♭') ? -1 : 0, octave: 4 }, 'major');
      expect(notes.length).toBe(8);
      expect(pcName(notes[0])).toBe(name);
      for (const hand of [f.rh, f.lh]) {
        expect(hand.length).toBe(8);
        hand.forEach((finger, i) => { if (finger === 1) expect(isWhite(notes[i]), `${name} thumb on ${pcName(notes[i])}`).toBe(true); });
      }
    }
  });

  it('every generated scale has a fingering', () => {
    for (let level = 1; level <= 5; level++) for (let i = 0; i < 30; i++) expect(() => genPianoScale(level, {}, createRng(`sc${level}-${i}`))).not.toThrow();
  });

  it('has 52 weekly hymns and 12 different monthly hymns', () => {
    expect(WEEKLY_HYMNS.length).toBe(52);
    expect(MONTHLY_HYMNS.length).toBe(12);
    const ids = [...WEEKLY_HYMNS, ...MONTHLY_HYMNS].map((h) => h.id);
    expect(new Set(ids).size).toBe(64);
    // weekly hymns get harder through the year
    const tiers = WEEKLY_HYMNS.map((h) => h.tier);
    expect([...tiers].sort()).toEqual(tiers);
  });

  it('hymn practice follows the assigned hymn and step', () => {
    const it0 = genHymnPractice(1, { hymn: 'st-anne', step: 0 }, createRng(1));
    expect(it0.prompt).toMatch(/St\. Anne/);
    expect(it0.prompt).toMatch(/Survey/);
    expect(genHymnPractice(1, { hymn: 'st-anne', step: 6 }, createRng(1)).prompt).toMatch(/Weekly challenge/);
    expect(genHymnPractice(1, { hymn: 'st-anne', step: 2, variant: 'away' }, createRng(1)).prompt).toMatch(/Away from the piano/);
    expect(genHymnSight(3, { hymn: 'cwm-rhondda' }, createRng(1)).prompt).toMatch(/Cwm Rhondda/);
  });

  it('uses your own hymn, and reads unfamiliar music for the challenge and skipped steps', () => {
    const own = genHymnPractice(1, { hymn: 'st-anne', step: 3, ownHymn: 'No. 12' }, createRng(1));
    expect(own.prompt).toContain('No. 12 (from your hymnal)');
    expect(own.prompt).not.toMatch(/St\. Anne/);
    for (const step of [6, 7]) {
      const u = genHymnPractice(1, { hymn: 'st-anne', step, ownHymn: 'No. 12' }, createRng(1));
      expect(u.prompt).toMatch(/never played/);
      expect(u.prompt).not.toContain('No. 12');
    }
  });
});
