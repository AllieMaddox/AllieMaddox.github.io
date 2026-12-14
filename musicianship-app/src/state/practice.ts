import type { Attempt, AttemptContext, UserProfile } from '../db/schema';
import type { ExerciseParams, ExerciseType } from '../exercises/types';
import type { RunResult } from '../components/exercise/ExerciseRunner';
import { APPLICATION_TARGETS } from '../engine/application';
import { SKILLS } from '../engine/curriculum';

export type AttemptDraft = Omit<Attempt, 'id' | 'timestamp' | 'date'> & Partial<Pick<Attempt, 'date'>>;

/** Add the learner's vocal range and solfège preference to generator params. */
export function withProfile(params: ExerciseParams | undefined, profile: UserProfile): ExerciseParams {
  return { range: profile.vocalRange, minorSolfege: profile.learning.minorSolfege, ...(params ?? {}) };
}

/** Turn a finished exercise run into an Attempt record. */
export function runToAttempt(r: RunResult, meta: {
  skillId: string; type: ExerciseType; level: number; context: AttemptContext; exerciseId: string;
  sessionId?: string; assessmentId?: string; assignmentId?: string; firstAttempt?: boolean; tempo?: number; date?: string;
}): AttemptDraft {
  const perf = r.performance;
  const isPerf = perf.length > 0;
  const recordings = perf.map((p) => p.recording).filter(Boolean) as string[];
  const firstUnassisted = isPerf && !r.assisted && perf.every((p) => !p.labelsShown);
  return {
    exerciseId: meta.exerciseId,
    sessionId: meta.sessionId,
    assessmentId: meta.assessmentId,
    assignmentId: meta.assignmentId,
    skillIds: [meta.skillId],
    type: meta.type,
    date: meta.date,
    accuracy: Math.round(r.accuracy * 1000) / 1000,
    correct: r.correct,
    total: r.total,
    responseMs: r.medianMs,
    difficulty: meta.level,
    attempts: 1 + r.retries,
    corrections: perf.reduce((s, p) => s + p.correctiveReps, 0),
    scoringSource: r.scoringSource,
    context: meta.context,
    unfamiliar: true,
    assisted: r.assisted,
    applied: !!APPLICATION_TARGETS[meta.type] && firstUnassisted,
    firstAttempt: meta.firstAttempt,
    tempo: meta.tempo,
    observations: recordings.length ? `Recording: ${recordings.join('; ')}` : undefined,
    detail: isPerf ? {
      startHelp: perf[0].startHelp,
      trouble: perf.map((p) => p.trouble.map((t) => t + 1).join(' ')).join(' | '),
      firstRating: Math.round(perf.reduce((s, p) => s + p.firstRating, 0) / perf.length * 100) / 100,
      ...(perf.some((p) => p.verifiedRating !== undefined) ? { verifiedRating: Math.round(perf.reduce((s, p) => s + (p.verifiedRating ?? p.firstRating), 0) / perf.length * 100) / 100 } : {}),
    } : undefined,
  };
}

/** The curriculum skill that best matches a lab exercise type and level (for mastery credit). */
export function skillForType(type: ExerciseType, level: number, params?: ExerciseParams): string {
  const cands = SKILLS.filter((s) => s.exercise.type === type);
  if (!cands.length) return SKILLS.find((s) => s.track === 'E')!.id;
  const byParams = params?.direction ? cands.filter((s) => s.exercise.params?.direction === params.direction) : cands;
  const pool = byParams.length ? byParams : cands;
  return (pool.find((s) => level >= s.minLevel && level <= s.maxLevel) ?? pool[0]).id;
}
