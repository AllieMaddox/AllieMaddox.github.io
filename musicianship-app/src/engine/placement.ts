/**
 * Adaptive placement: an independent staircase per skill. Each step asks a small block of items at
 * one level; strong blocks move up, weak blocks move down, and the section stops as soon as the
 * level is established. Mastery at the top level ends the section immediately.
 */
import { getSkill, ancestors } from './curriculum';
import type { AssessmentSection, PlacementCategory, SkillMastery } from '../db/schema';
import type { ExerciseParams, ExerciseType } from '../exercises/types';

export interface PlacementSectionDef {
  skillId: string;
  label: string;
  group: 'Piano' | 'Written' | 'Aural' | 'Practical';
  type: ExerciseType;
  params?: ExerciseParams;
  startLevel: number;
  /** items per staircase step */
  block: number;
  /** self-rated practical section */
  selfRated?: boolean;
}

export const PLACEMENT_SECTIONS: PlacementSectionDef[] = [
  { skillId: 'F.geography', label: 'Keyboard geography', group: 'Piano', type: 'keyboard-geography', startLevel: 2, block: 2, selfRated: true },
  { skillId: 'F.fingering', label: 'Scale fingering', group: 'Piano', type: 'piano-scale', startLevel: 2, block: 1, selfRated: true },
  { skillId: 'F.inversions', label: 'Chord inversions at the keyboard', group: 'Piano', type: 'piano-chords', startLevel: 2, block: 2, selfRated: true },
  { skillId: 'F.independence', label: 'Melody and bass, hands together', group: 'Piano', type: 'hand-independence', startLevel: 2, block: 1, selfRated: true },
  { skillId: 'F.fourpart', label: 'Four-part hymn reading', group: 'Piano', type: 'hymn-reading', startLevel: 2, block: 1, selfRated: true },
  { skillId: 'A.ledger', label: 'Note reading (both clefs, ledger lines)', group: 'Written', type: 'note-id', params: { clef: 'mixed' }, startLevel: 3, block: 4 },
  { skillId: 'A.treble', label: 'Treble clef notes', group: 'Written', type: 'note-id', params: { clef: 'treble' }, startLevel: 2, block: 4 },
  { skillId: 'A.bass', label: 'Bass clef notes', group: 'Written', type: 'note-id', params: { clef: 'bass' }, startLevel: 2, block: 4 },
  { skillId: 'A.accidentals', label: 'Accidentals & enharmonics', group: 'Written', type: 'enharmonic', startLevel: 3, block: 3 },
  { skillId: 'A.keysig', label: 'Key signatures', group: 'Written', type: 'key-sig-id', params: { mode: 'both' }, startLevel: 3, block: 3 },
  { skillId: 'A.symbols', label: 'Musical terms & symbols', group: 'Written', type: 'symbol-id', startLevel: 3, block: 3 },
  { skillId: 'D.intervals', label: 'Written intervals', group: 'Written', type: 'interval-written', startLevel: 3, block: 3 },
  { skillId: 'D.steps', label: 'Whole & half steps', group: 'Written', type: 'steps', startLevel: 2, block: 3 },
  { skillId: 'D.major', label: 'Scale spelling', group: 'Written', type: 'scale-build', params: { mode: 'major' }, startLevel: 2, block: 2 },
  { skillId: 'D.triads.id', label: 'Chord identification', group: 'Written', type: 'chord-id', startLevel: 2, block: 3 },
  { skillId: 'D.roman', label: 'Harmonic analysis (Roman numerals)', group: 'Written', type: 'roman', startLevel: 2, block: 3 },
  { skillId: 'C.pitchdisc', label: 'Pitch discrimination', group: 'Aural', type: 'pitch-discrimination', startLevel: 3, block: 4 },
  { skillId: 'C.intervals', label: 'Melodic intervals by ear', group: 'Aural', type: 'interval-aural', params: { direction: 'asc' }, startLevel: 3, block: 4 },
  { skillId: 'C.intervals.harmonic', label: 'Harmonic intervals by ear', group: 'Aural', type: 'interval-aural', params: { direction: 'harmonic' }, startLevel: 2, block: 3 },
  { skillId: 'C.degrees', label: 'Scale degrees by ear', group: 'Aural', type: 'scale-degree-aural', startLevel: 2, block: 4 },
  { skillId: 'C.chords', label: 'Chord quality by ear', group: 'Aural', type: 'chord-aural', startLevel: 2, block: 3 },
  { skillId: 'C.memory', label: 'Melodic memory', group: 'Aural', type: 'melodic-memory', startLevel: 2, block: 3 },
  { skillId: 'C.mdictation', label: 'Melodic dictation', group: 'Aural', type: 'melodic-dictation', startLevel: 2, block: 2 },
  { skillId: 'B.dictation', label: 'Rhythmic dictation', group: 'Aural', type: 'rhythm-dictation', startLevel: 2, block: 3 },
  { skillId: 'B.simple', label: 'Rhythm reading (tap or clap)', group: 'Practical', type: 'rhythm-tap', startLevel: 2, block: 2 },
  { skillId: 'B.tempo', label: 'Keeping tempo without a click', group: 'Practical', type: 'rhythm-tap', params: { metronome: 'count-in' }, startLevel: 3, block: 2 },
  { skillId: 'C.production', label: 'Singing intervals from a pitch', group: 'Practical', type: 'interval-production', startLevel: 2, block: 3, selfRated: true },
  { skillId: 'E.intervallic', label: 'Sight-singing unfamiliar melodies', group: 'Practical', type: 'sight-singing', startLevel: 2, block: 1, selfRated: true },
  { skillId: 'E.harmony', label: 'Learning a harmony part', group: 'Practical', type: 'harmony-part', startLevel: 2, block: 1, selfRated: true },
];

