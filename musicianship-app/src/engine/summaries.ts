/**
 * Weekly / monthly summaries built only from recorded data. Nothing is invented: every sentence is
 * derived from sessions, attempts, mastery events and the learner's own journal text.
 */
import type { AppData } from '../db/schema';
import { addDays, daysBetween, formatShort, monthKey, weekStart } from '../lib/dates';
import { SKILL_BY_ID, TRACKS } from './curriculum';
import { STAGES } from '../db/schema';

export interface PeriodSummary {
  from: string;
  to: string;
  daysPractised: number;
  daysInPeriod: number;
  minutes: number;
  sessions: number;
  measured: { track: string; accuracy: number; n: number }[];
  selfReported: number;
  external: number;
  milestones: string[];
  mostPractised: { skill: string; sets: number }[];
  journalHighlights: { date: string; text: string; kind: 'breakthrough' | 'challenge' | 'learned' }[];
  confidence?: number;
}

export function periodSummary(d: AppData, from: string, to: string): PeriodSummary {
  const inP = (x: string) => x >= from && x <= to;
  const sessions = d.sessions.filter((s) => inP(s.date));
  const attempts = d.attempts.filter((a) => inP(a.date) && a.context !== 'placement');
  const days = new Set([...sessions.map((s) => s.date), ...attempts.map((a) => a.date)]);
  const byTrack: Record<string, { s: number; n: number }> = {};
  for (const a of attempts) {
    if (a.scoringSource !== 'auto') continue;
    const sk = SKILL_BY_ID[a.skillIds[0]];
    if (!sk) continue;
    const t = (byTrack[sk.track] ??= { s: 0, n: 0 });
    t.s += a.accuracy * Math.max(1, a.total); t.n += Math.max(1, a.total);
  }
  const counts = new Map<string, number>();
  for (const a of attempts) counts.set(a.skillIds[0], (counts.get(a.skillIds[0]) ?? 0) + 1);
  const milestones: string[] = [];
  for (const m of d.mastery) {
    for (const e of m.events) {
      if (!inP(e.date)) continue;
      const name = SKILL_BY_ID[m.skillId]?.name ?? m.skillId;
      if (e.kind === 'stage-up') milestones.push(`${formatShort(e.date)}: ${name} reached ${STAGES[e.to!]}`);
      if (e.kind === 'level-up') milestones.push(`${formatShort(e.date)}: ${name} moved to level ${e.to}`);
      if (e.kind === 'forgotten') milestones.push(`${formatShort(e.date)}: ${name} needed a refresher`);
    }
  }
  const journal = d.journal.filter((j) => inP(j.date)).sort((a, b) => a.date.localeCompare(b.date));
  const highlights: PeriodSummary['journalHighlights'] = [];
  for (const j of journal) {
    if (j.breakthrough.trim()) highlights.push({ date: j.date, text: j.breakthrough.trim(), kind: 'breakthrough' });
    if (j.challenged.trim()) highlights.push({ date: j.date, text: j.challenged.trim(), kind: 'challenge' });
  }
  const conf = journal.map((j) => j.confidence).filter((x): x is number => typeof x === 'number');
  return {
    from, to,
    daysPractised: days.size,
    daysInPeriod: daysBetween(from, to) + 1,
    minutes: sessions.reduce((s, x) => s + (x.durationMinutes || 0), 0),
    sessions: sessions.length,
    measured: Object.entries(byTrack).map(([t, v]) => ({ track: TRACKS[t as 'A'].name, accuracy: v.s / v.n, n: v.n })),
    selfReported: attempts.filter((a) => a.scoringSource === 'self').length,
    external: attempts.filter((a) => a.scoringSource === 'external').length,
    milestones: milestones.sort(),
    mostPractised: [...counts.entries()].sort((a, b) => b[1] - a[1]).slice(0, 3).map(([id, n]) => ({ skill: SKILL_BY_ID[id]?.name ?? id, sets: n })),
    journalHighlights: highlights.slice(-6),
    confidence: conf.length ? Math.round((conf.reduce((a, b) => a + b, 0) / conf.length) * 10) / 10 : undefined,
  };
}

export function weekRange(ymd: string): [string, string] {
  const s = weekStart(ymd);
  return [s, addDays(s, 6)];
}

export function monthRange(ymd: string): [string, string] {
  const mk = monthKey(ymd);
  const start = `${mk}-01`;
  let end = start;
  while (monthKey(addDays(end, 1)) === mk) end = addDays(end, 1);
  return [start, end];
}

/** Plain-text summary (for copying into notes or sharing after selection). */
export function summaryText(s: PeriodSummary, title: string): string {
  const lines = [title, `${formatShort(s.from)} – ${formatShort(s.to)}`, `Practised ${s.daysPractised} of ${s.daysInPeriod} days · ${s.minutes} minutes · ${s.sessions} sessions`];
  if (s.measured.length) lines.push('Measured accuracy: ' + s.measured.map((m) => `${m.track} ${Math.round(m.accuracy * 100)}%`).join(', '));
  if (s.selfReported) lines.push(`${s.selfReported} self-assessed result set(s) (not included above)`);
  if (s.milestones.length) lines.push('Milestones:', ...s.milestones.map((m) => `• ${m}`));
  return lines.join('\n');
}
