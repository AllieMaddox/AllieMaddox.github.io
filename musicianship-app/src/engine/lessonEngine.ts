/**
 * Daily lesson selection. Deterministic for a given (date, mastery state): the same inputs always
 * produce the same lesson, and every assignment carries a human-readable reason.
 */
import { SKILLS, TRACK_IDS, TRACKS, UNITS, curriculumRank, getSkill, type Skill } from './curriculum';
import { isDue, overdueDays, prerequisiteSatisfied, recentAccuracy, ACCURATE, FLUENT, RETAINED } from './mastery';
import type { Assignment, HymnPrefs, Lesson, MasteryThresholds, PracticeMode, SkillMastery, TrackId, Attempt } from '../db/schema';
import { challengeDay, daysBetween, isLastDayOfMonth, scheduledAssessment } from '../lib/dates';
import { hashString } from '../lib/rng';
import { TYPE_INFO } from '../exercises/registry';
import type { ExerciseConfig, ExerciseParams } from '../exercises/types';
import prompts from '../content/prompts.json';
import vn from '../content/voicenerd.json';
import { intervalSet } from '../exercises/gen-aural';
import { WEEKLY_HYMNS, HYMN_STEP_TITLES, UNFAMILIAR_STEPS, hymnTitle } from '../exercises/gen-piano';

/** The primary goal: reading and playing four-part hymns at the piano. Track F is prioritised. */
export const PRIORITY_TRACK: TrackId = 'F';
/** Practised through the weekly hymn block, not picked as a daily skill. */
export const HYMN_SKILL = 'F.hymn';

export const ENGINE_VERSION = 3;

export interface LessonInput {
  date: string;
  challengeStart: string;
  thresholds: MasteryThresholds;
  mastery: Record<string, SkillMastery>;
  /** recent attempts (any window ≥ 3 days is enough) */
  attempts: Attempt[];
  vocalRange: [number, number];
  minorSolfege: 'do' | 'la';
  /** own-hymnal substitutes and mastered steps (Settings) */
  hymn?: HymnPrefs;
}

export interface Candidate {
  skill: Skill;
  m?: SkillMastery;
  score: number;
  isNew: boolean;
  due: boolean;
  reason: string;
  recentAcc?: number;
}

/** Items per minute by exercise type, used to size sets to the time available. */
function itemsPerMinute(type: string): number {
  switch (type) {
    case 'note-id': case 'enharmonic': case 'key-sig-id': case 'steps': case 'pitch-discrimination': return 3;
    case 'symbol-id': case 'interval-written': case 'degree-name': case 'circle': case 'chord-id': case 'roman': case 'interval-aural': case 'chord-aural': case 'scale-degree-aural': case 'choral': return 2;
    case 'inversion-aural': case 'voice-leading': case 'cadence': case 'chromatic-harmony': case 'modulation': case 'interval-production': return 1.5;
    case 'scale-build': case 'chord-build': case 'scale-id': case 'melodic-memory': case 'rhythm-dictation': case 'score-analysis': case 'progression-aural': case 'error-detection': return 1;
    case 'rhythm-tap': case 'melodic-dictation': return 0.8;
    case 'audiation': return 0.6;
    case 'keyboard-geography': case 'piano-chords': return 1;
    case 'piano-scale': return 0.8;
    case 'hand-independence': case 'hymn-reading': return 0.4;
    default: return 0.33; // sight-singing, harmony, unaccompanied
  }
}

function countFor(type: string, minutes: number): number {
  const n = Math.round(itemsPerMinute(type) * minutes);
  const min = itemsPerMinute(type) < 0.5 ? 1 : 3;
  return Math.max(min, Math.min(n, 20));
}

