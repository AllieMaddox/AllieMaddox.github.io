import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import type { AppData, Attempt, Assessment, ContentEntry, JournalEntry, Lesson, PracticeMode, PracticeSession, ProductFeedback, Settings, HymnPrefs, SkillMastery, UserProfile, PlacementCategory } from '../db/schema';
import * as db from '../db/db';
import { getSkill, SKILL_BY_ID } from '../engine/curriculum';
import { applyApplication, applyAttempt, emptyMastery, setPlacement } from '../engine/mastery';
import { APPLICATION_TARGETS } from '../engine/application';
import { generateLesson, applyHymnPrefs, ENGINE_VERSION } from '../engine/lessonEngine';
import { challengeDay, daysBetween, localYmd } from '../lib/dates';
import { randomId } from '../lib/rng';

export interface AttemptOutcome {
  before: SkillMastery;
  after: SkillMastery;
  messages: string[];
}

interface Store {
  data: AppData;
  today: string;
  masteryMap: Record<string, SkillMastery>;
  recordAttempt(a: Omit<Attempt, 'id' | 'timestamp' | 'date'> & Partial<Pick<Attempt, 'date'>>): Promise<AttemptOutcome>;
  lessonFor(date: string): Lesson;
  ensureLesson(date: string): Promise<Lesson>;
  refreshLesson(date: string): Promise<Lesson>;
  startSession(mode: PracticeMode, lesson: Lesson): Promise<PracticeSession>;
  updateSession(s: PracticeSession): Promise<void>;
  saveAssessment(a: Assessment): Promise<void>;
  deleteAssessment(id: string): Promise<void>;
  saveJournal(j: JournalEntry): Promise<void>;
  deleteJournal(id: string): Promise<void>;
  saveContent(c: ContentEntry): Promise<void>;
  deleteContent(id: string): Promise<void>;
  saveFeedback(f: ProductFeedback): Promise<void>;
  deleteFeedback(id: string): Promise<void>;
  updateProfile(p: Partial<UserProfile>): Promise<void>;
  updateSettings(s: Partial<Settings>): Promise<void>;
  /** Save hymn preferences and update the hymn blocks of today's and future stored lessons. */
  setHymnPrefs(p: HymnPrefs): Promise<void>;
  setPlacements(entries: { skillId: string; level: number; category: PlacementCategory }[]): Promise<void>;
  replaceAll(d: AppData): Promise<void>;
  clearAll(): Promise<void>;
}

const Ctx = createContext<Store | null>(null);

export function useStore(): Store {
  const s = useContext(Ctx);
  if (!s) throw new Error('Store not ready');
  return s;
}

/** Date override for testing: ?today=YYYY-MM-DD (stored in sessionStorage). */
function readToday(): string {
  try {
    const q = new URLSearchParams(location.search).get('today');
    if (q && /^\d{4}-\d{2}-\d{2}$/.test(q)) sessionStorage.setItem('mp-today', q);
    const o = sessionStorage.getItem('mp-today');
    if (o) return o;
  } catch { /* ignore */ }
  return localYmd();
}

