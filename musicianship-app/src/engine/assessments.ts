import type { Assessment, AssessmentSection, SkillMastery, Attempt } from '../db/schema';
import type { AssessmentKind } from '../lib/dates';
import { daysBetween } from '../lib/dates';
import { getSkill, SKILLS, TRACK_IDS } from './curriculum';
import type { ExerciseParams, ExerciseType } from '../exercises/types';
import { randomId } from '../lib/rng';
import { MONTHLY_HYMNS, hymnTitle } from '../exercises/gen-piano';

export interface SectionDef {
  id: string;
  skillId: string;
  label: string;
  type: ExerciseType;
  level: number;
  count: number;
  params?: ExerciseParams;
  benchmark: boolean;
}

/** Standardised benchmark battery: fixed types and levels so results are comparable all year. */
export const BENCHMARK: SectionDef[] = [
  { id: 'bm-hymn', skillId: 'F.fourpart', label: 'Benchmark: four-part hymn reading', type: 'hymn-reading', level: 2, count: 1, params: { mode: 'major', meter: '4/4' }, benchmark: true },
  { id: 'bm-notes', skillId: 'A.ledger', label: 'Benchmark: note reading', type: 'note-id', level: 3, count: 10, params: { clef: 'mixed' }, benchmark: true },
  { id: 'bm-keys', skillId: 'A.keysig', label: 'Benchmark: key signatures', type: 'key-sig-id', level: 3, count: 6, benchmark: true },
  { id: 'bm-ivw', skillId: 'D.intervals', label: 'Benchmark: written intervals', type: 'interval-written', level: 3, count: 8, benchmark: true },
  { id: 'bm-iva', skillId: 'C.intervals', label: 'Benchmark: aural intervals', type: 'interval-aural', level: 3, count: 8, params: { direction: 'asc' }, benchmark: true },
  { id: 'bm-chords', skillId: 'C.chords', label: 'Benchmark: chord quality by ear', type: 'chord-aural', level: 2, count: 6, benchmark: true },
  { id: 'bm-degrees', skillId: 'C.degrees', label: 'Benchmark: scale degrees by ear', type: 'scale-degree-aural', level: 2, count: 6, benchmark: true },
  { id: 'bm-rhythm', skillId: 'B.simple', label: 'Benchmark: rhythm reading', type: 'rhythm-tap', level: 3, count: 3, params: { meter: '4/4' }, benchmark: true },
  { id: 'bm-dictation', skillId: 'C.mdictation', label: 'Benchmark: melodic dictation', type: 'melodic-dictation', level: 2, count: 2, benchmark: true },
  { id: 'bm-sight', skillId: 'E.intervallic', label: 'Benchmark: sight-singing', type: 'sight-singing', level: 3, count: 1, params: { mode: 'major', meter: '4/4' }, benchmark: true },
];

function toSection(d: SectionDef): AssessmentSection {
  return { id: d.id, skillId: d.skillId, label: d.label, type: d.type, level: d.level, count: d.count, benchmark: d.benchmark };
}

function currentSection(skillId: string, m: SkillMastery | undefined, count: number, label?: string): AssessmentSection {
  const s = getSkill(skillId);
  return { id: `cur-${skillId}`, skillId, label: label ?? `${s.name} (your current level)`, type: s.exercise.type, level: m?.level ?? s.minLevel, count, benchmark: false };
}

export function sectionParams(sec: AssessmentSection): ExerciseParams | undefined {
  if (sec.params) return sec.params;
  const bm = BENCHMARK.find((b) => b.id === sec.id);
  if (bm) return bm.params;
  try { return getSkill(sec.skillId).exercise.params; } catch { return undefined; }
}

