import { describe, expect, it } from 'vitest';
import { stairStep, initStair, categorize, PLACEMENT_SECTIONS, inferredSkips, recommendedAllocation, selfRatedToRight } from './placement';
import { buildAssessment, benchmarkSeries, compareWithBaseline, BENCHMARK, sectionParams } from './assessments';
import { generateSet } from '../exercises/registry';
import { WEEKLY_HYMNS } from '../exercises/gen-piano';
import type { ExerciseType } from '../exercises/types';
import { streaks, practicedDates, buildCalendar, dailySeries } from './stats';
import { getSkill } from './curriculum';
import type { Attempt, PracticeSession } from '../db/schema';

const def = PLACEMENT_SECTIONS.find((s) => s.skillId === 'D.intervals')!;
const sk = getSkill('D.intervals');

describe('placement staircase', () => {
  it('a failed block at the lowest level is intensive even when that level is the mastery level', () => {
    const st = stairStep({ level: 3, asked: 0, right: 0, history: [], done: false }, 1, 4, 3, 5);
    expect(st.done).toBe(true);
    expect(categorize(st, 3, 5, 3)).toBe('intensive');
  });
  it('a solid result at the mastery level is brief review', () => {
    let st = stairStep({ level: 3, asked: 0, right: 0, history: [], done: false }, 3, 4, 1, 5);
    st = stairStep(st, 3, 4, 1, 5);
    expect(st.done).toBe(true);
    expect(categorize(st, 1, 5, 3)).toBe('review');
  });

  it('climbs quickly to the top and stops when mastery is shown', () => {
    let s = initStair(def);
    expect(s.level).toBe(3);
    s = stairStep(s, 3, 3, sk.minLevel, sk.maxLevel);
    expect(s.level).toBe(4);
    s = stairStep(s, 3, 3, sk.minLevel, sk.maxLevel);
    s = stairStep(s, 3, 3, sk.minLevel, sk.maxLevel);
    expect(s.done).toBe(true);
    expect(s.placed).toBe(5);
    expect(s.asked).toBe(9); // never asked elementary items
    expect(categorize(s, sk.minLevel, sk.maxLevel, sk.masteryLevel)).toBe('skip');
  });
  it('descends and settles for a beginner', () => {
    let s = initStair(def);
    s = stairStep(s, 0, 3, 1, 5);
    s = stairStep(s, 1, 3, 1, 5);
    s = stairStep(s, 0, 3, 1, 5);
    expect(s.done).toBe(true);
    expect(s.placed).toBe(1);
    expect(categorize(s, 1, 5, 4)).toBe('intensive');
  });
  it('settles between levels', () => {
    let s = initStair(def);
    s = stairStep(s, 3, 3, 1, 5); // up to 4
    s = stairStep(s, 0, 3, 1, 5); // fail 4 → since 3 passed, settle 3
    expect(s.done).toBe(true);
    expect(s.placed).toBe(3);
    expect(categorize(s, 1, 5, 4)).toBe('foundational');
  });
  it('confirms mixed results once then settles', () => {
    let s = initStair(def);
    s = stairStep(s, 2, 3, 1, 5);
    expect(s.done).toBe(false);
    s = stairStep(s, 2, 3, 1, 5);
    expect(s.done).toBe(true);
    expect(s.placed).toBe(3);
  });
  it('always terminates', () => {
    for (let seed = 0; seed < 200; seed++) {
      let s = initStair(def), k = 0;
      while (!s.done && k < 20) { s = stairStep(s, (seed * 7 + k * 3) % 4, 3, 1, 5); k++; }
      expect(s.done).toBe(true);
      expect(k).toBeLessThanOrEqual(8);
    }
  });
  it('infers skips for prerequisites of skipped skills', () => {
    expect(inferredSkips({ 'A.ledger': 'skip' }).sort()).toEqual(['A.bass', 'A.treble']);
  });
  it('allocates 28 minutes with more time where needed', () => {
    const a = recommendedAllocation({ 'C.intervals': 'intensive', 'C.degrees': 'intensive', 'A.treble': 'skip', 'D.intervals': 'skip', 'B.simple': 'review', 'E.intervallic': 'foundational' });
    expect(a.piano + a.ear + a.notation + a.rhythm).toBe(28);
    expect(a.piano).toBeGreaterThanOrEqual(12); // piano stays the largest block
    expect(a.ear).toBeGreaterThan(5);
    expect(a.notation).toBeLessThan(4);
    expect(selfRatedToRight(0.9)).toBe(3);
  });
});

