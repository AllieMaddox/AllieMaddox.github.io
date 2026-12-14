import { useMemo, useState } from 'react';
import { NavLink } from 'react-router-dom';
import { useStore } from '../state/store';
import { CONTENT_STATUSES, type ContentEntry, type ContentStatus } from '../db/schema';
import { addDays, challengeDay, formatShort, weekday, weekdayShort } from '../lib/dates';
import { randomId } from '../lib/rng';
import prompts from '../content/prompts.json';
import { monthRange, periodSummary } from '../engine/summaries';
import { STAGES } from '../db/schema';
import { getSkill } from '../engine/curriculum';
import { Badge, Button, Card, cx, Empty, Field, Input, PageHeader, Segmented, SectionTitle, Select, TextArea, Notice } from '../components/ui';
import { Icon } from '../components/Icon';

const CATEGORIES: string[] = prompts.contentCategories;

function ContentTabs() {
  const tabs = [['/content', 'Planner'], ['/content/calendar', 'Schedule'], ['/content/prompts', 'Ideas'], ['/content/share', 'Share']];
  return (
    <nav className="mb-4 flex gap-1 rounded-xl bg-surface-2 p-1" aria-label="Content sections">
      {tabs.map(([to, l]) => <NavLink key={to} to={to} end className={({ isActive }) => cx('min-h-9 flex-1 rounded-lg px-2 py-2 text-center text-sm font-medium', isActive ? 'bg-surface text-ink shadow-sm' : 'text-muted')}>{l}</NavLink>)}
    </nav>
  );
}

const STATUS_TONE: Record<ContentStatus, 'neutral' | 'accent' | 'warn' | 'good'> = { idea: 'neutral', planned: 'accent', filmed: 'warn', edited: 'warn', scheduled: 'accent', published: 'good' };

function blank(today: string, start: string, plannedDate?: string): ContentEntry {
  const now = new Date().toISOString();
  return { id: randomId('ct-'), challengeDay: challengeDay(plannedDate ?? today, start), category: CATEGORIES[0], title: '', hook: '', talkingPoints: '', footage: '', script: '', caption: '', cta: '', assets: [], plannedDate, status: plannedDate ? 'planned' : 'idea', createdAt: now, updatedAt: now };
}