export function rankCandidates(input: LessonInput): Candidate[] {
  const { date, mastery, thresholds: t } = input;
  const recentTracks = new Map<TrackId, string>();
  for (const a of input.attempts) {
    for (const id of a.skillIds) {
      const s = SKILLS.find((x) => x.id === id);
      if (!s) continue;
      const prev = recentTracks.get(s.track);
      if (!prev || a.date > prev) recentTracks.set(s.track, a.date);
    }
  }
  const out: Candidate[] = [];
  for (const skill of SKILLS) {
    if (skill.id === HYMN_SKILL) continue;
    const m = mastery[skill.id];
    const prereqsMet = skill.prerequisites.every((p) => prerequisiteSatisfied(mastery[p]));
    if (!prereqsMet) continue;
    const stage = m?.stage ?? 0;
    const placedOut = m?.placement?.category === 'skip';
    const isNew = stage === 0 && !placedOut;
    const due = !!m && isDue(m, date);
    const acc = m ? recentAccuracy(m, t.window) : undefined;
    const parts: string[] = [];
    let score = 0;
    if (due) {
      const od = overdueDays(m!, date);
      score += 50 + Math.min(30, od * 3) + (stage >= ACCURATE ? 5 : 0);
      parts.push(stage >= ACCURATE
        ? `Retention check: last practised ${m!.lastPracticed ? daysBetween(m!.lastPracticed, date) : '?'} days ago${od ? ` (${od} day${od > 1 ? 's' : ''} overdue)` : ''}`
        : 'Scheduled follow-up while this skill is still developing');
    }
    if (stage === 1 || stage === 2) {
      score += 35 + (1 - (acc ?? 0.5)) * 30;
      if (!due) parts.push(acc !== undefined ? `Developing: recent accuracy ${Math.round(acc * 100)}%` : 'Recently introduced');
    } else if (stage === ACCURATE) {
      score += 22;
      if (!due) parts.push('Accurate — building speed and consistency toward fluency');
    } else if (stage === FLUENT) {
      score += due ? 0 : 4;
      if (!due) parts.push('Fluent — light maintenance');
    } else if (stage >= RETAINED && !due) {
      continue; // maintained by the review schedule only
    }
    if (placedOut && !due && stage >= ACCURATE && (m?.history.length ?? 0) <= 1) continue; // skipped by placement
    if (isNew) {
      score += 30 - curriculumRank(skill) * 0.02;
      parts.push(skill.prerequisites.length ? 'New skill — prerequisites are in place' : 'New skill — a starting point in this track');
    }
    if (skill.track === PRIORITY_TRACK) score += 15;
    const last = recentTracks.get(skill.track);
    if (!last || daysBetween(last, date) >= 2) score += 8;
    score += (hashString(`${date}|${skill.id}`) % 1000) / 1000; // deterministic tie-break
    out.push({ skill, m, score, isNew, due, reason: parts.join('; '), recentAcc: acc });
  }
  return out.sort((a, b) => b.score - a.score);
}

function exerciseFor(skill: Skill, m: SkillMastery | undefined, minutes: number, input: LessonInput, overrideType?: string): ExerciseConfig & { count: number } {
  const type = (overrideType ?? skill.exercise.type) as ExerciseConfig['type'];
  const level = Math.max(skill.minLevel, Math.min(skill.maxLevel, m?.level ?? skill.minLevel));
  const params: ExerciseParams = { ...(skill.exercise.params ?? {}) };
  if (['sight-singing', 'audiation', 'unaccompanied', 'harmony-part', 'interval-production'].includes(type)) params.range = input.vocalRange;
  if (['sight-singing', 'audiation', 'unaccompanied', 'harmony-part'].includes(type)) params.minorSolfege = input.minorSolfege;
  return { type, level, params, count: countFor(type, minutes) };
}

function companionFor(skill: Skill, m: SkillMastery | undefined): Assignment['companion'] | undefined {
  if (!skill.companion) return undefined;
  const f = (vn.features as Record<string, { name: string; instructions: string }>)[skill.companion];
  if (!f) return undefined;
  const level = m?.level ?? skill.minLevel;
  let settings = `Difficulty: match level ${level} of 5 (choose the closest VoiceNerd setting).`;
  if (skill.companion === 'interval-training') settings = `Interval set: ${intervalSet(level).join(', ')}. Direction: ${skill.exercise.params?.direction ?? 'ascending'}.`;
  return { feature: skill.companion, instructions: f.instructions, settings };
}

