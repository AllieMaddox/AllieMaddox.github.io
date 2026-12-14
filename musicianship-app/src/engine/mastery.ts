/**
 * Skill mastery engine — deterministic, explainable, and independent of any AI service.
 *
 * Stages (cumulative):
 *  0 Unassessed  no evidence
 *  1 Introduced  some evidence
 *  2 Developing  2+ result sets
 *  3 Accurate    recent accuracy ≥ threshold on ≥ minSessions distinct days, at mastery difficulty
 *  4 Fluent      Accurate + ≥ fluentSessions distinct days + response time within target + unassisted
 *  5 Retained    Fluent + passed a retention check after a gap of ≥ retentionGapDays
 *  6 Applied     Retained + succeeded on unfamiliar practical material, unassisted
 */
import { addDays, daysBetween } from '../lib/dates';
import type { Attempt, HistoryEntry, MasteryEvent, MasteryThresholds, PlacementCategory, SkillMastery, Stage } from '../db/schema';
import { STAGES } from '../db/schema';
import type { Skill } from './curriculum';

export const ACCURATE: Stage = 3;
export const FLUENT: Stage = 4;
export const RETAINED: Stage = 5;

const MAX_HISTORY = 300;
const MAX_EVENTS = 120;

export function stageName(s: number): string {
  return STAGES[s] ?? 'Unknown';
}

export function emptyMastery(skill: Skill): SkillMastery {
  return { skillId: skill.id, stage: 0, peakStage: 0, level: skill.minLevel, levelSince: 0, history: [], retention: [], reviewStep: 0, events: [], evidence: [] };
}

function median(xs: number[]): number | undefined {
  if (!xs.length) return undefined;
  const s = [...xs].sort((a, b) => a - b);
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
}

/** Item-weighted accuracy over the most recent `window` result sets. */
export function recentAccuracy(m: SkillMastery, window: number): number | undefined {
  const recent = m.history.slice(-window);
  const n = recent.reduce((s, e) => s + e.n, 0);
  if (!n) return undefined;
  return recent.reduce((s, e) => s + e.acc * e.n, 0) / n;
}

export interface StageAnalysis {
  stage: Stage;
  recentAcc?: number;
  accurateDays: number;
  practiceDays: number;
  medianRt?: number;
  reasons: string[];
}

/** Compute the stage from evidence. Pure; used by applyAttempt and for explanations in the UI. */
export function analyseStage(m: SkillMastery, skill: Skill, t: MasteryThresholds): StageAnalysis {
  const reasons: string[] = [];
  if (!m.history.length) return { stage: 0, accurateDays: 0, practiceDays: 0, reasons: ['No results yet.'] };
  const recent = m.history.slice(-t.window);
  const recentAcc = recentAccuracy(m, t.window)!;
  const atMasteryLevel = recent.filter((e) => e.level >= Math.min(skill.masteryLevel, skill.maxLevel));
  const accurateDays = new Set(atMasteryLevel.filter((e) => e.acc >= t.accuracy).map((e) => e.date)).size;
  const practiceDays = new Set(recent.map((e) => e.date)).size;
  const rts = recent.map((e) => e.rt).filter((x): x is number => typeof x === 'number');
  const medianRt = median(rts);
  let stage: Stage = m.history.length >= 2 ? 2 : 1;
  const levelOk = m.level >= Math.min(skill.masteryLevel, skill.maxLevel);
  const accurate = levelOk && recentAcc >= t.accuracy && accurateDays >= t.minSessions;
  if (!levelOk) reasons.push(`Working at level ${m.level}; mastery is judged at level ${skill.masteryLevel}.`);
  else if (recentAcc < t.accuracy) reasons.push(`Recent accuracy ${Math.round(recentAcc * 100)}% (target ${Math.round(t.accuracy * 100)}%).`);
  else if (accurateDays < t.minSessions) reasons.push(`Accurate on ${accurateDays} day(s); needs ${t.minSessions} separate days.`);
  if (accurate) stage = 3;
  const rtOk = skill.fluencyMs === undefined || medianRt === undefined || medianRt <= skill.fluencyMs;
  const unassisted = recent.every((e) => !e.assisted);
  const fluent = accurate && practiceDays >= t.fluentSessions && rtOk && unassisted;
  if (accurate && !fluent) {
    if (practiceDays < t.fluentSessions) reasons.push(`Consistent across ${practiceDays} day(s); fluency needs ${t.fluentSessions}.`);
    if (!rtOk) reasons.push(`Median response ${(medianRt! / 1000).toFixed(1)}s; fluency target ${(skill.fluencyMs! / 1000).toFixed(1)}s.`);
    if (!unassisted) reasons.push('Recent results used assistance; fluency requires independent results.');
  }
  if (fluent) stage = 4;
  if (fluent && m.retainedOn) stage = 5;
  else if (fluent) reasons.push(`Retention is confirmed by a successful review after a ${t.retentionGapDays}+ day gap.`);
  if (stage === 5 && m.appliedOn) stage = 6;
  else if (stage === 5) reasons.push('Applied: succeed with this skill inside unfamiliar practical material (e.g. sight-singing) without help.');
  return { stage, recentAcc, accurateDays, practiceDays, medianRt, reasons };
}