export function ContentPage() {
  const { data, today } = useStore();
  const [edit, setEdit] = useState<ContentEntry | null>(null);
  const [status, setStatus] = useState<ContentStatus | 'all'>('all');
  if (edit) return <ContentEditor entry={edit} onDone={() => setEdit(null)} />;
  const list = data.content.filter((c) => status === 'all' || c.status === status).sort((a, b) => (a.plannedDate ?? '9999').localeCompare(b.plannedDate ?? '9999') || b.updatedAt.localeCompare(a.updatedAt));
  return (
    <div className="space-y-4">
      <PageHeader title="Content Studio" subtitle="Plan reels from real practice. Nothing is published from here." actions={<Button onClick={() => setEdit(blank(today, data.profile.challengeStart))}><Icon name="plus" className="size-5" />New</Button>} />
      <ContentTabs />
      <div className="flex gap-1.5 overflow-x-auto pb-1">
        {(['all', ...CONTENT_STATUSES] as const).map((s) => <button key={s} type="button" aria-pressed={status === s} onClick={() => setStatus(s)} className={cx('min-h-9 whitespace-nowrap rounded-full border px-3 text-sm capitalize', status === s ? 'border-accent bg-accent-soft' : 'border-line')}>{s} {s !== 'all' && <span className="text-muted">{data.content.filter((c) => c.status === s).length}</span>}</button>)}
      </div>
      {list.length === 0 ? <Empty title="No content yet">Save the daily reel idea from Today, or start one here.</Empty> : (
        <ul className="space-y-2">
          {list.map((c) => (
            <li key={c.id}>
              <button type="button" onClick={() => setEdit(c)} className="block w-full rounded-2xl border border-line bg-surface p-3.5 text-left hover:border-accent">
                <div className="flex flex-wrap items-center gap-1.5 text-xs"><Badge tone={STATUS_TONE[c.status]}>{c.status}</Badge><span className="text-muted">{c.category}{c.plannedDate ? ` · ${formatShort(c.plannedDate)}` : ''}{c.challengeDay ? ` · Day ${c.challengeDay}` : ''}</span></div>
                <div className="mt-1 font-medium">{c.title || <span className="text-muted">Untitled</span>}</div>
                {c.hook && <p className="mt-0.5 line-clamp-1 text-sm text-muted">{c.hook}</p>}
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function ContentEditor({ entry, onDone }: { entry: ContentEntry; onDone: () => void }) {
  const { data, saveContent, deleteContent } = useStore();
  const [c, setC] = useState(entry);
  const [assets, setAssets] = useState(entry.assets.join('\n'));
  const set = <K extends keyof ContentEntry>(k: K, v: ContentEntry[K]) => setC((x) => ({ ...x, [k]: v }));
  const setMetric = (k: keyof NonNullable<ContentEntry['metrics']>, v: string) => setC((x) => ({ ...x, metrics: { ...(x.metrics ?? {}), [k]: v === '' ? undefined : Math.max(0, Number(v)) } }));
  return (
    <div className="space-y-4">
      <PageHeader title={data.content.some((x) => x.id === c.id) ? 'Edit reel' : 'New reel'} />
      <Card className="space-y-3">
        <Field label="Title"><Input value={c.title} onChange={(e) => set('title', e.target.value)} /></Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Category"><Select value={c.category} onChange={(e) => set('category', e.target.value)}>{[...new Set([...CATEGORIES, c.category])].map((x) => <option key={x}>{x}</option>)}</Select></Field>
          <Field label="Status"><Select value={c.status} onChange={(e) => set('status', e.target.value as ContentStatus)}>{CONTENT_STATUSES.map((x) => <option key={x}>{x}</option>)}</Select></Field>
          <Field label="Planned date"><Input type="date" value={c.plannedDate ?? ''} onChange={(e) => set('plannedDate', e.target.value || undefined)} /></Field>
          <Field label="Challenge day"><Input type="number" min={1} max={365} value={c.challengeDay ?? ''} onChange={(e) => set('challengeDay', e.target.value ? Number(e.target.value) : null)} /></Field>
        </div>
        <Field label="Hook" hint="The first two seconds."><Input value={c.hook} onChange={(e) => set('hook', e.target.value)} /></Field>
        <Field label="Talking points"><TextArea value={c.talkingPoints} onChange={(e) => set('talkingPoints', e.target.value)} /></Field>
        <Field label="Footage needed"><TextArea value={c.footage} onChange={(e) => set('footage', e.target.value)} /></Field>
        <Field label="Script"><TextArea rows={5} value={c.script} onChange={(e) => set('script', e.target.value)} /></Field>
        <Field label="Caption"><TextArea value={c.caption} onChange={(e) => set('caption', e.target.value)} /></Field>
        <Field label="Call to action"><Input value={c.cta} onChange={(e) => set('cta', e.target.value)} /></Field>
        <Field label="Linked assets" hint="One per line: clip names, file paths or links."><TextArea value={assets} onChange={(e) => setAssets(e.target.value)} /></Field>
        {c.status === 'published' && (
          <>
            <Field label="Published URL"><Input type="url" value={c.publishedUrl ?? ''} onChange={(e) => set('publishedUrl', e.target.value || undefined)} /></Field>
            <div className="grid grid-cols-3 gap-2">
              {(['views', 'likes', 'comments', 'shares', 'saves'] as const).map((k) => <Field key={k} label={k[0].toUpperCase() + k.slice(1)}><Input type="number" min={0} inputMode="numeric" value={c.metrics?.[k] ?? ''} onChange={(e) => setMetric(k, e.target.value)} /></Field>)}
            </div>
            <p className="text-xs text-muted">Entered by you from the platform's own insights. No platform is connected.</p>
          </>
        )}
      </Card>
      <div className="flex gap-2">
        <Button onClick={async () => { await saveContent({ ...c, assets: assets.split('\n').map((x) => x.trim()).filter(Boolean), updatedAt: new Date().toISOString() }); onDone(); }}>Save</Button>
        <Button variant="ghost" onClick={onDone}>Cancel</Button>
        {data.content.some((x) => x.id === c.id) && <Button variant="ghost" className="ml-auto text-bad" onClick={async () => { if (confirm('Delete this item?')) { await deleteContent(c.id); onDone(); } }}>Delete</Button>}
      </div>
    </div>
  );
}

export function ContentCalendarPage() {
  const { data, today } = useStore();
  const [edit, setEdit] = useState<ContentEntry | null>(null);
  const pub = data.settings.publishing;
  const slots = useMemo(() => {
    const out: string[] = [];
    for (let i = 0; i < 28; i++) { const d = addDays(today, i); if (pub.days.includes(weekday(d))) out.push(d); }
    return out;
  }, [today, pub.days]);
  if (edit) return <ContentEditor entry={edit} onDone={() => setEdit(null)} />;
  const weeks = [0, 1, 2, 3].map((w) => slots.filter((d) => Math.floor((Date.parse(d) - Date.parse(today)) / 864e5 / 7) === w));
  return (
    <div className="space-y-4">
      <PageHeader title="Content Studio" subtitle={`Publishing rhythm: ${pub.reelsPerWeek} reels a week on ${pub.days.map((d) => ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'][d]).join(', ')}. Change it in Settings.`} />
      <ContentTabs />
      {pub.days.length !== pub.reelsPerWeek && <Notice tone="warn">Your publishing days ({pub.days.length}) don't match reels per week ({pub.reelsPerWeek}). Adjust in Settings.</Notice>}
      {weeks.map((w, i) => (
        <Card key={i}>
          <SectionTitle>{i === 0 ? 'Next 7 days' : `Week ${i + 1}`}</SectionTitle>
          <ul className="space-y-1.5">
            {w.map((d) => {
              const items = data.content.filter((c) => c.plannedDate === d);
              return (
                <li key={d} className="flex items-start gap-3">
                  <div className="w-20 shrink-0 pt-2 text-sm"><div className="font-medium">{weekdayShort(d)}</div><div className="text-xs text-muted">{formatShort(d)}</div></div>
                  <div className="flex-1 space-y-1">
                    {items.map((c) => <button key={c.id} type="button" onClick={() => setEdit(c)} className="flex w-full items-center gap-2 rounded-xl border border-line px-3 py-2 text-left text-sm hover:border-accent"><Badge tone={STATUS_TONE[c.status]}>{c.status}</Badge><span className="flex-1 truncate">{c.title || 'Untitled'}</span></button>)}
                    {!items.length && <button type="button" onClick={() => setEdit(blank(today, data.profile.challengeStart, d))} className="flex min-h-10 w-full items-center gap-2 rounded-xl border border-dashed border-line px-3 text-left text-sm text-muted hover:border-accent"><Icon name="plus" className="size-4" />Plan a reel</button>}
                  </div>
                </li>
              );
            })}
          </ul>
        </Card>
      ))}
      {data.content.filter((c) => c.status === 'idea' && !c.plannedDate).length > 0 && <p className="text-sm text-muted">{data.content.filter((c) => c.status === 'idea' && !c.plannedDate).length} unscheduled ideas in the Planner — open one and give it a date.</p>}
    </div>
  );
}

export function ContentPromptsPage() {
  const { lessonFor, today, data, saveContent } = useStore();
  const lesson = lessonFor(today);
  const [saved, setSaved] = useState<string[]>([]);
  const ideas = Object.entries(prompts.reelIdeas as Record<string, string[]>);
  const vars = (s: string) => s.replace('{day}', String(lesson.challengeDay ?? 0)).replace('{objective}', getSkill(lesson.primary.skillId).name.toLowerCase());
  const save = async (text: string, category: string) => {
    const now = new Date().toISOString();
    await saveContent({ ...blank(today, data.profile.challengeStart), title: text.slice(0, 80), talkingPoints: text, category, createdAt: now, updatedAt: now });
    setSaved((s) => [...s, text]);
  };
  return (
    <div className="space-y-4">
      <PageHeader title="Content Studio" subtitle="Ideas drawn from today's lesson and the content categories." />
      <ContentTabs />
      <Card>
        <SectionTitle>Today</SectionTitle>
        <p className="text-[15px]">{lesson.reelIdea}</p>
        <Button size="sm" variant="secondary" className="mt-2" disabled={saved.includes(lesson.reelIdea)} onClick={() => save(lesson.reelIdea, 'Learning journey')}>{saved.includes(lesson.reelIdea) ? 'Saved' : 'Save as idea'}</Button>
        <p className="mt-3 text-sm text-muted">Documentation prompt: {lesson.docPrompt}</p>
      </Card>
      <Card>
        <SectionTitle>Categories</SectionTitle>
        <div className="flex flex-wrap gap-1.5">{CATEGORIES.map((c) => <Badge key={c}>{c}</Badge>)}</div>
      </Card>
      {ideas.map(([k, list]) => (
        <Card key={k}>
          <SectionTitle>{k === 'A' ? 'Musical literacy' : k === 'B' ? 'Rhythm' : k === 'C' ? 'Ear training' : k === 'D' ? 'Theory' : k === 'E' ? 'Sight-singing' : k === 'monthEnd' ? 'Month end' : k[0].toUpperCase() + k.slice(1)}</SectionTitle>
          <ul className="space-y-2">{list.map((t) => { const text = vars(t); return (
            <li key={t} className="flex items-start gap-2 text-[15px]"><span className="flex-1">{text}</span><Button size="sm" variant="ghost" disabled={saved.includes(text)} onClick={() => save(text, k === 'travel' ? 'Travel practice' : k === 'monthEnd' ? 'Monthly progress comparisons' : 'Learning journey')}>{saved.includes(text) ? 'Saved' : 'Save'}</Button></li>
          ); })}</ul>
        </Card>
      ))}
    </div>
  );
}

/** Share summary: only the pieces the learner ticks are included. Nothing is sent anywhere. */
export function SharePage() {
  const { data, today, masteryMap } = useStore();
  const [period, setPeriod] = useState<'week' | 'month'>('week');
  const [from, to] = period === 'week' ? [addDays(today, -6), today] : monthRange(today);
  const s = periodSummary(data, from, to);
  const [pick, setPick] = useState({ days: true, minutes: true, accuracy: false, milestones: true, stages: false, journal: false });
  const [copied, setCopied] = useState(false);
  const day = challengeDay(today, data.profile.challengeStart);
  const lines: string[] = [];
  lines.push(day ? `The Musicianship Project — day ${day} of 365` : 'The Musicianship Project');
  if (pick.days) lines.push(`Practised ${s.daysPractised} of the last ${s.daysInPeriod} days.`);
  if (pick.minutes) lines.push(`${s.minutes} minutes of practice.`);
  if (pick.accuracy && s.measured.length) lines.push('Measured accuracy: ' + s.measured.map((m) => `${m.track} ${Math.round(m.accuracy * 100)}%`).join(' · '));
  if (pick.milestones && s.milestones.length) lines.push(...s.milestones.slice(-5).map((m) => `• ${m.replace(/^[^:]+: /, '')}`));
  if (pick.stages) {
    const fluent = Object.values(masteryMap).filter((m) => m.stage >= 4).length;
    const accurate = Object.values(masteryMap).filter((m) => m.stage === 3).length;
    lines.push(`${fluent} skills fluent or beyond, ${accurate} accurate (stages: ${STAGES.slice(3).join(' → ')}).`);
  }
  if (pick.journal && s.journalHighlights.some((h) => h.kind === 'breakthrough')) lines.push(...s.journalHighlights.filter((h) => h.kind === 'breakthrough').slice(-2).map((h) => `“${h.text}”`));
  const text = lines.join('\n');
  const opts: [keyof typeof pick, string][] = [['days', 'Days practised'], ['minutes', 'Minutes'], ['accuracy', 'Measured accuracy by track'], ['milestones', 'Milestones (stage & level changes)'], ['stages', 'Skill-stage counts'], ['journal', 'Breakthroughs from my journal (my own words)']];
  return (
    <div className="space-y-4">
      <PageHeader title="Content Studio" subtitle="Build a shareable progress summary. Only what you tick is included; nothing leaves the device unless you paste it somewhere." />
      <ContentTabs />
      <Segmented ariaLabel="Period" value={period} onChange={setPeriod} options={[{ value: 'week', label: 'Last 7 days' }, { value: 'month', label: 'This month' }]} />
      <Card className="space-y-1">
        {opts.map(([k, l]) => <label key={k} className="flex min-h-11 items-center gap-3 text-[15px]"><input type="checkbox" className="size-5" checked={pick[k]} onChange={(e) => setPick((p) => ({ ...p, [k]: e.target.checked }))} />{l}</label>)}
      </Card>
      <Card>
        <div className="mb-2 text-xs font-medium uppercase tracking-wider text-muted">Preview</div>
        <pre className="whitespace-pre-wrap font-sans text-[15px]">{text}</pre>
      </Card>
      <div className="flex gap-2">
        <Button onClick={async () => { try { await navigator.clipboard.writeText(text); setCopied(true); setTimeout(() => setCopied(false), 2000); } catch { setCopied(false); alert('Copy failed — select the preview text and copy it manually.'); } }}>{copied ? 'Copied' : 'Copy text'}</Button>
        {'share' in navigator && <Button variant="secondary" onClick={() => navigator.share({ text }).catch(() => undefined)}>Share…</Button>}
      </div>
    </div>
  );
}
