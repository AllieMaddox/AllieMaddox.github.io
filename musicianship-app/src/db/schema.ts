/**
 * Persistent data model. Every record type is versioned through SCHEMA_VERSION; exports carry the
 * version and are migrated on import (see db/backup.ts).
 */
import type { ExerciseConfig, ExerciseType } from '../exercises/types';
import type { AssessmentKind } from '../lib/dates';

export const SCHEMA_VERSION = 1;

export type PracticeMode = 'studio' | 'travel' | 'minimum' | 'silent';
export const PRACTICE_MODES: PracticeMode[] = ['studio', 'travel', 'minimum', 'silent'];
export const MODE_INFO: Record<PracticeMode, { label: string; minutes: number; blurb: string }> = {
  studio: { label: 'Studio', minutes: 42, blurb: 'Playground Sessions, hymn of the week, a fresh sight-read, then documentation.' },
  travel: { label: 'Travel', minutes: 15, blurb: 'No piano needed. Hymn study away from the keyboard, phone + VoiceNerd.' },
  minimum: { label: 'Minimum', minutes: 5, blurb: 'One priority skill + today’s hymn step.' },
  silent: { label: 'Silent', minutes: 12, blurb: 'No singing aloud. Digital piano with headphones, or silent fingering.' },
};

export type TrackId = 'A' | 'B' | 'C' | 'D' | 'E' | 'F';

export interface MasteryThresholds {
  /** recent accuracy needed for "Accurate" */
  accuracy: number;
  /** distinct practice days of accurate evidence for "Accurate" */
  minSessions: number;
  /** distinct days for "Fluent" */
  fluentSessions: number;
  /** accuracy at current level to step difficulty up (two consecutive sets) */
  levelUp: number;
  /** accuracy to step difficulty down (two consecutive sets) */
  levelDown: number;
  /** gap in days that makes a practice a retention check */
  retentionGapDays: number;
  /** accuracy needed on unfamiliar application material for "Applied" */
  applied: number;
  /** spaced-review ladder in days */
  reviewIntervals: number[];
  /** number of recent result sets considered */
  window: number;
}

export const DEFAULT_THRESHOLDS: MasteryThresholds = {
  accuracy: 0.85,
  minSessions: 2,
  fluentSessions: 3,
  levelUp: 0.9,
  levelDown: 0.6,
  retentionGapDays: 7,
  applied: 0.8,
  reviewIntervals: [1, 2, 4, 7, 14, 30, 60],
  window: 5,
};

export interface UserProfile {
  id: 'profile';
  schemaVersion: number;
  challengeStart: string;
  /** midi low/high */
  vocalRange: [number, number];
  vocalRangeSet: boolean;
  practice: { defaultMode: PracticeMode };
  placementStatus: 'not-started' | 'in-progress' | 'complete' | 'skipped';
  placementCompletedAt?: string;
  learning: { minorSolfege: 'do' | 'la'; showSolfegeLabels: boolean };
  createdAt: string;
}

export interface Settings {
  id: 'settings';
  theme: 'system' | 'light' | 'dark';
  thresholds: MasteryThresholds;
  accessibility: { reducedMotion: boolean; largeNotation: boolean };
  voiceNerdUrl: string;
  /** measured tap latency compensation (ms) */
  tapLatencyMs: number;
  publishing: { reelsPerWeek: number; days: number[] };
  lastBackupAt?: string;
  backupReminderDays: number;
  /** Hymn-of-the-week preferences: your own hymns by week number, and practice steps you have already mastered. */
  hymn: HymnPrefs;
}

export interface HymnPrefs {
  /** week number → a hymn from your own hymnal (number and/or title) */
  substitutes: Record<string, string>;
  /** at-the-piano steps (0–5) replaced by sight-reading an unfamiliar hymn */
  skipSteps: number[];
}

export type ScoringSource = 'auto' | 'self' | 'external';
export type AttemptContext = 'practice' | 'lab' | 'placement' | 'assessment';