function pushEvent(m: SkillMastery, e: MasteryEvent) {
  m.events.push(e);
  if (m.events.length > MAX_EVENTS) m.events.splice(0, m.events.length - MAX_EVENTS);
}

/** Apply one result set to a skill's mastery record. Returns a new record (input untouched). */
export function applyAttempt(prev: SkillMastery, a: Attempt, skill: Skill, t: MasteryThresholds): SkillMastery {
  const m: SkillMastery = structuredClone(prev);
  const gap = m.lastPracticed ? daysBetween(m.lastPracticed, a.date) : null;
  const entry: HistoryEntry = { date: a.date, acc: a.accuracy, n: Math.max(1, a.total), level: a.difficulty, rt: a.responseMs, source: a.scoringSource, assisted: a.assisted, attemptId: a.id };
  m.history.push(entry);
  if (m.history.length > MAX_HISTORY) {
    const cut = m.history.length - MAX_HISTORY;
    m.history.splice(0, cut);
    m.levelSince = Math.max(0, m.levelSince - cut);
  }
  m.evidence = [...m.evidence, a.id].slice(-60);
  if (!m.introducedOn) m.introducedOn = a.date;
  if (a.confidence) m.confidence = a.confidence;

  // ---- Placement sets the working level directly ----
  if (a.context === 'placement' && a.placementLevel !== undefined) {
    const lvl = Math.max(skill.minLevel, Math.min(skill.maxLevel, a.placementLevel));
    if (lvl !== m.level) pushEvent(m, { date: a.date, kind: 'placed', from: m.level, to: lvl });
    m.level = lvl;
    m.levelSince = m.history.length;
  } else {
    // ---- Retention checks ----
    const prevStage = m.stage;
    if (gap !== null && gap >= t.retentionGapDays && prevStage >= ACCURATE) {
      m.retention.push({ date: a.date, gapDays: gap, acc: a.accuracy });
      if (a.accuracy >= t.accuracy) {
        if (prevStage >= FLUENT || m.peakStage >= FLUENT) m.retainedOn = a.date;
      } else {
        pushEvent(m, { date: a.date, kind: 'forgotten', note: `${Math.round(a.accuracy * 100)}% after ${gap} days away` });
        m.retainedOn = undefined;
        m.appliedOn = undefined;
        m.reviewStep = 0;
        if (m.level > skill.minLevel) {
          pushEvent(m, { date: a.date, kind: 'level-down', from: m.level, to: m.level - 1 });
          m.level -= 1;
          m.levelSince = m.history.length - 1;
        }
      }
    }
    // ---- Difficulty adaptation: two consecutive sets at the current level ----
    const atLevel = m.history.slice(m.levelSince).filter((e) => e.level === m.level);
    const last2 = atLevel.slice(-2);
    if (last2.length === 2 && last2.every((e) => e.acc >= t.levelUp) && m.level < skill.maxLevel) {
      pushEvent(m, { date: a.date, kind: 'level-up', from: m.level, to: m.level + 1 });
      m.level += 1;
      m.levelSince = m.history.length;
    } else if (last2.length === 2 && last2.every((e) => e.acc < t.levelDown) && m.level > skill.minLevel) {
      pushEvent(m, { date: a.date, kind: 'level-down', from: m.level, to: m.level - 1 });
      m.level -= 1;
      m.levelSince = m.history.length;
    }
  }

  // ---- Applied ----
  if (a.applied && !a.assisted && a.accuracy >= t.applied && m.retainedOn) m.appliedOn = a.date;

  // ---- Stage ----
  const before = m.stage;
  let stage = analyseStage(m, skill, t).stage;
  if (a.context === 'placement' && a.placedOut) stage = Math.max(stage, ACCURATE) as Stage;
  // Placed-out skills keep Accurate until real evidence (non-placement) says otherwise.
  if (a.context === 'placement' && !a.placedOut && m.placement && before >= ACCURATE && stage < before) stage = before;
  m.stage = stage;
  if (stage > before) pushEvent(m, { date: a.date, kind: 'stage-up', from: before, to: stage });
  else if (stage < before) pushEvent(m, { date: a.date, kind: 'stage-down', from: before, to: stage });
  if (stage > m.peakStage) m.peakStage = stage;

  // ---- Spaced review ----
  const ladder = t.reviewIntervals.length ? t.reviewIntervals : [1];
  if (a.accuracy >= t.accuracy) {
    if (m.lastReviewAdvance !== a.date) {
      m.reviewStep = Math.min(m.reviewStep + 1, ladder.length - 1);
      m.lastReviewAdvance = a.date;
    }
  } else {
    m.reviewStep = Math.max(0, m.reviewStep - 2);
  }
  // Skills still being learned come back within two days.
  const step = stage < ACCURATE ? Math.min(m.reviewStep, 1) : m.reviewStep;
  if (a.context === 'placement' && a.placedOut) m.reviewStep = Math.max(m.reviewStep, 3);
  const interval = a.context === 'placement' && a.placedOut ? Math.max(ladder[Math.min(3, ladder.length - 1)], 3) : ladder[step];
  m.lastPracticed = a.date;
  m.nextReview = addDays(a.date, interval);
  return m;
}

