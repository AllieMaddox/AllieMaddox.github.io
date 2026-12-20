import { describe, expect, it } from 'vitest';
import { applyHymnPrefs, generateLesson, rankCandidates, weeklyHymn, type LessonInput } from './lessonEngine';
import { DEFAULT_THRESHOLDS, type SkillMastery, PRACTICE_MODES } from '../db/schema';
import { SKILLS, getSkill } from './curriculum';
import { emptyMastery } from './mastery';
import { allChallengeDates } from '../lib/dates';

function input(mastery: Record<string, SkillMastery> = {}, date = '2027-01-05'): LessonInput {
  return { date, challengeStart: '2027-01-01', thresholds: DEFAULT_THRESHOLDS, mastery, attempts: [], vocalRange: [57, 76], minorSolfege: 'do' };
}
function mk(id: string, over: Partial<SkillMastery>): SkillMastery {
  return { ...emptyMastery(getSkill(id)), history: [{ date: '2027-01-01', acc: 0.9, n: 10, level: 1, source: 'auto', assisted: false, attemptId: 'x' }], ...over };
}

describe('lesson engine', () => {
  it('is deterministic for the same inputs', () => {
    const a = generateLesson(input()), b = generateLesson(input());
    expect({ ...a, generatedAt: '' }).toEqual({ ...b, generatedAt: '' });
  });

  it('on a blank profile starts at the beginning of each track with prerequisites enforced', () => {
    const l = generateLesson(input());
    const ids = [l.primary.skillId, ...l.secondary.map((s) => s.skillId)];
    for (const id of ids) {
      const s = getSkill(id);
      expect(s.prerequisites.length === 0 || s.prerequisites.every(() => false)).toBe(true);
    }
  });

  it('never assigns a skill whose prerequisites are not satisfied', () => {
    const m: Record<string, SkillMastery> = { 'A.treble': mk('A.treble', { stage: 3, peakStage: 3 }) };
    const ranked = rankCandidates(input(m));
    for (const c of ranked) {
      for (const p of c.skill.prerequisites) {
        expect((m[p]?.peakStage ?? 0) >= 3 || m[p]?.placement?.category === 'skip').toBe(true);
      }
    }
  });

  it('does not re-teach skills skipped at placement, but reviews them when due', () => {
    const m: Record<string, SkillMastery> = {
      'A.treble': mk('A.treble', { stage: 3, peakStage: 3, placement: { level: 2, category: 'skip', date: '2027-01-01' }, nextReview: '2027-01-20' }),
    };
    expect(rankCandidates(input(m)).some((c) => c.skill.id === 'A.treble')).toBe(false);
    expect(rankCandidates(input(m, '2027-01-21')).find((c) => c.skill.id === 'A.treble')?.due).toBe(true);
  });

  it('prioritises overdue reviews and explains why', () => {
    const m: Record<string, SkillMastery> = {
      'D.steps': mk('D.steps', { stage: 4, peakStage: 4, nextReview: '2027-01-01', lastPracticed: '2026-12-25', level: 3 }),
    };
    const c = rankCandidates(input(m, '2027-01-10')).find((x) => x.skill.id === 'D.steps')!;
    expect(c.due).toBe(true);
    expect(c.reason).toMatch(/Retention check/);
  });

  it('builds all four modes with sensible durations', () => {
    const l = generateLesson(input());
    const sum = (m: string) => l.modes[m as 'studio'].reduce((s, a) => s + a.minutes, 0);
    expect(sum('studio')).toBe(42);
    expect(sum('travel')).toBe(15);
    expect(sum('minimum')).toBe(5);
    expect(sum('silent')).toBeLessThanOrEqual(15);
    for (const mode of PRACTICE_MODES) expect(l.modes[mode].length).toBeGreaterThan(0);
    expect(l.modes.minimum.length).toBeLessThanOrEqual(2);
  });

  it('silent mode contains no singing', () => {
    const m: Record<string, SkillMastery> = Object.fromEntries(SKILLS.map((s) => [s.id, mk(s.id, { stage: 3, peakStage: 3 })]));
    for (const d of ['2027-02-01', '2027-03-15', '2027-07-04']) {
      const l = generateLesson(input(m, d));
      for (const a of l.modes.silent) expect(a.silent ?? true, `${a.title}`).not.toBe(false);
      for (const a of l.modes.silent) if (a.exercise) expect(['sight-singing', 'harmony-part', 'unaccompanied', 'interval-production']).not.toContain(a.exercise.type);
    }
  });

  it('every assignment has a reason, and generates for all 365 days', () => {
    for (const d of allChallengeDates()) {
      const l = generateLesson(input({}, d));
      for (const mode of PRACTICE_MODES) for (const a of l.modes[mode]) expect(a.reason.length).toBeGreaterThan(5);
      expect(l.docPrompt).not.toMatch(/\{/);
    }
  });

  it('keeps external work unscored and protects hymn and sight-reading time', () => {
    const l = generateLesson(input());
    expect(l.modes.studio.map((a) => a.minutes)).toEqual([20, 15, 5, 2]);
    expect(l.modes.studio[0].title).toBe('Playground Sessions');
    expect(l.modes.studio[0].exercise).toBeUndefined();
    expect(l.modes.studio[0].skillId).toBeUndefined();
    expect(l.modes.studio[2].exercise?.type).toBe('hymn-reading');
  });

  it('puts piano first: the primary skill and the weekly hymn lead the plan', () => {
    const l = generateLesson(input());
    expect(getSkill(l.primary.skillId).track).toBe('F');
    expect(l.modes.studio[0].block).toBe('piano');
    expect(l.modes.studio.some((a) => a.block === 'hymn')).toBe(true);
    const pianoMin = l.modes.studio.filter((a) => a.block === 'piano' || a.block === 'hymn').reduce((s, a) => s + a.minutes, 0);
    expect(pianoMin).toBeGreaterThanOrEqual(15);
    expect(l.modes.minimum.some((a) => a.block === 'hymn')).toBe(true);
    // Travel keeps working away from a keyboard: hymn study only, no piano exercises.
    expect(l.modes.travel.some((a) => a.block === 'piano')).toBe(false);
    expect(l.modes.travel.find((a) => a.block === 'hymn')!.exercise!.params!.variant).toBe('away');
  });

  it('cycles one hymn a week through seven steps, ending in the weekly challenge', () => {
    const titles = Array.from({ length: 8 }, (_, i) => generateLesson(input({}, `2027-01-0${i + 1}`)));
    const hymn = (l: (typeof titles)[number]) => l.modes.studio.find((a) => a.block === 'hymn')!;
    expect(new Set(titles.slice(0, 7).map((l) => hymn(l).exercise!.params!.hymn)).size).toBe(1);
    expect(titles.slice(0, 7).map((l) => hymn(l).exercise!.params!.step)).toEqual([0, 1, 2, 3, 4, 5, 6]);
    expect(hymn(titles[6]).title).toMatch(/Weekly challenge: sight-read an unfamiliar hymn/);
    expect(hymn(titles[7]).exercise!.params!.hymn).not.toBe(hymn(titles[0]).exercise!.params!.hymn);
  });

  it('uses a hymn from your own hymnal and replaces mastered steps with unfamiliar sight-reading', () => {
    const prefs = { substitutes: { '1': 'No. 245, Holy, Holy, Holy' }, skipSteps: [0, 1, 2] };
    const days = Array.from({ length: 7 }, (_, i) => generateLesson({ ...input({}, `2027-01-0${i + 1}`), hymn: prefs }));
    const hymn = (l: (typeof days)[number], mode: 'studio' | 'travel' = 'studio') => l.modes[mode].find((a) => a.block === 'hymn')!;
    expect(days.map((l) => hymn(l).exercise!.params!.step)).toEqual([7, 7, 7, 3, 4, 5, 6]);
    expect(hymn(days[0]).title).toMatch(/unfamiliar/);
    expect(hymn(days[3]).title).toContain('No. 245');
    expect(hymn(days[3]).exercise!.params!.ownHymn).toBe('No. 245, Holy, Holy, Holy');
    // Travel keeps the away-from-the-piano study of the week's hymn.
    expect(hymn(days[0], 'travel').exercise!.params!.step).toBe(0);
    // Changing preferences later rewrites only the hymn blocks of a stored lesson.
    const plain = generateLesson(input({}, '2027-01-02'));
    const patched = applyHymnPrefs(plain, prefs);
    expect(hymn(patched).exercise!.params!.step).toBe(7);
    expect(patched.modes.studio.filter((a) => a.block !== 'hymn')).toEqual(plain.modes.studio.filter((a) => a.block !== 'hymn'));
  });

  it('has a score link for each of the 52 weekly hymns, including the final challenge day', () => {
    const weeks = Array.from({ length: 52 }, (_, i) => weeklyHymn(i * 7 + 1));
    expect(new Set(weeks.map((x) => x.hymn.id)).size).toBe(52);
    for (const { hymn } of weeks) expect(hymn.scoreUrl).toMatch(/^https:\/\/hymnary\.org\/tune\//);
    expect(weeklyHymn(365).week).toBe(52);
  });

  it('marks assessment days', () => {
    expect(generateLesson(input({}, '2027-01-31')).assessment).toBe('monthly');
    expect(generateLesson(input({}, '2027-12-31')).assessment).toBe('final');
  });
});