export type Stair = NonNullable<AssessmentSection['stair']>;

export function initStair(def: PlacementSectionDef): Stair {
  const s = getSkill(def.skillId);
  const level = Math.max(s.minLevel, Math.min(s.maxLevel, def.startLevel));
  return { level, asked: 0, right: 0, history: [], done: false };
}

/**
 * Advance a staircase after a completed block. `right`/`asked` describe that block.
 * Rules: all correct → up (or done at the top); ≤ one-third → down (or done at the bottom);
 * otherwise one confirmation block at the same level, then settle.
 */
export function stairStep(state: Stair, right: number, asked: number, minLevel: number, maxLevel: number): Stair {
  const s: Stair = { ...state, history: [...state.history, { level: state.level, right, asked }], asked: state.asked + asked, right: state.right + right };
  const ratio = asked ? right / asked : 0;
  const at = (lvl: number) => s.history.filter((h) => h.level === lvl);
  const passed = (lvl: number) => { const h = at(lvl); const r = h.reduce((x, y) => x + y.right, 0), a = h.reduce((x, y) => x + y.asked, 0); return a > 0 && r / a >= 0.8; };
  const failed = (lvl: number) => { const h = at(lvl); const r = h.reduce((x, y) => x + y.right, 0), a = h.reduce((x, y) => x + y.asked, 0); return a > 0 && r / a < 0.5; };
  const lvl = state.level;
  if (ratio >= 0.999 || (at(lvl).length >= 2 && passed(lvl))) {
    if (lvl >= maxLevel) return { ...s, done: true, placed: maxLevel };
    if (failed(lvl + 1)) return { ...s, done: true, placed: lvl };
    return { ...s, level: lvl + 1 };
  }
  if (ratio <= 0.34 || (at(lvl).length >= 2 && failed(lvl))) {
    if (lvl <= minLevel) return { ...s, done: true, placed: minLevel };
    if (passed(lvl - 1)) return { ...s, done: true, placed: lvl - 1 };
    return { ...s, level: lvl - 1 };
  }
  // Mixed result: confirm once at this level, then settle here.
  if (at(lvl).length >= 2) return { ...s, done: true, placed: lvl };
  return s;
}

