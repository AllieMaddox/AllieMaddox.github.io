import { describe, expect, it } from 'vitest';
import { summarize, median } from '../components/exercise/ExerciseRunner';
import { runToAttempt, skillForType, withProfile } from './practice';
import { generateSet } from '../exercises/registry';
import { scoreResponse } from '../exercises/scoring';
import { periodSummary, monthRange, weekRange } from '../engine/summaries';
import { toCsv, feedbackCsv } from '../db/backup';
import { defaultProfile, defaultSettings, type AppData } from '../db/schema';

const empty = (): AppData => ({ profile: defaultProfile(), settings: defaultSettings(), attempts: [], mastery: [], sessions: [], lessons: [], assessments: [], journal: [], content: [], feedback: [] });

describe('run results → attempts', () => {
  it('computes accuracy, median time of correct timed items and source', () => {
    const items = generateSet({ type: 'note-id', level: 2 }, 4, 'seed');
    const answers = items.map((it, i) => (i < 3 && it.input.kind === 'note-name' ? it.input.answer : { letter: 'Z', acc: 0 }));
    const scores = items.map((it, i) => scoreResponse(it, answers[i]));
    const r = summarize(items, scores, answers, [1000, 3000, 2000, 500], false, 0);
    expect(r.total).toBe(4);
    expect(r.correct).toBe(3);
    expect(r.accuracy).toBeCloseTo(0.75);
    expect(r.medianMs).toBe(2000);
    expect(r.scoringSource).toBe('auto');
    const a = runToAttempt(r, { skillId: 'A.treble', type: 'note-id', level: 2, context: 'practice', exerciseId: 'x' });
    expect(a.accuracy).toBe(0.75);
    expect(a.applied).toBe(false);
    expect(a.scoringSource).toBe('auto');
  });
  it('skipped items are excluded, not scored as wrong', () => {
    const items = generateSet({ type: 'steps', level: 1 }, 3, 's');
    const s0 = scoreResponse(items[0], items[0].input.kind === 'choice' ? items[0].input.answer : null);
    const r = summarize(items, [s0, null, null], [], [800, 0, 0], false, 0);
    expect(r.total).toBe(1);
    expect(r.skipped).toBe(2);
    expect(r.accuracy).toBe(1);
  });
  it('an unassisted sight-singing first attempt is application evidence; with labels it is assisted and not applied', () => {
    const items = generateSet({ type: 'sight-singing', level: 2 }, 1, 'ss');
    const v = { score: 0.9, firstRating: 0.9, trouble: [], startHelp: 'tonic', correctiveReps: 0, labelsShown: false };
    const r = summarize(items, [scoreResponse(items[0], v)], [v], [0], false, 0);
    expect(r.scoringSource).toBe('self');
    expect(runToAttempt(r, { skillId: 'E.stepwise', type: 'sight-singing', level: 2, context: 'practice', exerciseId: 'e' }).applied).toBe(true);
    const r2 = summarize(items, [scoreResponse(items[0], { ...v, labelsShown: true })], [{ ...v, labelsShown: true }], [0], true, 0);
    const a2 = runToAttempt(r2, { skillId: 'E.stepwise', type: 'sight-singing', level: 2, context: 'practice', exerciseId: 'e' });
    expect(a2.assisted).toBe(true);
    expect(a2.applied).toBe(false);
  });
  it('median and helpers', () => {
    expect(median([])).toBeUndefined();
    expect(median([3, 1, 2])).toBe(2);
    expect(median([1, 2, 3, 4])).toBe(3);
    expect(skillForType('interval-aural', 2, { direction: 'harmonic' })).toBe('C.intervals.harmonic');
    expect(withProfile({ range: [50, 70] }, defaultProfile()).range).toEqual([50, 70]);
    expect(withProfile(undefined, defaultProfile()).range).toEqual([57, 76]);
  });
});

describe('summaries', () => {
  it('report only recorded data, and keep self-reported results out of measured accuracy', () => {
    const d = empty();
    const base = { exerciseId: 'e', skillIds: ['A.treble'], type: 'note-id' as const, timestamp: '2027-01-04T10:00:00Z', difficulty: 2, attempts: 1, corrections: 0, context: 'practice' as const, unfamiliar: true, assisted: false, applied: false };
    d.attempts.push({ ...base, id: 'a1', date: '2027-01-04', accuracy: 0.8, correct: 8, total: 10, scoringSource: 'auto' });
    d.attempts.push({ ...base, id: 'a2', date: '2027-01-05', accuracy: 0.2, correct: 1, total: 5, scoringSource: 'self', skillIds: ['A.treble'] });
    const [from, to] = weekRange('2027-01-06');
    expect(from).toBe('2027-01-04');
    expect(to).toBe('2027-01-10');
    const s = periodSummary(d, from, to);
    expect(s.daysPractised).toBe(2);
    expect(s.measured).toHaveLength(1);
    expect(s.measured[0].accuracy).toBeCloseTo(0.8);
    expect(s.selfReported).toBe(1);
    expect(s.journalHighlights).toHaveLength(0);
    expect(s.minutes).toBe(0);
  });
  it('month ranges handle February in leap and non-leap years', () => {
    expect(monthRange('2027-02-10')).toEqual(['2027-02-01', '2027-02-28']);
    expect(monthRange('2028-02-10')).toEqual(['2028-02-01', '2028-02-29']);
    expect(monthRange('2027-12-31')).toEqual(['2027-12-01', '2027-12-31']);
  });
});

describe('CSV export', () => {
  it('escapes quotes/commas and neutralises formula injection', () => {
    const csv = toCsv([{ a: '=HYPERLINK("x")', b: 'one, two', c: 5 }], ['a', 'b', 'c']);
    expect(csv.split('\n')[1]).toBe(`"'=HYPERLINK(""x"")","one, two",5`);
    const d = empty();
    d.feedback.push({ id: 'f', date: '2027-01-02', feature: 'Interval training', context: '', observation: '+1 bug', friction: '', missing: '', improvement: '', educationalImpact: '', classification: 'product', severity: 'low', priority: 'P3', evidence: '', status: 'open', createdAt: '', updatedAt: '' });
    expect(feedbackCsv(d)).toContain("'+1 bug");
  });
});