interface BlockPlan { block: Assignment['block']; track: TrackId | 'review' | 'doc'; minutes: number }

// Piano and the weekly hymn lead every mode with a keyboard; travel studies the hymn away from it.
const PLANS: Record<PracticeMode, BlockPlan[]> = {
  studio: [{ block: 'piano', track: 'F', minutes: 10 }, { block: 'hymn', track: 'F', minutes: 6 }, { block: 'ear', track: 'C', minutes: 5 }, { block: 'notation', track: 'A', minutes: 4 }, { block: 'rhythm', track: 'B', minutes: 3 }, { block: 'doc', track: 'doc', minutes: 2 }],
  travel: [{ block: 'hymn', track: 'F', minutes: 3 }, { block: 'ear', track: 'C', minutes: 4 }, { block: 'notation', track: 'A', minutes: 3 }, { block: 'rhythm', track: 'B', minutes: 2 }, { block: 'sight', track: 'E', minutes: 2 }, { block: 'doc', track: 'doc', minutes: 1 }],
  minimum: [],
  silent: [{ block: 'piano', track: 'F', minutes: 3 }, { block: 'hymn', track: 'F', minutes: 3 }, { block: 'ear', track: 'C', minutes: 2 }, { block: 'notation', track: 'A', minutes: 2 }, { block: 'rhythm', track: 'B', minutes: 2 }],
};

const BLOCK_TITLE: Record<string, string> = { piano: 'Piano', hymn: 'Hymn of the week', ear: 'Ear training', notation: 'Notation & theory', rhythm: 'Rhythm', sight: 'Audiation & sight-singing', review: 'Review', doc: 'Documentation', primary: 'Priority skill', companion: 'VoiceNerd' };

/** This week's hymn and today's step (7-day cycle through the challenge; 52 hymns, easiest first). */
export function weeklyHymn(day: number | null): { hymn: (typeof WEEKLY_HYMNS)[number]; week: number; step: number } {
  const d = Math.max(1, day ?? 1);
  const week = Math.floor((d - 1) / 7);
  return { hymn: WEEKLY_HYMNS[week % WEEKLY_HYMNS.length], week: week + 1, step: (d - 1) % 7 };
}

function hymnAssignment(id: string, day: number | null, minutes: number, level: number, prefs: HymnPrefs | undefined, mode: PracticeMode): Assignment {
  const { hymn, week, step: dayStep } = weeklyHymn(day);
  const away = mode === 'travel';
  // A step you have mastered is replaced by sight-reading an unfamiliar hymn (step 7).
  const step = !away && dayStep < 6 && (prefs?.skipSteps ?? []).includes(dayStep) ? 7 : dayStep;
  const own = prefs?.substitutes?.[String(week)]?.trim();
  const name = own ? `${own} (from your hymnal)` : hymnTitle(hymn);
  const short = own || hymn.tune;
  const unfamiliar = !away && UNFAMILIAR_STEPS.includes(step);
  const silent = mode === 'silent' ? ' Silent mode: digital piano with headphones, or finger it silently on the keys.' : '';
  return {
    id, block: 'hymn', skillId: HYMN_SKILL,
    title: step === 6 && !away ? 'Weekly challenge: sight-read an unfamiliar hymn' : step === 7 ? 'Sight-read an unfamiliar hymn' : `${BLOCK_TITLE.hymn}: ${short}`,
    minutes,
    reason: unfamiliar
      ? `Week ${week}, day ${dayStep + 1} of 7. ${step === 6 ? 'The weekly challenge is always a hymn you have not practised: fluent reading at sight is the goal.' : `You marked “${HYMN_STEP_TITLES[dayStep]}” as mastered, so today you read new music instead.`}${silent}`
      : `Week ${week}: ${name}. Day ${dayStep + 1} of 7 — ${away ? 'study away from the piano' : HYMN_STEP_TITLES[step].toLowerCase()}.${silent}`,
    exercise: { type: 'hymn-practice', level, params: { hymn: hymn.id, step, ...(own ? { ownHymn: own } : {}), ...(away ? { variant: 'away' } : {}) }, count: 1 },
    silent: true,
  };
}