/** One completed exercise set (the ExerciseResult of the spec). */
export interface Attempt {
  id: string;
  exerciseId: string;
  sessionId?: string;
  assessmentId?: string;
  assignmentId?: string;
  skillIds: string[];
  type: ExerciseType | 'companion' | 'manual';
  timestamp: string;
  date: string;
  /** 0..1 */
  accuracy: number;
  correct: number;
  total: number;
  /** median response time per item (ms) when meaningful */
  responseMs?: number;
  difficulty: number;
  /** number of tries on the set (1 = first attempt) */
  attempts: number;
  corrections: number;
  scoringSource: ScoringSource;
  context: AttemptContext;
  /** fresh material never seen before (generated) */
  unfamiliar: boolean;
  /** used external help (piano reference, demonstration, solfège labels) */
  assisted: boolean;
  /** applied the skill in a practical/unfamiliar context (e.g. sight-singing) */
  applied: boolean;
  firstAttempt?: boolean;
  tempo?: number;
  confidence?: number;
  observations?: string;
  detail?: Record<string, number | string | boolean>;
  /** placement only */
  placementLevel?: number;
  placedOut?: boolean;
  companion?: { feature: string; difficulty?: string; questions?: number; minutes?: number };
}

export const STAGES = ['Unassessed', 'Introduced', 'Developing', 'Accurate', 'Fluent', 'Retained', 'Applied'] as const;
export type Stage = 0 | 1 | 2 | 3 | 4 | 5 | 6;

export interface HistoryEntry {
  date: string;
  acc: number;
  n: number;
  level: number;
  rt?: number;
  source: ScoringSource;
  assisted: boolean;
  attemptId: string;
}

export interface MasteryEvent {
  date: string;
  kind: 'stage-up' | 'stage-down' | 'level-up' | 'level-down' | 'forgotten' | 'placed';
  from?: number;
  to?: number;
  note?: string;
}

export interface SkillMastery {
  skillId: string;
  stage: Stage;
  peakStage: Stage;
  level: number;
  /** index into history where the current level started */
  levelSince: number;
  history: HistoryEntry[];
  retention: { date: string; gapDays: number; acc: number }[];
  lastPracticed?: string;
  nextReview?: string;
  reviewStep: number;
  lastReviewAdvance?: string;
  retainedOn?: string;
  appliedOn?: string;
  introducedOn?: string;
  confidence?: number;
  events: MasteryEvent[];
  evidence: string[];
  placement?: { level: number; category: PlacementCategory; date: string };
}

export type PlacementCategory = 'skip' | 'review' | 'foundational' | 'intensive' | 'unassessed';

export interface PracticeSession {
  id: string;
  date: string;
  challengeDay: number | null;
  mode: PracticeMode;
  lessonId: string;
  startedAt: string;
  updatedAt: string;
  endedAt?: string;
  /** minutes the learner confirms (defaults to elapsed active time) */
  durationMinutes: number;
  /** seconds actually spent inside exercises */
  activeSeconds?: number;
  completedAssignmentIds: string[];
  /** per-assignment result summaries */
  results?: Record<string, { accuracy?: number; note?: string }>;
  status: 'in-progress' | 'completed' | 'partial';
  notes?: string;
}

export type AssignmentBlock = 'ear' | 'notation' | 'rhythm' | 'sight' | 'review' | 'doc' | 'companion' | 'primary' | 'piano' | 'hymn';

export interface Assignment {
  id: string;
  block: AssignmentBlock;
  skillId?: string;
  title: string;
  minutes: number;
  reason: string;
  exercise?: ExerciseConfig & { count: number };
  companion?: { feature: string; instructions: string; settings: string };
  silent?: boolean;
  /** needs internet (VoiceNerd or external) */
  online?: boolean;
}

export interface Lesson {
  id: string; // = date
  date: string;
  challengeDay: number | null;
  generatedAt: string;
  engineVersion: number;
  primary: { skillId: string; objective: string; explanation: string; isNew: boolean };
  secondary: { skillId: string; objective: string }[];
  modes: Record<PracticeMode, Assignment[]>;
  reviewSkillIds: string[];
  successCriteria: string[];
  docPrompt: string;
  reelIdea: string;
  assessment?: AssessmentKind;
  allocation: Record<string, number>;
}