/** Mark that a retained skill has been applied in unfamiliar practical material. */
export function applyApplication(prev: SkillMastery, a: Attempt, skill: Skill, t: MasteryThresholds): SkillMastery {
  if (!a.applied || a.assisted || a.accuracy < t.applied || !prev.retainedOn) return prev;
  const m = structuredClone(prev);
  m.appliedOn = a.date;
  const stage = analyseStage(m, skill, t).stage;
  if (stage > m.stage) pushEvent(m, { date: a.date, kind: 'stage-up', from: m.stage, to: stage });
  m.stage = stage;
  if (stage > m.peakStage) m.peakStage = stage;
  return m;
}

export function setPlacement(prev: SkillMastery, level: number, category: PlacementCategory, date: string): SkillMastery {
  return { ...prev, placement: { level, category, date } };
}

/** Rebuild a skill's mastery from its full attempt history (used after imports and for verification). */
export function recomputeMastery(skill: Skill, attempts: Attempt[], t: MasteryThresholds, placement?: SkillMastery['placement']): SkillMastery {
  let m = emptyMastery(skill);
  if (placement) m.placement = placement;
  const sorted = [...attempts].sort((a, b) => a.timestamp.localeCompare(b.timestamp));
  for (const a of sorted) {
    if (a.skillIds[0] === skill.id || a.skillIds.includes(skill.id)) m = applyAttempt(m, a, skill, t);
  }
  return m;
}

export function isDue(m: SkillMastery, today: string): boolean {
  return !!m.nextReview && m.nextReview <= today;
}

export function overdueDays(m: SkillMastery, today: string): number {
  return m.nextReview ? Math.max(0, daysBetween(m.nextReview, today)) : 0;
}

/** Prerequisite satisfied: reached Accurate at some point, or placed out / brief review at placement. */
export function prerequisiteSatisfied(m: SkillMastery | undefined): boolean {
  if (!m) return false;
  if (m.peakStage >= ACCURATE) return true;
  return m.placement?.category === 'skip' || m.placement?.category === 'review';
}
