import { openDB, type IDBPDatabase, type DBSchema } from 'idb';
import type { AppData, Assessment, Attempt, ContentEntry, JournalEntry, Lesson, PracticeSession, ProductFeedback, Settings, SkillMastery, UserProfile } from './schema';
import { defaultProfile, defaultSettings } from './schema';

export const DB_NAME = 'musicianship-project';
/** IndexedDB structure version (stores/indexes). Record-level versioning is SCHEMA_VERSION. */
export const DB_VERSION = 1;

interface MPDB extends DBSchema {
  kv: { key: string; value: UserProfile | Settings };
  attempts: { key: string; value: Attempt; indexes: { date: string } };
  mastery: { key: string; value: SkillMastery };
  sessions: { key: string; value: PracticeSession; indexes: { date: string } };
  lessons: { key: string; value: Lesson };
  assessments: { key: string; value: Assessment };
  journal: { key: string; value: JournalEntry; indexes: { date: string } };
  content: { key: string; value: ContentEntry };
  feedback: { key: string; value: ProductFeedback };
}

export type StoreName = 'attempts' | 'mastery' | 'sessions' | 'lessons' | 'assessments' | 'journal' | 'content' | 'feedback';
export const STORES: StoreName[] = ['attempts', 'mastery', 'sessions', 'lessons', 'assessments', 'journal', 'content', 'feedback'];

let dbp: Promise<IDBPDatabase<MPDB>> | null = null;

export function getDb(): Promise<IDBPDatabase<MPDB>> {
  if (!dbp) {
    dbp = openDB<MPDB>(DB_NAME, DB_VERSION, {
      upgrade(db, oldVersion) {
        // Versioned, additive migrations. Add a new `if (oldVersion < N)` block for each change.
        if (oldVersion < 1) {
          db.createObjectStore('kv');
          db.createObjectStore('attempts', { keyPath: 'id' }).createIndex('date', 'date');
          db.createObjectStore('mastery', { keyPath: 'skillId' });
          db.createObjectStore('sessions', { keyPath: 'id' }).createIndex('date', 'date');
          db.createObjectStore('lessons', { keyPath: 'id' });
          db.createObjectStore('assessments', { keyPath: 'id' });
          db.createObjectStore('journal', { keyPath: 'id' }).createIndex('date', 'date');
          db.createObjectStore('content', { keyPath: 'id' });
          db.createObjectStore('feedback', { keyPath: 'id' });
        }
      },
      blocked() { /* another tab holds an older version */ },
    });
  }
  return dbp;
}

/** Test helper: forget the cached connection. */
export function resetDbConnection() {
  dbp = null;
}

export async function loadAll(): Promise<AppData> {
  const db = await getDb();
  const [profile, settings, attempts, mastery, sessions, lessons, assessments, journal, content, feedback] = await Promise.all([
    db.get('kv', 'profile') as Promise<UserProfile | undefined>,
    db.get('kv', 'settings') as Promise<Settings | undefined>,
    db.getAll('attempts'), db.getAll('mastery'), db.getAll('sessions'), db.getAll('lessons'),
    db.getAll('assessments'), db.getAll('journal'), db.getAll('content'), db.getAll('feedback'),
  ]);
  const p = profile ?? defaultProfile();
  const s = { ...defaultSettings(), ...(settings ?? {}) } as Settings;
  if (!profile) await db.put('kv', p, 'profile');
  if (!settings) await db.put('kv', s, 'settings');
  return { profile: p, settings: s, attempts, mastery, sessions, lessons, assessments, journal, content, feedback };
}

export async function putProfile(p: UserProfile) { await (await getDb()).put('kv', p, 'profile'); }
export async function putSettings(s: Settings) { await (await getDb()).put('kv', s, 'settings'); }

type Rec<S extends StoreName> = MPDB[S]['value'];
export async function put<S extends StoreName>(store: S, value: Rec<S>) { await (await getDb()).put(store, value as never); }
export async function putMany<S extends StoreName>(store: S, values: Rec<S>[]) {
  const db = await getDb();
  const tx = db.transaction(store, 'readwrite');
  await Promise.all([...values.map((v) => tx.store.put(v as never)), tx.done]);
}
export async function del<S extends StoreName>(store: S, key: string) { await (await getDb()).delete(store, key); }

/** Replace all data atomically (used by restore). */
export async function replaceAll(data: AppData): Promise<void> {
  const db = await getDb();
  const tx = db.transaction(['kv', ...STORES], 'readwrite');
  const ops: Promise<unknown>[] = [];
  ops.push(tx.objectStore('kv').clear());
  for (const s of STORES) ops.push(tx.objectStore(s).clear());
  ops.push(tx.objectStore('kv').put(data.profile, 'profile'));
  ops.push(tx.objectStore('kv').put(data.settings, 'settings'));
  for (const s of STORES) for (const v of data[s] as unknown[]) ops.push(tx.objectStore(s).put(v as never));
  await Promise.all([...ops, tx.done]);
}

export async function clearAll(): Promise<void> {
  const db = await getDb();
  const tx = db.transaction(['kv', ...STORES], 'readwrite');
  await Promise.all([tx.objectStore('kv').clear(), ...STORES.map((s) => tx.objectStore(s).clear()), tx.done]);
}

export interface StorageInfo { usage?: number; quota?: number; persisted?: boolean }
export async function storageInfo(): Promise<StorageInfo> {
  const out: StorageInfo = {};
  try {
    if (navigator.storage?.estimate) { const e = await navigator.storage.estimate(); out.usage = e.usage; out.quota = e.quota; }
    if (navigator.storage?.persisted) out.persisted = await navigator.storage.persisted();
  } catch { /* unsupported */ }
  return out;
}

export async function requestPersistence(): Promise<boolean> {
  try { return (await navigator.storage?.persist?.()) ?? false; } catch { return false; }
}