describe('assessments', () => {
  it('monthly and final include the standard benchmark plus current-level work', () => {
    const m = buildAssessment('monthly', '2027-01-31', {}, []);
    expect(m.sections.filter((s) => s.benchmark)).toHaveLength(BENCHMARK.length);
    const f = buildAssessment('final', '2027-12-31', {}, []);
    expect(f.sections.some((s) => s.id === 'final-independent')).toBe(true);
    expect(f.sections.some((s) => s.type === 'harmony-part')).toBe(true);
  });
  it('weekly assessments cover recently practised skills', () => {
    const atts = [{ date: '2027-01-08', skillIds: ['D.intervals'] }, { date: '2027-01-09', skillIds: ['D.intervals'] }, { date: '2027-01-09', skillIds: ['C.intervals'] }] as Attempt[];
    const w = buildAssessment('weekly', '2027-01-10', {}, atts);
    expect(w.sections.map((s) => s.skillId)).toEqual(['D.intervals', 'C.intervals']);
  });
  it('gives each monthly assessment fresh items at the same benchmark difficulty', () => {
    const m1 = buildAssessment('monthly', '2027-01-31', {}, []);
    const m2 = buildAssessment('monthly', '2027-02-28', {}, []);
    expect(m1.id).not.toBe(m2.id);
    for (const bm of BENCHMARK) {
      const s1 = m1.sections.find((s) => s.id === bm.id)!, s2 = m2.sections.find((s) => s.id === bm.id)!;
      expect([s1.type, s1.level, s1.count]).toEqual([s2.type, s2.level, s2.count]);
      const gen = (a: typeof m1, s: typeof s1) => generateSet({ type: s.type as ExerciseType, level: s.level, params: sectionParams(s) }, s.count, `${a.id}:${s.id}`);
      const strip = (x: ReturnType<typeof gen>) => JSON.stringify(x.map(({ id: _id, ...rest }) => rest));
      expect(strip(gen(m1, s1))).not.toBe(strip(gen(m2, s2)));
    }
  });
  it('monthly assessments include a fresh hymn passage and a different unfamiliar hymn each month', () => {
    const jan = buildAssessment('monthly', '2027-01-31', {}, []);
    const feb = buildAssessment('monthly', '2027-02-28', {}, []);
    const sight = (a: typeof jan) => a.sections.find((s) => s.id === 'hymn-sight')!;
    expect(jan.sections.some((s) => s.id === 'cur-hymn' && s.type === 'hymn-reading')).toBe(true);
    expect(sight(jan).params!.hymn).not.toBe(sight(feb).params!.hymn);
    expect(sectionParams(sight(jan))).toEqual(sight(jan).params);
    // never one of the weekly hymns, so it is genuinely unfamiliar
    expect(WEEKLY_HYMNS.some((h) => h.id === sight(jan).params!.hymn)).toBe(false);
  });
  it('compares latest benchmark with baseline', () => {
    const a1 = buildAssessment('baseline', '2026-12-20', {}, []);
    a1.sections.find((x) => x.id === 'bm-notes')!.result = { accuracy: 0.5, correct: 5, total: 10, attemptId: 'x', selfReported: false };
    a1.status = 'complete';
    const a2 = buildAssessment('monthly', '2027-01-31', {}, []);
    a2.sections.find((x) => x.id === 'bm-notes')!.result = { accuracy: 0.8, correct: 8, total: 10, attemptId: 'y', selfReported: false };
    a2.status = 'complete';
    expect(benchmarkSeries([a2, a1])['bm-notes'].map((p) => p.accuracy)).toEqual([0.5, 0.8]);
    expect(compareWithBaseline([a1, a2])[0].delta).toBeCloseTo(0.3);
  });
});

describe('progress stats', () => {
  const sess = (date: string, status: PracticeSession['status'] = 'completed', done = 1): PracticeSession => ({ id: date, date, challengeDay: 1, mode: 'studio', lessonId: date, startedAt: '', updatedAt: '', durationMinutes: 30, completedAssignmentIds: Array(done).fill('a'), status });
  it('counts streaks and missed days without resetting the challenge', () => {
    const sessions = ['2027-01-01', '2027-01-02', '2027-01-03', '2027-01-05', '2027-01-06'].map((d) => sess(d));
    const p = practicedDates(sessions, []);
    const s = streaks(p, '2027-01-06', '2027-01-01');
    expect(s.current).toBe(2);
    expect(s.longest).toBe(3);
    expect(s.missed).toBe(1);
    expect(s.practiced).toBe(5);
    // Yesterday still counts as an active streak before today's practice
    expect(streaks(p, '2027-01-07', '2027-01-01').current).toBe(2);
    expect(streaks(p, '2027-01-08', '2027-01-01').current).toBe(0);
  });
  it('builds a 365-day calendar with statuses', () => {
    const cal = buildCalendar('2027-01-01', '2027-01-04', [sess('2027-01-01'), sess('2027-01-02', 'partial')], []);
    expect(cal).toHaveLength(365);
    expect(cal[0].status).toBe('completed');
    expect(cal[1].status).toBe('partial');
    expect(cal[2].status).toBe('missed');
    expect(cal[3].status).toBe('today');
    expect(cal[4].status).toBe('upcoming');
    expect(cal.filter((c) => c.assessment === 'final')).toHaveLength(1);
  });
  it('multiple sessions on a day count once', () => {
    const p = practicedDates([sess('2027-01-01'), sess('2027-01-01', 'partial')], []);
    expect(p.size).toBe(1);
  });
  it('separates measured from self-reported series', () => {
    const base = { skillIds: ['x'], total: 10 } as unknown as Attempt;
    const s = dailySeries([{ ...base, date: '2027-01-01', accuracy: 0.5, scoringSource: 'auto' }, { ...base, date: '2027-01-01', accuracy: 1, scoringSource: 'self' }] as Attempt[], () => true);
    expect(s).toHaveLength(2);
    expect(s.map((x) => x.source).sort()).toEqual(['measured', 'self']);
  });
});
