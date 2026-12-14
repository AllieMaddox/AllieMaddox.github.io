import { describe, expect, it } from 'vitest';
import { applyAttempt, emptyMastery, analyseStage, recomputeMastery, prerequisiteSatisfied, isDue, applyApplication } from './mastery';
import { getSkill, validateGraph, SKILLS } from './curriculum';
import { DEFAULT_THRESHOLDS, type Attempt, type SkillMastery } from '../db/schema';
import { addDays } from '../lib/dates';

const T = DEFAULT_THRESHOLDS;
const skill = getSkill('D.intervals'); // masteryLevel 4, fluencyMs 5000, levels 1..5
let n = 0;
function att(date: string, accuracy: number, level: number, extra: Partial<Attempt> = {}): Attempt {
  n++;
  return { id: `a${n}`, exerciseId: 'x', skillIds: [skill.id], type: 'interval-written', timestamp: `${date}T10:00:${String(n % 60).padStart(2, '0')}Z`, date, accuracy, correct: Math.round(accuracy * 10), total: 10, responseMs: 3000, difficulty: level, attempts: 1, corrections: 0, scoringSource: 'auto', context: 'practice', unfamiliar: true, assisted: false, applied: false, ...extra };
}
function run(m: SkillMastery, list: Attempt[]) { return list.reduce((acc, a) => applyAttempt(acc, a, skill, T), m); }

describe('curriculum graph', () => {
  it('is acyclic with known prerequisites', () => {
    expect(validateGraph()).toHaveLength(SKILLS.length);
  });
  it('every skill level range is valid', () => {
    for (const s of SKILLS) {
      expect(s.minLevel).toBeLessThanOrEqual(s.maxLevel);
      expect(s.masteryLevel).toBeGreaterThanOrEqual(s.minLevel);
      expect(s.masteryLevel).toBeLessThanOrEqual(s.maxLevel);
    }
  });
  it('detects cycles', () => {
    const a = { ...getSkill('A.treble'), id: 'x', prerequisites: ['y'] };
    const b = { ...getSkill('A.treble'), id: 'y', prerequisites: ['x'] };
    expect(() => validateGraph([a, b])).toThrow(/Cycle/);
  });
});

describe('mastery stages', () => {
  it('starts unassessed and becomes introduced after one result', () => {
    const m = run(emptyMastery(skill), [att('2027-01-01', 0.5, 1)]);
    expect(m.stage).toBe(1);
  });

  it('does not treat a single perfect score as mastery', () => {
    const m = run({ ...emptyMastery(skill), level: 4 }, [att('2027-01-01', 1, 4)]);
    expect(m.stage).toBeLessThan(3);
  });

  it('raises difficulty after two strong sets and lowers after two weak sets', () => {
    let m = run(emptyMastery(skill), [att('2027-01-01', 0.95, 1), att('2027-01-01', 0.92, 1)]);
    expect(m.level).toBe(2);
    m = run(m, [att('2027-01-02', 0.4, 2), att('2027-01-02', 0.5, 2)]);
    expect(m.level).toBe(1);
    expect(m.events.map((e) => e.kind)).toContain('level-down');
  });

  it('requires accuracy on separate days at mastery difficulty for Accurate', () => {
    let m: SkillMastery = { ...emptyMastery(skill), level: 4, levelSince: 0 };
    m = run(m, [att('2027-01-01', 0.88, 4), att('2027-01-01', 0.87, 4)]);
    expect(m.stage).toBe(2);
    m = run(m, [att('2027-01-02', 0.9, 4)]);
    expect(m.stage).toBe(3);
  });

  it('requires speed for Fluent', () => {
    let m: SkillMastery = { ...emptyMastery(skill), level: 5, levelSince: 0 };
    m = run(m, ['2027-01-01', '2027-01-02', '2027-01-03'].map((d) => att(d, 0.9, 5, { responseMs: 9000 })));
    expect(m.stage).toBe(3);
    expect(analyseStage(m, skill, T).reasons.join(' ')).toMatch(/Median response/);
    m = run(m, ['2027-01-04', '2027-01-05', '2027-01-06'].map((d) => att(d, 0.9, 5, { responseMs: 2500 })));
    expect(m.stage).toBe(4);
  });

  it('requires a delayed successful review for Retained, and unfamiliar application for Applied', () => {
    let m: SkillMastery = { ...emptyMastery(skill), level: 5, levelSince: 0 };
    m = run(m, ['2027-01-01', '2027-01-02', '2027-01-03'].map((d) => att(d, 0.95, 5)));
    expect(m.stage).toBe(4);
    m = run(m, [att('2027-01-12', 0.9, 5)]);
    expect(m.stage).toBe(5);
    expect(m.retainedOn).toBe('2027-01-12');
    m = applyApplication(m, att('2027-01-13', 0.9, 5, { applied: true }), skill, T);
    expect(m.stage).toBe(6);
    const assisted = applyApplication({ ...m, appliedOn: undefined, stage: 5 }, att('2027-01-14', 0.9, 5, { applied: true, assisted: true }), skill, T);
    expect(assisted.appliedOn).toBeUndefined();
  });

  it('handles forgetting: schedules review, keeps peak stage, lowers level', () => {
    let m: SkillMastery = { ...emptyMastery(skill), level: 5, levelSince: 0 };
    m = run(m, ['2027-01-01', '2027-01-02', '2027-01-03'].map((d) => att(d, 0.95, 5)));
    expect(m.peakStage).toBe(4);
    m = run(m, [att('2027-02-01', 0.4, 5)]);
    expect(m.events.some((e) => e.kind === 'forgotten')).toBe(true);
    expect(m.peakStage).toBe(4);
    expect(m.stage).toBeLessThan(4);
    expect(m.level).toBe(4);
    expect(m.nextReview).toBe('2027-02-02');
  });

  it('spaces reviews further apart as results stay strong (once per day)', () => {
    let m: SkillMastery = { ...emptyMastery(skill), level: 5, levelSince: 0 };
    m = run(m, [att('2027-01-01', 0.9, 5), att('2027-01-01', 0.9, 5)]);
    expect(m.reviewStep).toBe(1);
    let d = '2027-01-02';
    for (let i = 0; i < 4; i++) { m = run(m, [att(d, 0.95, 5)]); d = m.nextReview!; }
    expect(m.reviewStep).toBe(5);
    expect(isDue(m, addDays(m.lastPracticed!, 1))).toBe(false);
    expect(isDue(m, m.nextReview!)).toBe(true);
  });

  it('placement sets level and marks placed-out skills as Accurate with a retention check', () => {
    const m = run(emptyMastery(skill), [att('2026-12-20', 1, 5, { context: 'placement', placementLevel: 5, placedOut: true })]);
    expect(m.level).toBe(5);
    expect(m.stage).toBe(3);
    expect(m.nextReview).toBe('2026-12-27');
    expect(prerequisiteSatisfied(m)).toBe(true);
  });

  it('recompute from history equals incremental application', () => {
    const list = [att('2027-01-01', 0.95, 1), att('2027-01-01', 0.95, 1), att('2027-01-03', 0.7, 2), att('2027-01-05', 0.92, 2)];
    const inc = run(emptyMastery(skill), list);
    const rec = recomputeMastery(skill, list, T);
    expect(rec.stage).toBe(inc.stage);
    expect(rec.level).toBe(inc.level);
    expect(rec.nextReview).toBe(inc.nextReview);
  });
});