export interface AssessmentSection {
  id: string;
  skillId: string;
  label: string;
  type: ExerciseType | 'manual';
  level: number;
  count: number;
  benchmark: boolean;
  /** generator parameters fixed when the assessment is built (e.g. which hymn) */
  params?: import('../exercises/types').ExerciseParams;
  /** the result once done */
  result?: { accuracy: number; correct: number; total: number; medianMs?: number; attemptId: string; selfReported: boolean };
  /** staircase state (placement) */
  stair?: { level: number; asked: number; right: number; history: { level: number; right: number; asked: number }[]; done: boolean; placed?: number };
  skipped?: boolean;
}

export interface Assessment {
  id: string;
  kind: AssessmentKind | 'placement' | 'baseline' | 'external';
  scheduledDate?: string;
  date: string;
  startedAt: string;
  completedAt?: string;
  status: 'in-progress' | 'complete';
  sections: AssessmentSection[];
  confidence?: number;
  independence?: number;
  observations?: string;
  source?: string;
}

export interface JournalEntry {
  id: string;
  date: string;
  challengeDay: number | null;
  sessionId?: string;
  mode?: PracticeMode;
  durationMinutes?: number;
  skillsPracticed: string[];
  learned: string;
  challenged: string;
  breakthrough: string;
  confidence?: number;
  observations: string;
  recordings: string[];
  tags: string[];
  createdAt: string;
  updatedAt: string;
}

export const CONTENT_STATUSES = ['idea', 'planned', 'filmed', 'edited', 'scheduled', 'published'] as const;
export type ContentStatus = (typeof CONTENT_STATUSES)[number];

export interface ContentEntry {
  id: string;
  challengeDay?: number | null;
  category: string;
  title: string;
  hook: string;
  talkingPoints: string;
  footage: string;
  script: string;
  caption: string;
  cta: string;
  assets: string[];
  plannedDate?: string;
  status: ContentStatus;
  publishedUrl?: string;
  metrics?: { views?: number; likes?: number; comments?: number; shares?: number; saves?: number };
  createdAt: string;
  updatedAt: string;
}

export interface ProductFeedback {
  id: string;
  date: string;
  feature: string;
  context: string;
  observation: string;
  friction: string;
  missing: string;
  improvement: string;
  educationalImpact: string;
  classification: 'product' | 'learning' | 'unsure';
  severity: 'low' | 'medium' | 'high' | 'critical';
  priority: 'P1' | 'P2' | 'P3' | 'P4';
  evidence: string;
  status: 'open' | 'investigating' | 'planned' | 'resolved' | 'wont-fix';
  createdAt: string;
  updatedAt: string;
}

export interface AppData {
  profile: UserProfile;
  settings: Settings;
  attempts: Attempt[];
  mastery: SkillMastery[];
  sessions: PracticeSession[];
  lessons: Lesson[];
  assessments: Assessment[];
  journal: JournalEntry[];
  content: ContentEntry[];
  feedback: ProductFeedback[];
}

export function defaultProfile(now = new Date()): UserProfile {
  return {
    id: 'profile',
    schemaVersion: SCHEMA_VERSION,
    challengeStart: '2027-01-01',
    vocalRange: [57, 76],
    vocalRangeSet: false,
    practice: { defaultMode: 'studio' },
    placementStatus: 'not-started',
    learning: { minorSolfege: 'do', showSolfegeLabels: false },
    createdAt: now.toISOString(),
  };
}

export function defaultSettings(): Settings {
  return {
    id: 'settings',
    theme: 'system',
    thresholds: { ...DEFAULT_THRESHOLDS, reviewIntervals: [...DEFAULT_THRESHOLDS.reviewIntervals] },
    accessibility: { reducedMotion: false, largeNotation: false },
    voiceNerdUrl: '',
    tapLatencyMs: 0,
    publishing: { reelsPerWeek: 3, days: [1, 3, 5] },
    backupReminderDays: 7,
    hymn: { substitutes: {}, skipSteps: [] },
  };
}