export function buildAssessment(kind: AssessmentKind | 'baseline', date: string, mastery: Record<string, SkillMastery>, attempts: Attempt[], scheduledDate?: string): Assessment {
  const sections: AssessmentSection[] = [];
  const active = (id: string) => (mastery[id]?.stage ?? 0) >= 1;
  if (kind === 'weekly') {
    const counts = new Map<string, number>();
    for (const a of attempts) if (daysBetween(a.date, date) <= 7 && daysBetween(a.date, date) >= 0) for (const id of a.skillIds) counts.set(id, (counts.get(id) ?? 0) + 1);
    const recent = [...counts.entries()].filter(([id]) => SKILLS.some((s) => s.id === id)).sort((a, b) => b[1] - a[1]).slice(0, 4).map(([id]) => id);
    for (const id of recent) sections.push(currentSection(id, mastery[id], 5));
    const retention = Object.values(mastery).filter((m) => m.stage >= 3 && !recent.includes(m.skillId) && m.lastPracticed)
      .sort((a, b) => a.lastPracticed!.localeCompare(b.lastPracticed!)).slice(0, 2);
    for (const m of retention) sections.push({ ...currentSection(m.skillId, m, 4), label: `${getSkill(m.skillId).name} (retention check)` });
    if (!sections.length) sections.push(...BENCHMARK.slice(0, 4).map(toSection));
  } else {
    sections.push(...BENCHMARK.map(toSection));
    if (kind !== 'baseline') {
      const perTrack = kind === 'monthly' ? ['C', 'A', 'D', 'B'] : TRACK_IDS;
      for (const tr of perTrack) {
        const cands = Object.values(mastery).filter((m) => getSkill(m.skillId).track === tr && m.stage >= 1 && m.stage <= 4 && active(m.skillId))
          .sort((a, b) => b.level - a.level || (b.lastPracticed ?? '').localeCompare(a.lastPracticed ?? ''));
        if (cands[0] && !sections.some((s) => s.skillId === cands[0].skillId && !s.benchmark)) sections.push(currentSection(cands[0].skillId, cands[0], tr === 'E' ? 1 : tr === 'B' ? 3 : 6));
      }
      // Hymn playing: a fresh generated passage at your current level, and a real hymn you have never
      // been assigned (a different one each month, gradually harder), read at sight from your hymnal.
      const fp = mastery['F.fourpart'];
      sections.push({ id: 'cur-hymn', skillId: 'F.fourpart', label: 'Four-part hymn reading at your current level', type: 'hymn-reading', level: fp?.level ?? 1, count: 1, benchmark: false });
      const hymn = MONTHLY_HYMNS[(Number(date.slice(5, 7)) - 1) % MONTHLY_HYMNS.length];
      sections.push({ id: 'hymn-sight', skillId: 'F.hymn', label: `Unfamiliar hymn: ${hymnTitle(hymn)}`, type: 'hymn-sight', level: hymn.tier, count: 1, params: { hymn: hymn.id }, benchmark: false });
      const eSkill = Object.values(mastery).filter((m) => getSkill(m.skillId).track === 'E' && getSkill(m.skillId).exercise.type === 'sight-singing' && m.stage >= 1).sort((a, b) => b.level - a.level)[0];
      sections.push({ id: 'cur-sight', skillId: eSkill?.skillId ?? 'E.stepwise', label: 'Sight-singing at your current level', type: 'sight-singing', level: eSkill?.level ?? 1, count: 1, benchmark: false });
      if (kind === 'quarterly' || kind === 'final') {
        const h = mastery['E.harmony'];
        sections.push({ id: 'cur-harmony', skillId: 'E.harmony', label: 'Independent harmony part', type: 'harmony-part', level: h?.level ?? 2, count: 1, benchmark: false });
      }
      if (kind === 'final') {
        sections.push({ id: 'final-independent', skillId: 'E.independent', label: 'Independent performance of unfamiliar music', type: 'sight-singing', level: Math.max(4, mastery['E.independent']?.level ?? 4), count: 1, benchmark: false });
      }
    }
  }
  return { id: randomId('as-'), kind, scheduledDate, date, startedAt: new Date().toISOString(), status: 'in-progress', sections };
}

export interface BenchmarkPoint { date: string; kind: string; accuracy: number; assessmentId: string }

/** Longitudinal benchmark results per benchmark section id. */
export function benchmarkSeries(assessments: Assessment[]): Record<string, BenchmarkPoint[]> {
  const out: Record<string, BenchmarkPoint[]> = {};
  for (const a of [...assessments].sort((x, y) => x.date.localeCompare(y.date))) {
    for (const s of a.sections) {
      if (!s.benchmark || !s.result) continue;
      (out[s.id] ??= []).push({ date: a.date, kind: a.kind, accuracy: s.result.accuracy, assessmentId: a.id });
    }
  }
  return out;
}

/** Compare latest completed benchmark with the first (baseline). */
export function compareWithBaseline(assessments: Assessment[]): { id: string; label: string; baseline: number; latest: number; delta: number }[] {
  const series = benchmarkSeries(assessments.filter((a) => a.status === 'complete' || a.sections.some((s) => s.result)));
  return BENCHMARK.filter((b) => (series[b.id]?.length ?? 0) >= 1).map((b) => {
    const pts = series[b.id];
    const baseline = pts[0].accuracy, latest = pts[pts.length - 1].accuracy;
    return { id: b.id, label: b.label.replace('Benchmark: ', ''), baseline, latest, delta: latest - baseline };
  });
}
