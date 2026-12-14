import type { AppData, Attempt, Assessment } from './schema';
import { SCHEMA_VERSION, defaultProfile, defaultSettings } from './schema';
import { isValidYmd } from '../lib/dates';

export const EXPORT_FORMAT = 'musicianship-project-backup';

export interface BackupFile {
  format: typeof EXPORT_FORMAT;
  schemaVersion: number;
  exportedAt: string;
  app: string;
  data: AppData;
}

export function makeBackup(data: AppData, now = new Date()): BackupFile {
  return { format: EXPORT_FORMAT, schemaVersion: SCHEMA_VERSION, exportedAt: now.toISOString(), app: 'The Musicianship Project', data };
}

export class ImportError extends Error {}

const ARRAY_KEYS = ['attempts', 'mastery', 'sessions', 'lessons', 'assessments', 'journal', 'content', 'feedback'] as const;

/**
 * Migrations from older schema versions. Each step takes the raw object for version N and returns
 * version N+1. Keep every step forever so old backups always restore.
 */
const MIGRATIONS: Record<number, (d: Record<string, unknown>) => Record<string, unknown>> = {
  // 0 → 1: pre-release exports had no feedback/content arrays and stored `vocalRange` as a string "A3-E5".
  0: (d) => {
    const out = { ...d };
    for (const k of ARRAY_KEYS) if (!Array.isArray(out[k])) out[k] = [];
    const profile = { ...(out.profile as Record<string, unknown> ?? {}) };
    if (typeof profile.vocalRange === 'string') profile.vocalRange = [57, 76];
    out.profile = profile;
    return out;
  },
};

export function migrate(raw: Record<string, unknown>, fromVersion: number): Record<string, unknown> {
  let d = raw;
  for (let v = fromVersion; v < SCHEMA_VERSION; v++) {
    const step = MIGRATIONS[v];
    if (!step) throw new ImportError(`No migration from schema version ${v}.`);
    d = step(d);
  }
  return d;
}

function isObj(x: unknown): x is Record<string, unknown> {
  return typeof x === 'object' && x !== null && !Array.isArray(x);
}

/** Parse, validate and migrate a backup file's text. Throws ImportError with a readable message. */
export function parseBackup(text: string): AppData {
  let json: unknown;
  try { json = JSON.parse(text); } catch { throw new ImportError('This file is not valid JSON.'); }
  if (!isObj(json) || json.format !== EXPORT_FORMAT) throw new ImportError('This is not a Musicianship Project backup file.');
  const version = Number(json.schemaVersion);
  if (!Number.isInteger(version) || version < 0) throw new ImportError('The backup has no valid schema version.');
  if (version > SCHEMA_VERSION) throw new ImportError(`This backup was made by a newer version of the app (schema ${version}). Update the app first.`);
  if (!isObj(json.data)) throw new ImportError('The backup contains no data.');
  const d = migrate(json.data, version);
  const problems: string[] = [];
  for (const k of ARRAY_KEYS) if (!Array.isArray(d[k])) problems.push(`“${k}” is missing or not a list`);
  if (problems.length) throw new ImportError(`The backup is incomplete: ${problems.join(', ')}.`);
  const attempts = d.attempts as Attempt[];
  attempts.forEach((a, i) => {
    if (!a || typeof a.id !== 'string' || !isValidYmd(String(a.date)) || typeof a.accuracy !== 'number' || a.accuracy < 0 || a.accuracy > 1 || !Array.isArray(a.skillIds))
      problems.push(`attempt #${i + 1} is malformed`);
  });
  (d.assessments as Assessment[]).forEach((a, i) => { if (!a || typeof a.id !== 'string' || !Array.isArray(a.sections)) problems.push(`assessment #${i + 1} is malformed`); });
  for (const k of ['sessions', 'journal'] as const) (d[k] as { id?: unknown; date?: unknown }[]).forEach((x, i) => { if (!x || typeof x.id !== 'string' || !isValidYmd(String(x.date))) problems.push(`${k} #${i + 1} is malformed`); });
  if (problems.length) throw new ImportError(`The backup has invalid records: ${problems.slice(0, 5).join('; ')}${problems.length > 5 ? ` and ${problems.length - 5} more` : ''}. Nothing was imported.`);
  const profile = { ...defaultProfile(), ...(isObj(d.profile) ? d.profile : {}), id: 'profile' as const, schemaVersion: SCHEMA_VERSION };
  const settings = { ...defaultSettings(), ...(isObj(d.settings) ? d.settings : {}), id: 'settings' as const };
  return { ...(d as unknown as AppData), profile, settings };
}