export function StoreProvider({ children }: { children: ReactNode }) {
  const [data, setData] = useState<AppData | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [today, setToday] = useState(readToday);
  const dataRef = useRef<AppData | null>(null);
  dataRef.current = data;

  const commit = useCallback((fn: (d: AppData) => AppData) => {
    setData((prev) => {
      const next = prev ? fn(prev) : prev;
      dataRef.current = next;
      return next;
    });
  }, []);

  useEffect(() => {
    db.loadAll().then(async (d) => {
      // Interrupted sessions from earlier days become partial (or completed if everything was done).
      const t = readToday();
      const fixed: PracticeSession[] = [];
      for (const s of d.sessions) {
        if (s.status === 'in-progress' && s.date < t) {
          const lesson = d.lessons.find((l) => l.id === s.lessonId);
          const total = lesson?.modes[s.mode]?.length ?? Infinity;
          const ns: PracticeSession = { ...s, status: s.completedAssignmentIds.length >= total ? 'completed' : 'partial', durationMinutes: s.durationMinutes || Math.round((s.activeSeconds ?? 0) / 60) };
          fixed.push(ns);
        }
      }
      if (fixed.length) {
        await db.putMany('sessions', fixed);
        d = { ...d, sessions: d.sessions.map((s) => fixed.find((f) => f.id === s.id) ?? s) };
      }
      setData(d);
    }).catch((e) => setError(String(e?.message ?? e)));
    const onVis = () => setToday(readToday());
    document.addEventListener('visibilitychange', onVis);
    const timer = setInterval(onVis, 60_000);
    return () => { document.removeEventListener('visibilitychange', onVis); clearInterval(timer); };
  }, []);

  const masteryMap = useMemo(() => Object.fromEntries((data?.mastery ?? []).map((m) => [m.skillId, m])), [data?.mastery]);

  const store = useMemo<Store | null>(() => {
    if (!data) return null;
    const get = () => dataRef.current!;

    const lessonInput = (date: string) => {
      const d = get();
      const mm = Object.fromEntries(d.mastery.map((m) => [m.skillId, m]));
      return {
        date,
        challengeStart: d.profile.challengeStart,
        thresholds: d.settings.thresholds,
        mastery: mm,
        attempts: d.attempts.filter((a) => { const g = daysBetween(a.date, date); return g >= 0 && g <= 7; }),
        vocalRange: d.profile.vocalRange,
        minorSolfege: d.profile.learning.minorSolfege,
        hymn: d.settings.hymn,
      };
    };

    const s: Store = {
      data,
      today,
      masteryMap,
      async recordAttempt(partial) {
        const d = get();
        const att: Attempt = { ...partial, id: randomId('at-'), timestamp: new Date().toISOString(), date: partial.date ?? today } as Attempt;
        const primary = att.skillIds[0];
        const skill = SKILL_BY_ID[primary];
        const mm = Object.fromEntries(d.mastery.map((m) => [m.skillId, m]));
        const before = skill ? mm[primary] ?? emptyMastery(skill) : undefined;
        const changed: SkillMastery[] = [];
        let after = before;
        if (skill && before) {
          after = applyAttempt(before, att, skill, d.settings.thresholds);
          changed.push(after);
        }
        if (att.applied) {
          for (const id of APPLICATION_TARGETS[att.type] ?? []) {
            if (id === primary || !mm[id]) continue;
            const upd = applyApplication(mm[id], att, getSkill(id), d.settings.thresholds);
            if (upd !== mm[id]) changed.push(upd);
          }
        }
        await db.put('attempts', att);
        if (changed.length) await db.putMany('mastery', changed);
        commit((x) => ({ ...x, attempts: [...x.attempts, att], mastery: [...x.mastery.filter((m) => !changed.some((c) => c.skillId === m.skillId)), ...changed] }));
        const messages: string[] = [];
        if (before && after) {
          for (const e of after.events.slice(before.events.length)) {
            if (e.kind === 'level-up') messages.push(`Difficulty raised to level ${e.to}.`);
            if (e.kind === 'level-down') messages.push(`Difficulty eased to level ${e.to} to rebuild accuracy.`);
            if (e.kind === 'stage-up') messages.push(`New stage: ${['Unassessed', 'Introduced', 'Developing', 'Accurate', 'Fluent', 'Retained', 'Applied'][e.to!]}.`);
            if (e.kind === 'forgotten') messages.push('This skill needs a refresher — a review has been scheduled for tomorrow.');
          }
        }
        return { before: before ?? emptyMastery(getSkill('A.treble')), after: after ?? emptyMastery(getSkill('A.treble')), messages };
      },
      lessonFor(date) {
        const d = get();
        const stored = d.lessons.find((l) => l.id === date);
        if (stored && (stored.engineVersion === ENGINE_VERSION || d.sessions.some((session) => session.date === date))) return stored;
        return generateLesson(lessonInput(date));
      },
      async ensureLesson(date) {
        const d = get();
        const stored = d.lessons.find((l) => l.id === date);
        if (stored && (stored.engineVersion === ENGINE_VERSION || d.sessions.some((session) => session.date === date))) return stored;
        const l = generateLesson(lessonInput(date));
        await db.put('lessons', l);
        commit((x) => ({ ...x, lessons: [...x.lessons.filter((y) => y.id !== date), l] }));
        return l;
      },
      async refreshLesson(date) {
        const l = generateLesson(lessonInput(date));
        await db.put('lessons', l);
        commit((x) => ({ ...x, lessons: [...x.lessons.filter((y) => y.id !== date), l] }));
        return l;
      },
      async startSession(mode, lesson) {
        const d = get();
        const existing = d.sessions.find((x) => x.date === lesson.date && x.mode === mode && x.status === 'in-progress');
        if (existing) return existing;
        const now = new Date().toISOString();
        const sess: PracticeSession = { id: randomId('ss-'), date: lesson.date, challengeDay: challengeDay(lesson.date, d.profile.challengeStart), mode, lessonId: lesson.id, startedAt: now, updatedAt: now, durationMinutes: 0, activeSeconds: 0, completedAssignmentIds: [], status: 'in-progress', results: {} };
        await db.put('sessions', sess);
        commit((x) => ({ ...x, sessions: [...x.sessions, sess] }));
        return sess;
      },
      async updateSession(sess) {
        const ns = { ...sess, updatedAt: new Date().toISOString() };
        await db.put('sessions', ns);
        commit((x) => ({ ...x, sessions: x.sessions.map((y) => (y.id === ns.id ? ns : y)) }));
      },
      async saveAssessment(a) {
        await db.put('assessments', a);
        commit((x) => ({ ...x, assessments: [...x.assessments.filter((y) => y.id !== a.id), a] }));
      },
      async deleteAssessment(id) {
        await db.del('assessments', id);
        commit((x) => ({ ...x, assessments: x.assessments.filter((y) => y.id !== id) }));
      },
      async saveJournal(j) {
        await db.put('journal', j);
        commit((x) => ({ ...x, journal: [...x.journal.filter((y) => y.id !== j.id), j] }));
      },
      async deleteJournal(id) {
        await db.del('journal', id);
        commit((x) => ({ ...x, journal: x.journal.filter((y) => y.id !== id) }));
      },
      async saveContent(c) {
        await db.put('content', c);
        commit((x) => ({ ...x, content: [...x.content.filter((y) => y.id !== c.id), c] }));
      },
      async deleteContent(id) {
        await db.del('content', id);
        commit((x) => ({ ...x, content: x.content.filter((y) => y.id !== id) }));
      },
      async saveFeedback(f) {
        await db.put('feedback', f);
        commit((x) => ({ ...x, feedback: [...x.feedback.filter((y) => y.id !== f.id), f] }));
      },
      async deleteFeedback(id) {
        await db.del('feedback', id);
        commit((x) => ({ ...x, feedback: x.feedback.filter((y) => y.id !== id) }));
      },
      async updateProfile(p) {
        const np = { ...get().profile, ...p };
        await db.putProfile(np);
        commit((x) => ({ ...x, profile: np }));
      },
      async updateSettings(p) {
        const ns = { ...get().settings, ...p };
        await db.putSettings(ns);
        if (p.theme) localStorage.setItem('mp-theme', JSON.stringify(p.theme));
        commit((x) => ({ ...x, settings: ns }));
      },
      async setHymnPrefs(p) {
        const ns = { ...get().settings, hymn: p };
        await db.putSettings(ns);
        const lessons = get().lessons.filter((l) => l.date >= today).map((l) => applyHymnPrefs(l, p));
        await db.putMany('lessons', lessons);
        commit((x) => ({ ...x, settings: ns, lessons: [...x.lessons.filter((l) => !lessons.some((y) => y.id === l.id)), ...lessons] }));
      },
      async setPlacements(entries) {
        const d = get();
        const mm = Object.fromEntries(d.mastery.map((m) => [m.skillId, m]));
        const changed = entries.map((e) => setPlacement(mm[e.skillId] ?? { ...emptyMastery(getSkill(e.skillId)), level: e.level }, e.level, e.category, today));
        // A skipped skill counts as Accurate so dependants unlock; its review date confirms retention.
        const final = changed.map((m) => (m.placement?.category === 'skip' && m.stage < 3 ? { ...m, stage: 3 as const, peakStage: Math.max(m.peakStage, 3) as SkillMastery['peakStage'], nextReview: m.nextReview ?? today } : m));
        await db.putMany('mastery', final);
        commit((x) => ({ ...x, mastery: [...x.mastery.filter((m) => !final.some((c) => c.skillId === m.skillId)), ...final] }));
      },
      async replaceAll(nd) {
        await db.replaceAll(nd);
        dataRef.current = nd;
        setData(nd);
      },
      async clearAll() {
        await db.clearAll();
        const d = await db.loadAll();
        dataRef.current = d;
        setData(d);
      },
    };
    return s;
  }, [data, today, masteryMap, commit]);

  if (error) return <div className="p-6 text-bad">Could not open local storage: {error}. Private browsing modes can block storage — open the app in a normal window.</div>;
  if (!store) return <div className="flex min-h-screen items-center justify-center text-muted">Loading…</div>;
  return <Ctx.Provider value={store}>{children}</Ctx.Provider>;
}