/** Rebuild a lesson's hymn blocks after the hymn preferences change (everything else is kept). */
export function applyHymnPrefs(lesson: Lesson, prefs: HymnPrefs): Lesson {
  const modes = Object.fromEntries(Object.entries(lesson.modes).map(([mode, list]) => [mode, list.map((a) =>
    a.block === 'hymn' && a.exercise ? hymnAssignment(a.id, lesson.challengeDay, a.minutes, a.exercise.level, prefs, mode as PracticeMode) : a)])) as Lesson['modes'];
  return { ...lesson, modes };
}

function pickTemplate(list: string[], seed: string, vars: Record<string, string>): string {
  const s = list[hashString(seed) % list.length];
  return s.replace(/\{(\w+)\}/g, (_, k) => vars[k] ?? '');
}

export function generateLesson(input: LessonInput): Lesson {
  const { date } = input;
  const ranked = rankCandidates(input);
  const day = challengeDay(date, input.challengeStart);
  const assessment = scheduledAssessment(date, input.challengeStart) ?? undefined;
  const activeCount = Object.values(input.mastery).filter((m) => m.stage >= 1 && m.stage <= 2).length;
  const newQuota = activeCount < 6 ? 2 : 1;
  let newUsed = 0;

  // Best candidate per track, respecting the new-skill quota.
  const perTrack = new Map<TrackId, Candidate>();
  const usable = (c: Candidate) => !c.isNew || newUsed < newQuota;
  for (const c of ranked) {
    if (perTrack.has(c.skill.track) || !usable(c)) continue;
    perTrack.set(c.skill.track, c);
    if (c.isNew) newUsed++;
  }
  // Tracks with nothing pending: stretch with the most recently mastered skill (application practice).
  for (const tr of TRACK_IDS) {
    if (perTrack.has(tr)) continue;
    const mastered = SKILLS.filter((s) => s.track === tr && (input.mastery[s.id]?.stage ?? 0) >= FLUENT)
      .sort((a, b) => curriculumRank(b) - curriculumRank(a));
    const pick = mastered[0] ?? SKILLS.filter((s) => s.track === tr).sort((a, b) => curriculumRank(a) - curriculumRank(b))[0];
    perTrack.set(tr, { skill: pick, m: input.mastery[pick.id], score: 0, isNew: false, due: false, reason: mastered[0] ? 'Maintenance: apply a mastered skill to fresh material at the highest level' : 'Light introduction to keep this track moving' });
  }
  const chosen = [...perTrack.values()];
  const fC = perTrack.get(PRIORITY_TRACK);
  const primaryC = fC && fC.score > 0 ? fC : [...chosen].sort((a, b) => (Number(b.isNew) - Number(a.isNew)) || (b.score - a.score))[0];
  // Notation block alternates between Literacy (A) and Theory (D) by priority; the other joins as a second exercise.
  const aC = perTrack.get('A')!, dC = perTrack.get('D')!;
  const notationOrder = aC.score >= dC.score ? [aC, dC] : [dC, aC];

  const chosenIds = new Set(chosen.map((c) => c.skill.id));
  const reviews = ranked.filter((c) => c.due && !chosenIds.has(c.skill.id)).slice(0, 3);

  // Adaptive redistribution: weakest measured track gets +2 minutes from the strongest.
  const accOf = (tr: TrackId) => perTrack.get(tr)?.recentAcc;
  const measured = (['F', 'C', 'A', 'B'] as TrackId[]).filter((tr) => accOf(tr) !== undefined);
  let weakest: TrackId | undefined, strongest: TrackId | undefined;
  if (measured.length >= 2) {
    weakest = [...measured].sort((a, b) => accOf(a)! - accOf(b)!)[0];
    strongest = [...measured].sort((a, b) => accOf(b)! - accOf(a)!)[0];
    if (weakest === strongest || accOf(strongest)! - accOf(weakest)! < 0.1) { weakest = undefined; strongest = undefined; }
  }
  const allocation: Record<string, number> = {};

  const modes = {} as Record<PracticeMode, Assignment[]>;
  for (const mode of ['studio', 'travel', 'silent', 'minimum'] as PracticeMode[]) {
    const list: Assignment[] = [];
    let seq = 0;
    const id = (b: string) => `${date}-${mode}-${b}-${seq++}`;
    if (mode === 'minimum') {
      const p = primaryC;
      list.push({ id: id('primary'), block: 'primary', skillId: p.skill.id, title: `${p.skill.name}`, minutes: 3, reason: `Highest priority today. ${p.reason}`, exercise: exerciseFor(p.skill, p.m, 3, input) });
      list.push(hymnAssignment(id('hymn'), day, 2, input.mastery[HYMN_SKILL]?.level ?? 1, input.hymn, mode));
      modes[mode] = list;
      continue;
    }
    const plan = PLANS[mode].map((b) => ({ ...b }));
    // Studio: every third day, sight-singing/audiation (which trains hearing the parts) takes the ear slot.
    if (mode === 'studio' && (day ?? 1) % 3 === 0) { const e = plan.find((b) => b.block === 'ear')!; e.block = 'sight'; e.track = 'E'; }
    if (mode === 'studio' && weakest && strongest) {
      const w = plan.find((b) => b.track === weakest && b.block !== 'hymn'), s = plan.find((b) => b.track === strongest && b.block !== 'hymn');
      const give = s ? Math.min(2, s.minutes - 2) : 0;
      if (w && s && give > 0) { w.minutes += give; s.minutes -= give; }
    }
    // Carve review time when reviews exist (studio: up to 3 min, travel: 1 min).
    const reviewMinutes = reviews.length ? (mode === 'studio' ? Math.min(3, reviews.length + 1) : mode === 'travel' ? 1 : 0) : 0;
    if (reviewMinutes) {
      let left = reviewMinutes;
      for (const tr of ['F', 'C', 'A'] as const) {
        const b = plan.find((x) => x.track === tr && x.block !== 'hymn');
        if (b && left > 0 && b.minutes > 3) { const take = Math.min(left, b.minutes - 3, 1 + (tr === 'F' ? 1 : 0)); b.minutes -= take; left -= take; }
      }
    }
    for (const b of plan) {
      if (b.track === 'doc') {
        list.push({ id: id('doc'), block: 'doc', title: 'Document today', minutes: b.minutes, reason: 'Two minutes of honest documentation builds your year-long record (journal, clip or note).' });
        continue;
      }
      if (b.block === 'hymn') { list.push(hymnAssignment(id('hymn'), day, b.minutes, input.mastery[HYMN_SKILL]?.level ?? 1, input.hymn, mode)); continue; }
      if (b.block === 'notation') {
        const [first, second] = notationOrder;
        const m1 = second && b.minutes >= 4 ? Math.ceil(b.minutes * 0.6) : b.minutes;
        list.push(makeAssignment(id('notation'), 'notation', first, m1, input, mode));
        if (second && b.minutes - m1 > 0) list.push(makeAssignment(id('notation'), 'notation', second, b.minutes - m1, input, mode));
        continue;
      }
      const c = perTrack.get(b.track as TrackId)!;
      list.push(makeAssignment(id(b.block), b.block, c, b.minutes, input, mode));
    }
    if (reviewMinutes) {
      const per = Math.max(1, Math.floor(reviewMinutes / reviews.length));
      for (const r of reviews.slice(0, mode === 'travel' ? 1 : 3)) {
        list.push({ id: id('review'), block: 'review', skillId: r.skill.id, title: `Review: ${r.skill.name}`, minutes: per, reason: r.reason, exercise: { ...exerciseFor(r.skill, r.m, per, input), count: Math.max(3, countFor(r.skill.exercise.type, per)) }, silent: true });
      }
    }
    // Travel: VoiceNerd companion replaces native reference pitches where the ear skill has a companion.
    if ((mode === 'travel' || mode === 'studio') && perTrack.get('C')!.skill.companion) {
      const c = perTrack.get('C')!;
      const comp = companionFor(c.skill, c.m);
      if (comp && mode === 'travel') {
        const ear = list.find((x) => x.block === 'ear');
        if (ear) { ear.companion = comp; ear.online = true; }
      }
    }

    modes[mode] = list;
  }
  for (const a of modes.studio) allocation[a.block] = (allocation[a.block] ?? 0) + a.minutes;

  const primarySkill = primaryC.skill;
  const pm = primaryC.m;
  const objective = primaryC.isNew ? `Learn: ${primarySkill.name}` : primaryC.due && (pm?.stage ?? 0) >= ACCURATE ? `Retain: ${primarySkill.name}` : `Develop: ${primarySkill.name} (level ${pm?.level ?? primarySkill.minLevel})`;
  const unit = UNITS.find((u) => u.id === primarySkill.unit)!;
  const ctx = assessment ? 'assessment' : isLastDayOfMonth(date) ? 'monthEnd' : primarySkill.track;
  const docs = prompts.documentation as Record<string, string[]>;
  const reels = prompts.reelIdeas as Record<string, string[]>;
  const vars = { day: String(day ?? 0), objective: primarySkill.name.toLowerCase() };
  const docPrompt = pickTemplate([...(docs[ctx] ?? []), ...docs.general], `${date}doc`, vars);
  const reelIdea = pickTemplate(reels[ctx] ?? reels[primarySkill.track], `${date}reel`, vars);
  const t = input.thresholds;
  const successCriteria = [
    primarySkill.track === 'F'
      ? 'Play each passage at a steady tempo without stopping, then rate it honestly.'
      : primarySkill.exercise.type === 'sight-singing' || primarySkill.track === 'E'
      ? 'Complete a genuine first attempt (no demonstration), then a corrective pass.'
      : `Score ${Math.round(t.accuracy * 100)}% or better on ${primarySkill.name} at level ${pm?.level ?? primarySkill.minLevel}.`,
    ...(reviews.length ? [`Keep review skills at ${Math.round(t.accuracy * 100)}%+ after time away.`] : []),
    `Unit goal (${unit.title}): ${unit.successCriteria}`,
  ];
  return {
    id: date,
    date,
    challengeDay: day,
    generatedAt: new Date().toISOString(),
    engineVersion: ENGINE_VERSION,
    primary: { skillId: primarySkill.id, objective, explanation: primarySkill.explanation, isNew: primaryC.isNew },
    secondary: chosen.filter((c) => c !== primaryC).map((c) => ({ skillId: c.skill.id, objective: `${TRACKS[c.skill.track].short}: ${c.skill.name}` })),
    modes,
    reviewSkillIds: reviews.map((r) => r.skill.id),
    successCriteria,
    docPrompt,
    reelIdea,
    assessment,
    allocation,
  };
}

function makeAssignment(id: string, block: Assignment['block'], c: Candidate, minutes: number, input: LessonInput, mode: PracticeMode): Assignment {
  const skill = c.skill;
  let type: string = skill.exercise.type;
  let note = '';
  if (mode === 'silent') {
    if (skill.needsSinging) {
      if (skill.track === 'E') { type = 'audiation'; note = ' Silent mode: audiate instead of singing aloud.'; }
      else { type = 'interval-aural'; note = ' Silent mode: recognition replaces singing.'; }
    }
    if (skill.track === 'F') note = ' Silent mode: digital piano with headphones, or finger it silently on the keys.';
  }
  const ex = exerciseFor(skill, c.m, minutes, input, type);
  const info = TYPE_INFO[ex.type];
  const a: Assignment = {
    id, block, skillId: skill.id,
    title: `${BLOCK_TITLE[block]}: ${skill.name}`,
    minutes,
    reason: (c.reason || 'Selected to keep every track moving') + note,
    exercise: ex,
    silent: !info.needsSinging,
  };
  if (mode === 'travel' && info.needsSinging) a.reason += ' No piano needed: use the app’s reference tone or VoiceNerd’s virtual piano.';
  return a;
}

export { getSkill };