/** Classify a finished staircase. */
export function categorize(stair: Stair, minLevel: number, maxLevel: number, masteryLevel: number): PlacementCategory {
  const placed = stair.placed ?? stair.level;
  const ratioAt = (lvl: number) => {
    const h = stair.history.filter((x) => x.level === lvl);
    const asked = h.reduce((s, x) => s + x.asked, 0);
    return asked ? h.reduce((s, x) => s + x.right, 0) / asked : undefined;
  };
  const top = ratioAt(maxLevel);
  if (placed >= maxLevel && top !== undefined && top >= 0.85) return 'skip';
  const atPlaced = ratioAt(placed);
  // Failing at the lowest level: intensive, whatever the mastery level of the skill.
  if (placed <= minLevel && atPlaced !== undefined && atPlaced < 0.5) return 'intensive';
  if (placed >= masteryLevel && (atPlaced === undefined || atPlaced >= 0.7)) return 'review';
  return 'foundational';
}

/** Self-rated practical score (0..1) mapped to "right out of 3". */
export function selfRatedToRight(score: number): number {
  return score >= 0.85 ? 3 : score >= 0.6 ? 2 : score >= 0.3 ? 1 : 0;
}

/**
 * Skills that the learner has demonstrated beyond: if a skill is skipped, its unassessed
 * prerequisites are inferred as skipped too (no need to test elementary material).
 */
export function inferredSkips(placed: Record<string, PlacementCategory>): string[] {
  const out = new Set<string>();
  for (const [id, cat] of Object.entries(placed)) {
    if (cat !== 'skip') continue;
    for (const a of ancestors(id)) if (!placed[a]) out.add(a);
  }
  return [...out];
}

export const CATEGORY_LABEL: Record<PlacementCategory, string> = {
  skip: 'Skip — already mastered',
  review: 'Brief review',
  foundational: 'Foundational instruction',
  intensive: 'Intensive practice',
  unassessed: 'Not yet assessed',
};

/** Recommended Studio-mode minutes per block from the placement profile (sums to 28 + 2 doc). */
export function recommendedAllocation(categories: Record<string, PlacementCategory>): Record<'piano' | 'ear' | 'notation' | 'rhythm', number> {
  const weight: Record<PlacementCategory, number> = { intensive: 3, foundational: 2, review: 1, skip: 0.3, unassessed: 1.5 };
  const trackOf: Record<string, 'piano' | 'ear' | 'notation' | 'rhythm'> = { F: 'piano', A: 'notation', D: 'notation', B: 'rhythm', C: 'ear', E: 'ear' };
  const sums = { piano: 0, ear: 0, notation: 0, rhythm: 0 };
  const counts = { piano: 0, ear: 0, notation: 0, rhythm: 0 };
  for (const [id, cat] of Object.entries(categories)) {
    const b = trackOf[getSkill(id).track];
    sums[b] += weight[cat];
    counts[b]++;
  }
  // Matches the Studio plan: piano 10 + weekly hymn 6, ear 5, notation 4, rhythm 3.
  const base = { piano: 16, ear: 5, notation: 4, rhythm: 3 };
  const need = Object.fromEntries((Object.keys(base) as (keyof typeof base)[]).map((k) => [k, counts[k] ? sums[k] / counts[k] : 1.5])) as Record<keyof typeof base, number>;
  const raw = Object.fromEntries((Object.keys(base) as (keyof typeof base)[]).map((k) => [k, base[k] * (0.6 + 0.4 * need[k] / 1.5)])) as Record<keyof typeof base, number>;
  const total = Object.values(raw).reduce((s, x) => s + x, 0);
  const out = Object.fromEntries((Object.keys(raw) as (keyof typeof base)[]).map((k) => [k, Math.max(3, Math.round((raw[k] / total) * 28))])) as Record<keyof typeof base, number>;
  // fix rounding to 28
  let diff = 28 - Object.values(out).reduce((s, x) => s + x, 0);
  const keys = (Object.keys(out) as (keyof typeof base)[]).sort((a, b) => need[b] - need[a]);
  let i = 0;
  while (diff !== 0 && i < 20) { const k = keys[i % keys.length]; if (diff > 0) { out[k]++; diff--; } else if (out[k] > 3) { out[k]--; diff++; } i++; }
  return out;
}

export function placementSummary(mastery: Record<string, SkillMastery>): Record<string, PlacementCategory> {
  const out: Record<string, PlacementCategory> = {};
  for (const [id, m] of Object.entries(mastery)) if (m.placement) out[id] = m.placement.category;
  return out;
}
