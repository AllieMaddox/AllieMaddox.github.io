import type { Assessment, Attempt, PracticeSession, SkillMastery, JournalEntry } from '../db/schema';
import { addDays, allChallengeDates, challengeDay, daysBetween, monthKey, scheduledAssessment, type AssessmentKind } from '../lib/dates';
import { getSkill, SKILL_BY_ID } from './curriculum';
import { recentAccuracy } from './mastery';

export type DayStatus = 'upcoming' | 'today' | 'completed' | 'partial' | 'missed';

/** Dates on which the learner practised (any mode, any amount — all modes count toward participation). */
export function practicedDates(sessions: PracticeSession[], attempts: Attempt[]): Set<string> {
  const s = new Set<string>();
  for (const x of sessions) if (x.completedAssignmentIds.length > 0 || x.status === 'completed') s.add(x.date);
  for (const a of attempts) if (a.context !== 'placement') s.add(a.date);
  return s;
}

export function dayStatus(date: string, today: string, sessions: PracticeSession[], practiced: Set<string>): DayStatus {
  const daySessions = sessions.filter((s) => s.date === date);
  if (daySessions.some((s) => s.status === 'completed')) return 'completed';
  if (practiced.has(date)) return 'partial';
  if (date === today) return 'today';
  if (date > today) return 'upcoming';
  return 'missed';
}

export interface CalendarDay {
  date: string;
  day: number;
  status: DayStatus;
  assessment: AssessmentKind | null;
  minutes: number;
}

export function buildCalendar(start: string, today: string, sessions: PracticeSession[], attempts: Attempt[]): CalendarDay[] {
  const practiced = practicedDates(sessions, attempts);
  const mins = new Map<string, number>();
  for (const s of sessions) mins.set(s.date, (mins.get(s.date) ?? 0) + (s.durationMinutes || 0));
  return allChallengeDates(start).map((d, i) => ({ date: d, day: i + 1, status: dayStatus(d, today, sessions, practiced), assessment: scheduledAssessment(d, start), minutes: mins.get(d) ?? 0 }));
}

export interface StreakInfo { current: number; longest: number; practiced: number; missed: number }

/** Streaks count consecutive practised calendar days; a missed day breaks the streak but never resets the challenge. */
export function streaks(practiced: Set<string>, today: string, start: string): StreakInfo {
  let current = 0;
  let d = practiced.has(today) ? today : addDays(today, -1);
  while (practiced.has(d)) { current++; d = addDays(d, -1); }
  const sorted = [...practiced].sort();
  let longest = 0, run = 0, prev: string | null = null;
  for (const x of sorted) {
    run = prev && daysBetween(prev, x) === 1 ? run + 1 : 1;
    longest = Math.max(longest, run);
    prev = x;
  }
  const day = challengeDay(today, start);
  const elapsed = day === null ? 365 : Math.max(0, day - 1); // completed days before today
  let practicedInChallenge = 0, missed = 0;
  for (let i = 0; i < elapsed; i++) {
    const dt = addDays(start, i);
    if (practiced.has(dt)) practicedInChallenge++; else missed++;
  }
  if (day !== null && day >= 1 && practiced.has(today)) practicedInChallenge++;
  return { current, longest, practiced: practicedInChallenge, missed };
}

export function totalMinutes(sessions: PracticeSession[]): number {
  return sessions.reduce((s, x) => s + (x.durationMinutes || 0), 0);
}

export function weekConsistency(today: string, practiced: Set<string>, sessions: PracticeSession[]): { date: string; practiced: boolean; minutes: number }[] {
  return Array.from({ length: 7 }, (_, i) => {
    const d = addDays(today, i - 6);
    const minutes = sessions.filter((s) => s.date === d).reduce((a, s) => a + s.durationMinutes, 0);
    return { date: d, practiced: practiced.has(d), minutes };
  });
}

export interface SeriesPoint { date: string; value: number; source: 'measured' | 'self' | 'external'; n: number }

/** Daily series for a metric across attempts matching a filter. */
export function dailySeries(attempts: Attempt[], filter: (a: Attempt) => boolean, metric: 'accuracy' | 'responseMs' = 'accuracy'): SeriesPoint[] {
  const groups = new Map<string, { sum: number; n: number; src: SeriesPoint['source'] }>();
  for (const a of attempts) {
    if (!filter(a)) continue;
    const v = metric === 'accuracy' ? a.accuracy : a.responseMs;
    if (v === undefined) continue;
    const src: SeriesPoint['source'] = a.scoringSource === 'auto' ? 'measured' : a.scoringSource === 'self' ? 'self' : 'external';
    const key = `${a.date}|${src}`;
    const g = groups.get(key) ?? { sum: 0, n: 0, src };
    const w = metric === 'accuracy' ? Math.max(1, a.total) : 1;
    g.sum += v * w; g.n += w;
    groups.set(key, g);
  }
  return [...groups.entries()].map(([k, g]) => ({ date: k.split('|')[0], value: g.sum / g.n, source: g.src, n: g.n })).sort((a, b) => a.date.localeCompare(b.date));
}