function csvCell(v: unknown): string {
  if (v === undefined || v === null) return '';
  let s = typeof v === 'object' ? JSON.stringify(v) : String(v);
  // Neutralise spreadsheet formula injection from free-text fields.
  if (typeof v === 'string' && /^[=+\-@\t\r]/.test(s)) s = `'${s}`;
  return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

export function toCsv(rows: Record<string, unknown>[], columns: string[]): string {
  return [columns.join(','), ...rows.map((r) => columns.map((c) => csvCell(r[c])).join(','))].join('\n');
}

export function attemptsCsv(attempts: Attempt[]): string {
  const rows = [...attempts].sort((a, b) => a.timestamp.localeCompare(b.timestamp)).map((a) => ({ ...a, skillIds: a.skillIds.join(' '), accuracyPct: Math.round(a.accuracy * 1000) / 10 }));
  return toCsv(rows, ['date', 'timestamp', 'context', 'type', 'skillIds', 'difficulty', 'correct', 'total', 'accuracyPct', 'responseMs', 'scoringSource', 'attempts', 'corrections', 'firstAttempt', 'assisted', 'applied', 'tempo', 'confidence', 'observations']);
}

export function sessionsCsv(data: AppData): string {
  return toCsv(data.sessions.map((s) => ({ ...s, completed: s.completedAssignmentIds.length })), ['date', 'challengeDay', 'mode', 'status', 'durationMinutes', 'completed', 'startedAt', 'endedAt']);
}

export function assessmentsCsv(data: AppData): string {
  const rows = data.assessments.flatMap((a) => a.sections.filter((s) => s.result).map((s) => ({
    date: a.date, kind: a.kind, section: s.label, skillId: s.skillId, level: s.level, benchmark: s.benchmark,
    accuracyPct: Math.round((s.result!.accuracy) * 1000) / 10, correct: s.result!.correct, total: s.result!.total, selfReported: s.result!.selfReported, confidence: a.confidence, independence: a.independence,
  })));
  return toCsv(rows, ['date', 'kind', 'section', 'skillId', 'level', 'benchmark', 'accuracyPct', 'correct', 'total', 'selfReported', 'confidence', 'independence']);
}

export function journalCsv(data: AppData): string {
  return toCsv(data.journal.map((j) => ({ ...j, skillsPracticed: j.skillsPracticed.join(' '), recordings: j.recordings.join(' | '), tags: j.tags.join(' ') })), ['date', 'challengeDay', 'mode', 'durationMinutes', 'skillsPracticed', 'learned', 'challenged', 'breakthrough', 'confidence', 'observations', 'recordings', 'tags']);
}

export function contentCsv(data: AppData): string {
  return toCsv(data.content.map((c) => ({ ...c, assets: c.assets.join(' | '), ...(c.metrics ?? {}) })), ['plannedDate', 'challengeDay', 'status', 'category', 'title', 'hook', 'talkingPoints', 'footage', 'script', 'caption', 'cta', 'assets', 'publishedUrl', 'views', 'likes', 'comments', 'shares', 'saves']);
}

export function feedbackCsv(data: AppData): string {
  return toCsv(data.feedback.map((f) => ({ ...f })), ['date', 'feature', 'classification', 'severity', 'priority', 'status', 'context', 'observation', 'friction', 'missing', 'improvement', 'educationalImpact', 'evidence']);
}
