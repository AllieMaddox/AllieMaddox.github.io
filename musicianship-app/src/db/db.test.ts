import 'fake-indexeddb/auto';
import { describe, expect, it, beforeEach } from 'vitest';
import { loadAll, put, replaceAll, clearAll, resetDbConnection, putMany } from './db';
import { makeBackup, parseBackup, ImportError, attemptsCsv, migrate } from './backup';
import type { Attempt } from './schema';
import { SCHEMA_VERSION } from './schema';

const attempt = (id: string, date = '2027-01-02'): Attempt => ({ id, exerciseId: 'e', skillIds: ['A.treble'], type: 'note-id', timestamp: `${date}T10:00:00Z`, date, accuracy: 0.9, correct: 9, total: 10, difficulty: 1, attempts: 1, corrections: 0, scoringSource: 'auto', context: 'practice', unfamiliar: true, assisted: false, applied: false, observations: 'commas, "quotes"' });

describe('persistence', () => {
  beforeEach(async () => { resetDbConnection(); await clearAll(); });

  it('creates defaults and persists records across reloads', async () => {
    const d = await loadAll();
    expect(d.profile.challengeStart).toBe('2027-01-01');
    await put('attempts', attempt('a1'));
    resetDbConnection();
    const d2 = await loadAll();
    expect(d2.attempts.map((a) => a.id)).toEqual(['a1']);
  });

  it('round-trips a full backup', async () => {
    await putMany('attempts', [attempt('a1'), attempt('a2', '2027-01-03')]);
    await put('journal', { id: 'j1', date: '2027-01-02', challengeDay: 2, skillsPracticed: [], learned: 'x', challenged: '', breakthrough: '', observations: '', recordings: [], tags: [], createdAt: '', updatedAt: '' });
    const before = await loadAll();
    const text = JSON.stringify(makeBackup(before));
    await clearAll();
    const restored = parseBackup(text);
    await replaceAll(restored);
    resetDbConnection();
    const after = await loadAll();
    expect(after.attempts.length).toBe(2);
    expect(after.journal[0].learned).toBe('x');
    expect(after.profile).toEqual(before.profile);
  });

  it('rejects invalid imports without touching data', async () => {
    expect(() => parseBackup('not json')).toThrow(ImportError);
    expect(() => parseBackup('{"format":"other"}')).toThrow(/not a Musicianship/);
    expect(() => parseBackup(JSON.stringify({ format: 'musicianship-project-backup', schemaVersion: SCHEMA_VERSION + 1, data: {} }))).toThrow(/newer version/);
    const bad = makeBackup((await loadAll()));
    (bad.data.attempts as unknown[]).push({ id: 5, date: 'nope' });
    expect(() => parseBackup(JSON.stringify(bad))).toThrow(/invalid records/);
  });

  it('migrates older schema versions', () => {
    const old = { format: 'musicianship-project-backup', schemaVersion: 0, data: { profile: { vocalRange: 'A3-E5' }, attempts: [], sessions: [], lessons: [], assessments: [], journal: [], mastery: [] } };
    const d = parseBackup(JSON.stringify(old));
    expect(d.content).toEqual([]);
    expect(d.feedback).toEqual([]);
    expect(d.profile.vocalRange).toEqual([57, 76]);
    expect(() => migrate({}, -1)).toThrow();
  });

  it('exports CSV with escaping', () => {
    const csv = attemptsCsv([attempt('a1')]);
    expect(csv.split('\n')[0]).toContain('accuracyPct');
    expect(csv).toContain('"commas, ""quotes"""');
  });
});