export function monthlyTrends(attempts: Attempt[], sessions: PracticeSession[], practiced: Set<string>): { month: string; days: number; minutes: number; accuracyByTrack: Record<string, number | undefined> }[] {
  const months = new Set<string>([...attempts.map((a) => monthKey(a.date)), ...sessions.map((s) => monthKey(s.date))]);
  return [...months].sort().map((mo) => {
    const days = [...practiced].filter((d) => monthKey(d) === mo).length;
    const minutes = sessions.filter((s) => monthKey(s.date) === mo).reduce((a, s) => a + s.durationMinutes, 0);
    const byTrack: Record<string, { s: number; n: number }> = {};
    for (const a of attempts) {
      if (monthKey(a.date) !== mo || a.scoringSource !== 'auto') continue;
      const sk = SKILL_BY_ID[a.skillIds[0]];
      if (!sk) continue;
      const t = (byTrack[sk.track] ??= { s: 0, n: 0 });
      t.s += a.accuracy * Math.max(1, a.total); t.n += Math.max(1, a.total);
    }
    const accuracyByTrack: Record<string, number | undefined> = {};
    for (const tr of ['A', 'B', 'C', 'D', 'E', 'F']) accuracyByTrack[tr] = byTrack[tr] ? byTrack[tr].s / byTrack[tr].n : undefined;
    return { month: mo, days, minutes, accuracyByTrack };
  });
}

export function strengthsAndWeaknesses(mastery: SkillMastery[], window: number): { strengths: { id: string; acc: number; stage: number }[]; weaknesses: { id: string; acc: number; stage: number }[] } {
  const rows = mastery.filter((m) => m.history.length >= 2).map((m) => ({ id: m.skillId, acc: recentAccuracy(m, window) ?? 0, stage: m.stage }));
  const strengths = rows.filter((r) => r.stage >= 3 || r.acc >= 0.9).sort((a, b) => b.stage - a.stage || b.acc - a.acc).slice(0, 4);
  const weaknesses = rows.filter((r) => r.stage <= 3 && r.acc < 0.85 && !strengths.some((s) => s.id === r.id)).sort((a, b) => a.acc - b.acc).slice(0, 4);
  return { strengths, weaknesses };
}

export interface Breakthrough { date: string; text: string; source: 'measured' | 'journal' }

export function recentBreakthroughs(mastery: SkillMastery[], journal: JournalEntry[], today: string, days = 14): Breakthrough[] {
  const out: Breakthrough[] = [];
  const stages = ['Unassessed', 'Introduced', 'Developing', 'Accurate', 'Fluent', 'Retained', 'Applied'];
  for (const m of mastery) {
    const name = SKILL_BY_ID[m.skillId]?.name ?? m.skillId;
    for (const e of m.events) {
      if (daysBetween(e.date, today) > days || daysBetween(e.date, today) < 0) continue;
      if (e.kind === 'stage-up' && (e.to ?? 0) >= 3) out.push({ date: e.date, text: `${name}: reached ${stages[e.to!]}`, source: 'measured' });
      if (e.kind === 'level-up') out.push({ date: e.date, text: `${name}: moved up to level ${e.to}`, source: 'measured' });
    }
  }
  for (const j of journal) if (j.breakthrough.trim() && daysBetween(j.date, today) <= days && daysBetween(j.date, today) >= 0) out.push({ date: j.date, text: j.breakthrough.trim(), source: 'journal' });
  return out.sort((a, b) => b.date.localeCompare(a.date)).slice(0, 8);
}

export function upcomingFromToday(today: string, start: string, assessments: Assessment[], count = 3): { date: string; kind: AssessmentKind; done: boolean }[] {
  const out: { date: string; kind: AssessmentKind; done: boolean }[] = [];
  let d = daysBetween(start, today) < 0 ? start : today;
  while (out.length < count && challengeDay(d, start) !== null) {
    const k = scheduledAssessment(d, start);
    if (k) out.push({ date: d, kind: k, done: assessments.some((a) => a.scheduledDate === d && a.status === 'complete') });
    d = addDays(d, 1);
  }
  return out;
}

export { getSkill };
