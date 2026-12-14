import raw from '../content/skills.json';
import type { ExerciseType, ExerciseParams } from '../exercises/types';
import type { TrackId } from '../db/schema';

export interface Skill {
  id: string;
  track: TrackId;
  unit: string;
  order: number;
  name: string;
  description: string;
  prerequisites: string[];
  exercise: { type: ExerciseType; params?: ExerciseParams };
  minLevel: number;
  maxLevel: number;
  masteryLevel: number;
  fluencyMs?: number;
  silentOk: boolean;
  needsAudio: boolean;
  needsSinging: boolean;
  companion?: string;
  explanation: string;
}

export interface Unit {
  id: string;
  title: string;
  objectives: string[];
  successCriteria: string;
}

type RawSkill = Omit<Skill, 'minLevel' | 'silentOk' | 'needsAudio' | 'needsSinging'> & Partial<Pick<Skill, 'minLevel' | 'silentOk' | 'needsAudio' | 'needsSinging'>>;

export const TRACKS = raw.tracks as Record<TrackId, { name: string; short: string }>;
export const TRACK_IDS: TrackId[] = ['A', 'B', 'C', 'D', 'E', 'F'];
export const UNITS: Unit[] = raw.units;
export const SKILLS: Skill[] = (raw.skills as RawSkill[]).map((s) => ({
  ...s,
  minLevel: s.minLevel ?? 1,
  silentOk: s.silentOk ?? false,
  needsAudio: s.needsAudio ?? false,
  needsSinging: s.needsSinging ?? false,
}));
export const SKILL_BY_ID: Record<string, Skill> = Object.fromEntries(SKILLS.map((s) => [s.id, s]));
const UNIT_INDEX: Record<string, number> = Object.fromEntries(UNITS.map((u, i) => [u.id, i]));

export function getSkill(id: string): Skill {
  const s = SKILL_BY_ID[id];
  if (!s) throw new Error(`Unknown skill ${id}`);
  return s;
}

/** Global curriculum position: unit first, then order within track. Lower = earlier. */
export function curriculumRank(s: Skill): number {
  return UNIT_INDEX[s.unit] * 100 + s.order;
}

/** Validate the prerequisite graph: no unknown ids, no cycles. Returns a topological order. */
export function validateGraph(skills: Skill[] = SKILLS): string[] {
  const ids = new Set(skills.map((s) => s.id));
  for (const s of skills) for (const p of s.prerequisites) if (!ids.has(p)) throw new Error(`${s.id} requires unknown ${p}`);
  const visiting = new Set<string>(), done = new Set<string>(), order: string[] = [];
  const byId = Object.fromEntries(skills.map((s) => [s.id, s]));
  const visit = (id: string, path: string[]) => {
    if (done.has(id)) return;
    if (visiting.has(id)) throw new Error(`Cycle: ${[...path, id].join(' → ')}`);
    visiting.add(id);
    for (const p of byId[id].prerequisites) visit(p, [...path, id]);
    visiting.delete(id);
    done.add(id);
    order.push(id);
  };
  for (const s of [...skills].sort((a, b) => curriculumRank(a) - curriculumRank(b))) visit(s.id, []);
  return order;
}

/** All transitive prerequisites. */
export function ancestors(id: string): string[] {
  const out = new Set<string>();
  const walk = (x: string) => getSkill(x).prerequisites.forEach((p) => { if (!out.has(p)) { out.add(p); walk(p); } });
  walk(id);
  return [...out];
}

export function dependents(id: string): string[] {
  return SKILLS.filter((s) => s.prerequisites.includes(id)).map((s) => s.id);
}
