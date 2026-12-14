import { useEffect, useRef, useState, type ReactNode } from 'react';
import { useLocation } from 'react-router-dom';
import { useStore } from '../state/store';
import { DEFAULT_THRESHOLDS, MODE_INFO, PRACTICE_MODES, type MasteryThresholds, type PracticeMode, type AppData } from '../db/schema';
import { attemptsCsv, assessmentsCsv, contentCsv, feedbackCsv, ImportError, journalCsv, makeBackup, parseBackup, sessionsCsv } from '../db/backup';
import { requestPersistence, storageInfo, type StorageInfo } from '../db/db';
import { pitchName, spellMidi } from '../lib/music/pitch';
import { eventToAudioTime, outputLatency, playClip, playPitch, unlockAudio } from '../lib/audio/engine';
import { formatLong, localYmd } from '../lib/dates';
import { HYMN_STEP_TITLES } from '../exercises/gen-piano';
import { Button, Card, Field, Input, Notice, PageHeader, Segmented, Select, SectionTitle } from '../components/ui';

function download(name: string, text: string, type: string) {
  const blob = new Blob([text], { type });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url; a.download = name; document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}

function Toggle({ label, hint, checked, onChange }: { label: string; hint?: string; checked: boolean; onChange: (v: boolean) => void }) {
  return (
    <label className="flex min-h-12 items-center justify-between gap-3">
      <span><span className="block text-[15px]">{label}</span>{hint && <span className="block text-xs text-muted">{hint}</span>}</span>
      <input type="checkbox" role="switch" checked={checked} onChange={(e) => onChange(e.target.checked)} className="size-6 shrink-0 accent-[var(--color-accent)]" />
    </label>
  );
}

function Section({ id, title, children }: { id?: string; title: string; children: ReactNode }) {
  return <Card><section id={id} className="scroll-mt-20"><SectionTitle>{title}</SectionTitle><div className="space-y-3">{children}</div></section></Card>;
}

const MIDI_OPTIONS = Array.from({ length: 49 }, (_, i) => 36 + i); // C2–C6

export function SettingsPage() {
  const { data, updateProfile, updateSettings, setHymnPrefs } = useStore();
  const loc = useLocation();
  useEffect(() => { if (loc.hash) document.getElementById(loc.hash.slice(1))?.scrollIntoView(); }, [loc.hash]);
  const p = data.profile, s = data.settings;
  const [lo, hi] = p.vocalRange;
  return (
    <div className="space-y-4">
      <PageHeader title="Settings" />
      <Section title="Voice & learning">
        <div className="grid grid-cols-2 gap-3">
          <Field label="Lowest comfortable note"><Select value={lo} onChange={(e) => updateProfile({ vocalRange: [Number(e.target.value), hi], vocalRangeSet: true })}>{MIDI_OPTIONS.filter((m) => m <= hi - 9).map((m) => <option key={m} value={m}>{pitchName(spellMidi(m))}</option>)}</Select></Field>
          <Field label="Highest comfortable note"><Select value={hi} onChange={(e) => updateProfile({ vocalRange: [lo, Number(e.target.value)], vocalRangeSet: true })}>{MIDI_OPTIONS.filter((m) => m >= lo + 9).map((m) => <option key={m} value={m}>{pitchName(spellMidi(m))}</option>)}</Select></Field>
        </div>
        <div className="flex gap-2"><Button size="sm" variant="secondary" onClick={() => playPitch(lo)}>Play low</Button><Button size="sm" variant="secondary" onClick={() => playPitch(hi)}>Play high</Button></div>
        <p className="text-xs text-muted">Sight-singing melodies are generated inside this range (at least a 9th is required). {p.vocalRangeSet ? '' : 'Currently the default A3–E5.'}</p>
        <Field label="Default practice mode"><Select value={p.practice.defaultMode} onChange={(e) => updateProfile({ practice: { defaultMode: e.target.value as PracticeMode } })}>{PRACTICE_MODES.map((m) => <option key={m} value={m}>{MODE_INFO[m].label} (~{MODE_INFO[m].minutes} min)</option>)}</Select></Field>
        <Field label="Minor-key solfège"><Segmented ariaLabel="Minor solfège" value={p.learning.minorSolfege} onChange={(v) => updateProfile({ learning: { ...p.learning, minorSolfege: v } })} options={[{ value: 'do', label: 'Do-based (do re me)' }, { value: 'la', label: 'La-based (la ti do)' }]} /></Field>
        <Toggle label="Show solfège under sight-singing notes by default" hint="Counts as assisted: results stay below Fluent while labels are on." checked={p.learning.showSolfegeLabels} onChange={(v) => updateProfile({ learning: { ...p.learning, showSolfegeLabels: v } })} />
        <p className="text-xs text-muted">Challenge: {formatLong(p.challengeStart)} – 365 days. Placement: {p.placementStatus.replace('-', ' ')}.</p>
      </Section>

      <Section id="hymn" title="Hymn practice">
        <p className="text-sm text-muted">Mark the weekly practice steps you can already do. On those days you sight-read a hymn you have never played instead. The weekly challenge is always an unfamiliar hymn.</p>
        {HYMN_STEP_TITLES.slice(0, 6).map((t, i) => (
          <Toggle key={t} label={`Skip day ${i + 1}: ${t}`} checked={s.hymn.skipSteps.includes(i)}
            onChange={(v) => setHymnPrefs({ ...s.hymn, skipSteps: v ? [...s.hymn.skipSteps, i].sort((a, b) => a - b) : s.hymn.skipSteps.filter((x) => x !== i) })} />
        ))}
        <div>
          <div className="text-sm font-medium">Hymns from your own hymnal</div>
          {Object.keys(s.hymn.substitutes).length === 0
            ? <p className="text-sm text-muted">None yet. On a hymn-of-the-week screen, choose “Use a hymn from my hymnal”.</p>
            : <ul className="mt-1 space-y-1">{Object.entries(s.hymn.substitutes).sort(([a], [b]) => Number(a) - Number(b)).map(([w, h]) => (
              <li key={w} className="flex items-center justify-between gap-2 text-sm"><span>Week {w}: {h}</span>
                <Button size="sm" variant="ghost" onClick={() => { const rest = { ...s.hymn.substitutes }; delete rest[w]; setHymnPrefs({ ...s.hymn, substitutes: rest }); }}>Remove</Button></li>
            ))}</ul>}
        </div>
      </Section>

      <Section title="Appearance & accessibility">
        <Field label="Theme"><Segmented ariaLabel="Theme" value={s.theme} onChange={(v) => updateSettings({ theme: v })} options={[{ value: 'system', label: 'System' }, { value: 'light', label: 'Light' }, { value: 'dark', label: 'Dark' }]} /></Field>
        <Toggle label="Reduce motion" checked={s.accessibility.reducedMotion} onChange={(v) => updateSettings({ accessibility: { ...s.accessibility, reducedMotion: v } })} />
        <Toggle label="Larger notation" checked={s.accessibility.largeNotation} onChange={(v) => updateSettings({ accessibility: { ...s.accessibility, largeNotation: v } })} />
      </Section>

      <Section title="Audio & tapping">
        <TapCalibration value={s.tapLatencyMs} onSave={(ms) => updateSettings({ tapLatencyMs: ms })} />
      </Section>

      <Section title="VoiceNerd">
        <Field label="VoiceNerd web address (optional)" hint="Adds an “Open VoiceNerd” button to companion exercises. No account, API or sync is used — results are entered by hand.">
          <Input type="url" inputMode="url" placeholder="https://…" defaultValue={s.voiceNerdUrl} onBlur={(e) => { const v = e.target.value.trim(); if (!v || /^https?:\/\//.test(v)) updateSettings({ voiceNerdUrl: v }); }} />
        </Field>
      </Section>

      <Section title="Mastery thresholds">
        <Thresholds value={s.thresholds} onChange={(t) => updateSettings({ thresholds: t })} />
      </Section>

      <Section title="Publishing">
        <Field label="Reels per week"><Input type="number" min={0} max={14} value={s.publishing.reelsPerWeek} onChange={(e) => updateSettings({ publishing: { ...s.publishing, reelsPerWeek: Math.max(0, Math.min(14, Number(e.target.value) || 0)) } })} /></Field>
        <div>
          <div className="mb-1.5 text-sm font-medium">Publishing days</div>
          <div className="flex flex-wrap gap-1.5">
            {['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].map((d, i) => {
              const on = s.publishing.days.includes(i);
              return <button key={d} type="button" aria-pressed={on} onClick={() => updateSettings({ publishing: { ...s.publishing, days: on ? s.publishing.days.filter((x) => x !== i) : [...s.publishing.days, i].sort() } })} className={`min-h-11 min-w-12 rounded-xl border text-sm ${on ? 'border-accent bg-accent text-on-accent' : 'border-line bg-surface'}`}>{d}</button>;
            })}
          </div>
        </div>
      </Section>

      <DataSection />

      <Section title="Privacy">
        <p className="text-sm text-muted">Everything — journal, results, recordings references, plans — is stored only in this browser on this device (IndexedDB). The app has no server, no account, no analytics and sends nothing anywhere. The public website only contains the app's code. Export backups regularly: clearing browser data, or iOS removing data from an unused site, deletes it.</p>
      </Section>
    </div>
  );
}

function Thresholds({ value, onChange }: { value: MasteryThresholds; onChange: (t: MasteryThresholds) => void }) {
  const [t, setT] = useState(value);
  const [ladder, setLadder] = useState(value.reviewIntervals.join(', '));
  const pctField = (k: 'accuracy' | 'levelUp' | 'levelDown' | 'applied', label: string, hint: string) => (
    <Field label={label} hint={hint}><Input type="number" min={30} max={100} value={Math.round(t[k] * 100)} onChange={(e) => setT({ ...t, [k]: Math.max(0.3, Math.min(1, Number(e.target.value) / 100)) })} /></Field>
  );
  const intField = (k: 'minSessions' | 'fluentSessions' | 'retentionGapDays' | 'window', label: string, hint: string, min: number, max: number) => (
    <Field label={label} hint={hint}><Input type="number" min={min} max={max} value={t[k]} onChange={(e) => setT({ ...t, [k]: Math.max(min, Math.min(max, Math.round(Number(e.target.value) || min))) })} /></Field>
  );
  const parsed = ladder.split(/[ ,]+/).map(Number).filter((x) => Number.isFinite(x) && x > 0);
  const ladderOk = parsed.length >= 3 && parsed.every((x, i) => i === 0 || x >= parsed[i - 1]);
  const valid = ladderOk && t.levelDown < t.levelUp && t.minSessions <= t.fluentSessions;
  return (
    <>
      <p className="text-sm text-muted">These rules decide stage changes. A single perfect score never makes a skill mastered: Accurate needs results on separate days. Changes apply to results from now on.</p>
      <div className="grid grid-cols-2 gap-3">
        {pctField('accuracy', 'Accuracy for “Accurate” (%)', 'Recent item-weighted accuracy')}
        {intField('minSessions', 'Separate days for “Accurate”', '≥ 2 recommended', 1, 10)}
        {intField('fluentSessions', 'Days for “Fluent”', 'Consistency across days', 1, 15)}
        {intField('retentionGapDays', 'Retention gap (days)', 'Gap before a review proves retention', 2, 60)}
        {pctField('levelUp', 'Raise difficulty at (%)', 'Two sets in a row')}
        {pctField('levelDown', 'Ease difficulty below (%)', 'Two sets in a row')}
        {pctField('applied', 'Accuracy for “Applied” (%)', 'In unfamiliar practical material')}
        {intField('window', 'Result sets considered', 'Most recent sets per skill', 2, 20)}
      </div>
      <Field label="Spaced-review ladder (days)" hint="Intervals after each successful review, e.g. 1, 2, 4, 7, 14, 30, 60"><Input value={ladder} onChange={(e) => setLadder(e.target.value)} /></Field>
      {!valid && <Notice tone="warn">Check the values: the ease threshold must be below the raise threshold, “Accurate” days ≤ “Fluent” days, and the ladder needs at least three increasing intervals.</Notice>}
      <div className="flex gap-2">
        <Button disabled={!valid} onClick={() => onChange({ ...t, reviewIntervals: parsed })}>Save thresholds</Button>
        <Button variant="ghost" onClick={() => { setT(DEFAULT_THRESHOLDS); setLadder(DEFAULT_THRESHOLDS.reviewIntervals.join(', ')); onChange({ ...DEFAULT_THRESHOLDS, reviewIntervals: [...DEFAULT_THRESHOLDS.reviewIntervals] }); }}>Restore defaults</Button>
      </div>
    </>
  );
}

/** Measure how late taps register relative to heard clicks (screen + audio latency). */
function TapCalibration({ value, onSave }: { value: number; onSave: (ms: number) => void }) {
  const [state, setState] = useState<'idle' | 'running' | 'done'>('idle');
  const [result, setResult] = useState<number | null>(null);
  const clicks = useRef<number[]>([]);
  const taps = useRef<number[]>([]);
  const N = 12, interval = 0.6;
  const start = async () => {
    const c = await unlockAudio();
    if (!c) return;
    taps.current = [];
    const h = await playClip({ label: 'cal', events: [], clicks: Array.from({ length: N }, (_, i) => ({ t: i * interval, accent: i < 4 })) });
    if (!h) return;
    clicks.current = Array.from({ length: N }, (_, i) => h.startTime + i * interval + outputLatency());
    setState('running');
    await h.done;
    // Ignore the first four (count-in); match each later click with the nearest tap.
    const offs = clicks.current.slice(4).map((ct) => { let best = Infinity; for (const t of taps.current) if (Math.abs(t - ct) < Math.abs(best)) best = t - ct; return best; }).filter((x) => Math.abs(x) < interval / 2);
    if (offs.length < 5) { setResult(null); setState('done'); return; }
    offs.sort((a, b) => a - b);
    setResult(Math.round(offs[Math.floor(offs.length / 2)] * 1000));
    setState('done');
  };
  return (
    <div className="space-y-2">
      <p className="text-sm text-muted">Tap latency compensation: <strong className="text-ink">{value} ms</strong>. Calibrate with the headphones or speaker you practise with: listen to 4 count-in clicks, then tap along with the next 8.</p>
      {state === 'running' && (
        <button type="button" onPointerDown={(e) => { e.preventDefault(); taps.current.push(eventToAudioTime(e.timeStamp)); }} className="h-32 w-full touch-none select-none rounded-2xl border-2 border-accent bg-accent-soft text-lg font-medium">Tap with the clicks</button>
      )}
      {state === 'done' && (result === null ? <Notice tone="warn">Not enough taps matched the clicks. Try again and tap on every click after the first four.</Notice> : <Notice>Your taps land {Math.abs(result)} ms {result >= 0 ? 'after' : 'before'} the click on average.</Notice>)}
      <div className="flex flex-wrap gap-2">
        {state !== 'running' && <Button size="sm" variant="secondary" onClick={start}>{state === 'done' ? 'Calibrate again' : 'Calibrate'}</Button>}
        {state === 'done' && result !== null && <Button size="sm" onClick={() => { onSave(Math.max(-150, Math.min(250, result))); setState('idle'); }}>Use {result} ms</Button>}
        {value !== 0 && <Button size="sm" variant="ghost" onClick={() => onSave(0)}>Reset to 0</Button>}
      </div>
    </div>
  );
}

function DataSection() {
  const { data, replaceAll, clearAll, updateSettings } = useStore();
  const [info, setInfo] = useState<StorageInfo>({});
  const [pending, setPending] = useState<AppData | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const [confirmClear, setConfirmClear] = useState('');
  useEffect(() => { void storageInfo().then(setInfo); }, [data]);
  const stamp = localYmd();
  const exportJson = () => {
    download(`musicianship-backup-${stamp}.json`, JSON.stringify(makeBackup(data), null, 1), 'application/json');
    void updateSettings({ lastBackupAt: new Date().toISOString() });
  };
  const onFile = async (f: File | undefined) => {
    setErr(null); setMsg(null); setPending(null);
    if (!f) return;
    if (f.size > 50 * 1024 * 1024) { setErr('That file is too large to be a backup from this app.'); return; }
    try { setPending(parseBackup(await f.text())); }
    catch (e) { setErr(e instanceof ImportError ? e.message : 'That file is not valid JSON, so nothing was imported.'); }
  };
  const mb = (b?: number) => (b === undefined ? '—' : `${(b / 1024 / 1024).toFixed(1)} MB`);
  return (
    <Section id="data" title="Your data">
      <p className="text-sm text-muted">{data.attempts.length} results · {data.sessions.length} sessions · {data.journal.length} journal entries · {data.assessments.length} assessments · {data.content.length} content items. Last backup: {data.settings.lastBackupAt ? formatLong(data.settings.lastBackupAt.slice(0, 10)) : 'never'}.</p>
      <div className="flex flex-wrap gap-2">
        <Button onClick={exportJson}>Export full backup (JSON)</Button>
      </div>
      <div className="flex flex-wrap gap-2">
        <Button size="sm" variant="secondary" onClick={() => download(`musicianship-results-${stamp}.csv`, attemptsCsv(data.attempts), 'text/csv')}>Results CSV</Button>
        <Button size="sm" variant="secondary" onClick={() => download(`musicianship-sessions-${stamp}.csv`, sessionsCsv(data), 'text/csv')}>Sessions CSV</Button>
        <Button size="sm" variant="secondary" onClick={() => download(`musicianship-assessments-${stamp}.csv`, assessmentsCsv(data), 'text/csv')}>Assessments CSV</Button>
        <Button size="sm" variant="secondary" onClick={() => download(`musicianship-journal-${stamp}.csv`, journalCsv(data), 'text/csv')}>Journal CSV</Button>
        <Button size="sm" variant="secondary" onClick={() => download(`musicianship-content-${stamp}.csv`, contentCsv(data), 'text/csv')}>Content CSV</Button>
        <Button size="sm" variant="secondary" onClick={() => download(`voicenerd-feedback-${stamp}.csv`, feedbackCsv(data), 'text/csv')}>VoiceNerd feedback CSV</Button>
      </div>
      <Field label="Restore from backup" hint="Validated first. Restoring replaces everything currently on this device.">
        <input type="file" accept="application/json,.json" onChange={(e) => { void onFile(e.target.files?.[0]); e.target.value = ''; }} className="block w-full text-sm file:mr-3 file:min-h-11 file:rounded-xl file:border-0 file:bg-surface-2 file:px-4 file:font-medium" />
      </Field>
      {err && <Notice tone="bad">{err}</Notice>}
      {pending && (
        <Notice tone="warn">
          <p>Backup is valid: {pending.attempts.length} results, {pending.sessions.length} sessions, {pending.journal.length} journal entries. Replace the data on this device with it?</p>
          <div className="mt-2 flex gap-2"><Button size="sm" onClick={async () => { await replaceAll(pending); setPending(null); setMsg('Backup restored.'); }}>Replace my data</Button><Button size="sm" variant="ghost" onClick={() => setPending(null)}>Cancel</Button></div>
        </Notice>
      )}
      {msg && <Notice tone="good">{msg}</Notice>}
      <div className="text-sm text-muted">Storage used: {mb(info.usage)} of {mb(info.quota)} available · {info.persisted ? 'Protected from automatic clearing' : 'Not protected from automatic clearing'}</div>
      {!info.persisted && <Button size="sm" variant="secondary" onClick={async () => { const ok = await requestPersistence(); setInfo(await storageInfo()); setMsg(ok ? 'The browser agreed to keep your data.' : 'The browser declined (common on iPhone unless the app is added to the Home Screen). Keep exporting backups.'); }}>Ask the browser to keep my data</Button>}
      <Field label="Backup reminder (days)"><Input type="number" min={1} max={60} value={data.settings.backupReminderDays} onChange={(e) => updateSettings({ backupReminderDays: Math.max(1, Math.min(60, Number(e.target.value) || 7)) })} /></Field>
      <div className="border-t border-line pt-3">
        <Field label="Erase all data on this device" hint="Type ERASE to confirm. Export a backup first."><Input value={confirmClear} onChange={(e) => setConfirmClear(e.target.value)} /></Field>
        <Button variant="danger" className="mt-2" disabled={confirmClear !== 'ERASE'} onClick={async () => { await clearAll(); setConfirmClear(''); setMsg('All data erased.'); }}>Erase everything</Button>
      </div>
    </Section>
  );
}
