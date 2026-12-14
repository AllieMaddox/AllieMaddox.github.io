import { useMemo, useState } from 'react';
import { Link, NavLink, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { useStore } from '../state/store';
import type { JournalEntry, ProductFeedback } from '../db/schema';
import { challengeDay, formatLong, formatShort, addDays } from '../lib/dates';
import { randomId } from '../lib/rng';
import { SKILLS, getSkill } from '../engine/curriculum';
import { monthRange, periodSummary, weekRange, type PeriodSummary } from '../engine/summaries';
import { Badge, Button, Card, cx, Empty, Field, Input, LinkButton, PageHeader, pct, Rating, SectionTitle, Segmented, Select, TextArea } from '../components/ui';
import { Icon } from '../components/Icon';

export function JournalTabs() {
  const tabs = [['/journal', 'Entries'], ['/journal/summaries', 'Summaries'], ['/journal/feedback', 'VoiceNerd feedback']];
  return (
    <nav className="mb-4 flex gap-1 rounded-xl bg-surface-2 p-1" aria-label="Journal sections">
      {tabs.map(([to, l]) => <NavLink key={to} to={to} end className={({ isActive }) => cx('min-h-9 flex-1 rounded-lg px-2 py-2 text-center text-sm font-medium', isActive ? 'bg-surface text-ink shadow-sm' : 'text-muted')}>{l}</NavLink>)}
    </nav>
  );
}

export function JournalPage() {
  const { data } = useStore();
  const [q, setQ] = useState('');
  const [tag, setTag] = useState('');
  const tags = [...new Set(data.journal.flatMap((j) => j.tags))].sort();
  const list = data.journal
    .filter((j) => !tag || j.tags.includes(tag))
    .filter((j) => !q || [j.learned, j.challenged, j.breakthrough, j.observations, ...j.tags, ...j.skillsPracticed.map((s) => getSkill(s)?.name ?? '')].join(' ').toLowerCase().includes(q.toLowerCase()))
    .sort((a, b) => b.date.localeCompare(a.date) || b.createdAt.localeCompare(a.createdAt));
  return (
    <div className="space-y-4">
      <PageHeader title="Journal" subtitle="Private to this device. Never uploaded." actions={<LinkButton to="/journal/new"><Icon name="plus" className="size-5" />New</LinkButton>} />
      <JournalTabs />
      <div className="relative">
        <Icon name="search" className="pointer-events-none absolute left-3 top-3 size-5 text-faint" />
        <Input aria-label="Search journal" placeholder="Search entries" value={q} onChange={(e) => setQ(e.target.value)} className="pl-10" />
      </div>
      {tags.length > 0 && (
        <div className="flex flex-wrap gap-1.5">
          {tags.map((t) => <button key={t} type="button" aria-pressed={tag === t} onClick={() => setTag(tag === t ? '' : t)} className={cx('min-h-9 rounded-full border px-3 text-sm', tag === t ? 'border-accent bg-accent-soft' : 'border-line')}>#{t}</button>)}
        </div>
      )}
      {list.length === 0 ? <Empty title={data.journal.length ? 'No matching entries' : 'No entries yet'}>{data.journal.length ? 'Try another search.' : 'Finish a session and write a few lines — what you learned, what was hard, any breakthrough.'}</Empty> : (
        <ul className="space-y-2">
          {list.map((j) => (
            <li key={j.id}>
              <Link to={`/journal/${j.id}`} className="block rounded-2xl border border-line bg-surface p-3.5 hover:border-accent">
                <div className="flex items-center gap-2 text-xs text-muted"><span>{formatLong(j.date)}</span>{j.challengeDay ? <span>· Day {j.challengeDay}</span> : null}{j.durationMinutes ? <span>· {j.durationMinutes} min</span> : null}{j.confidence ? <span>· confidence {j.confidence}/5</span> : null}</div>
                <p className="mt-1 line-clamp-2 text-[15px]">{j.learned || j.breakthrough || j.challenged || j.observations || <span className="text-muted">(empty)</span>}</p>
                {j.breakthrough && <Badge tone="good" className="mt-1">Breakthrough</Badge>}
              </Link>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

export function JournalEditPage() {
  const { id } = useParams();
  const [sp] = useSearchParams();
  const { data, today, saveJournal, deleteJournal } = useStore();
  const nav = useNavigate();
  const existing = id ? data.journal.find((j) => j.id === id) : undefined;
  const session = data.sessions.find((s) => s.id === (sp.get('session') ?? existing?.sessionId));
  const prompt = sp.get('prompt');
  const initial = useMemo<JournalEntry>(() => {
    if (existing) return existing;
    const date = session?.date ?? today;
    const now = new Date().toISOString();
    const skills = [...new Set(data.attempts.filter((a) => a.sessionId === session?.id || (!session && a.date === date)).flatMap((a) => a.skillIds))];
    return { id: randomId('jr-'), date, challengeDay: challengeDay(date, data.profile.challengeStart), sessionId: session?.id, mode: session?.mode, durationMinutes: session?.durationMinutes || undefined, skillsPracticed: skills, learned: '', challenged: '', breakthrough: '', observations: prompt ? `Prompt: ${prompt}\n` : '', recordings: [], tags: [], createdAt: now, updatedAt: now };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [existing?.id]);
  const [e, setE] = useState<JournalEntry>(initial);
  const [tagText, setTagText] = useState(initial.tags.join(', '));
  const [recText, setRecText] = useState(initial.recordings.join('\n'));
  const set = <K extends keyof JournalEntry>(k: K, v: JournalEntry[K]) => setE((x) => ({ ...x, [k]: v }));
  if (id && !existing) return <Empty title="Entry not found" />;
  const save = async () => {
    await saveJournal({ ...e, challengeDay: challengeDay(e.date, data.profile.challengeStart), tags: tagText.split(',').map((t) => t.trim().replace(/^#/, '')).filter(Boolean), recordings: recText.split('\n').map((t) => t.trim()).filter(Boolean), updatedAt: new Date().toISOString() });
    nav('/journal');
  };
  return (
    <div className="space-y-4">
      <PageHeader title={existing ? 'Edit entry' : 'New entry'} subtitle={formatLong(e.date) + (e.challengeDay ? ` · Day ${e.challengeDay}` : '')} />
      {prompt && <Card className="text-sm"><span className="font-medium">Prompt: </span>{prompt}</Card>}
      <Card className="space-y-4">
        <div className="grid grid-cols-2 gap-3">
          <Field label="Date"><Input type="date" max={today} value={e.date} onChange={(ev) => set('date', ev.target.value)} /></Field>
          <Field label="Minutes"><Input type="number" inputMode="numeric" value={e.durationMinutes ?? ''} onChange={(ev) => set('durationMinutes', ev.target.value ? Number(ev.target.value) : undefined)} /></Field>
        </div>
        <Field label="Skills practised">
          <div className="flex flex-wrap gap-1.5">
            {e.skillsPracticed.map((s) => <button key={s} type="button" onClick={() => set('skillsPracticed', e.skillsPracticed.filter((x) => x !== s))} className="min-h-9 rounded-full bg-surface-2 px-3 text-sm">{getSkill(s).name} ×</button>)}
            <Select aria-label="Add skill" value="" onChange={(ev) => ev.target.value && set('skillsPracticed', [...e.skillsPracticed, ev.target.value])} className="w-auto min-w-40">
              <option value="">Add skill…</option>{SKILLS.filter((s) => !e.skillsPracticed.includes(s.id)).map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
            </Select>
          </div>
        </Field>
        <Field label="What I learned"><TextArea value={e.learned} onChange={(ev) => set('learned', ev.target.value)} /></Field>
        <Field label="What challenged me"><TextArea value={e.challenged} onChange={(ev) => set('challenged', ev.target.value)} /></Field>
        <Field label="Breakthroughs"><TextArea value={e.breakthrough} onChange={(ev) => set('breakthrough', ev.target.value)} /></Field>
        <Field label="Confidence (1–5)"><Rating ariaLabel="Confidence" value={e.confidence} onChange={(v) => set('confidence', v)} labels={['Low', 'High']} /></Field>
        <Field label="Observations"><TextArea rows={4} value={e.observations} onChange={(ev) => set('observations', ev.target.value)} /></Field>
        <Field label="Recording references" hint="One per line — voice memo names, file names or links. The files themselves stay where they are."><TextArea value={recText} onChange={(ev) => setRecText(ev.target.value)} /></Field>
        <Field label="Tags" hint="Comma-separated, e.g. intervals, rehearsal"><Input value={tagText} onChange={(ev) => setTagText(ev.target.value)} /></Field>
      </Card>
      <div className="flex gap-2">
        <Button onClick={save}>Save</Button>
        <Button variant="ghost" onClick={() => nav(-1)}>Cancel</Button>
        {existing && <Button variant="ghost" className="ml-auto text-bad" onClick={async () => { if (confirm('Delete this entry?')) { await deleteJournal(existing.id); nav('/journal'); } }}>Delete</Button>}
      </div>
    </div>
  );
}

export function SummariesPage() {
  const { data, today } = useStore();
  const [kind, setKind] = useState<'week' | 'month'>('week');
  const [anchor, setAnchor] = useState(today);
  const [from, to] = kind === 'week' ? weekRange(anchor) : monthRange(anchor);
  const s = periodSummary(data, from, to);
  const shift = (dir: number) => setAnchor(kind === 'week' ? addDays(anchor, dir * 7) : addDays(dir > 0 ? to : from, dir));
  return (
    <div className="space-y-4">
      <PageHeader title="Journal" subtitle="Summaries are built only from what you recorded." />
      <JournalTabs />
      <Segmented ariaLabel="Period" value={kind} onChange={(k) => { setKind(k); setAnchor(today); }} options={[{ value: 'week', label: 'Weekly' }, { value: 'month', label: 'Monthly' }]} />
      <div className="flex items-center justify-between">
        <Button variant="ghost" aria-label="Previous period" onClick={() => shift(-1)}><Icon name="back" className="size-5" /></Button>
        <div className="font-display text-lg">{formatShort(from)} – {formatShort(to)}</div>
        <Button variant="ghost" aria-label="Next period" disabled={to >= today} onClick={() => shift(1)}><Icon name="next" className="size-5" /></Button>
      </div>
      <SummaryCard s={s} />
    </div>
  );
}

export function SummaryCard({ s }: { s: PeriodSummary }) {
  if (!s.daysPractised && !s.journalHighlights.length) return <Empty title="Nothing recorded in this period" />;
  return (
    <Card className="space-y-4 text-[15px]">
      <p>Practised <strong>{s.daysPractised}</strong> of {s.daysInPeriod} days · <strong>{s.minutes}</strong> minutes · {s.sessions} session{s.sessions === 1 ? '' : 's'}{s.confidence ? ` · average journal confidence ${s.confidence}/5` : ''}.</p>
      {s.measured.length > 0 && (
        <div><div className="mb-1 text-sm font-medium">Measured accuracy</div>
          <ul className="space-y-0.5 text-sm">{s.measured.map((m) => <li key={m.track} className="flex justify-between"><span>{m.track}</span><span className="tabular-nums">{pct(m.accuracy)} <span className="text-muted">({m.n} items)</span></span></li>)}</ul>
          {(s.selfReported > 0 || s.external > 0) && <p className="mt-1 text-xs text-muted">Not included: {s.selfReported} self-assessed and {s.external} external result sets.</p>}
        </div>
      )}
      {s.mostPractised.length > 0 && <p className="text-sm"><span className="font-medium">Most practised: </span>{s.mostPractised.map((m) => `${m.skill} (${m.sets})`).join(', ')}</p>}
      {s.milestones.length > 0 && <div><div className="mb-1 text-sm font-medium">Milestones</div><ul className="list-disc space-y-0.5 pl-5 text-sm">{s.milestones.map((m) => <li key={m}>{m}</li>)}</ul></div>}
      {s.journalHighlights.length > 0 && <div><div className="mb-1 text-sm font-medium">From your journal</div><ul className="space-y-1 text-sm">{s.journalHighlights.map((h, i) => <li key={i}><span className="text-muted">{formatShort(h.date)} · {h.kind}: </span>{h.text}</li>)}</ul></div>}
    </Card>
  );
}

const EMPTY_FB = (date: string): ProductFeedback => {
  const now = new Date().toISOString();
  return { id: randomId('fb-'), date, feature: '', context: '', observation: '', friction: '', missing: '', improvement: '', educationalImpact: '', classification: 'unsure', severity: 'medium', priority: 'P3', evidence: '', status: 'open', createdAt: now, updatedAt: now };
};

export function FeedbackPage() {
  const { data, today, saveFeedback, deleteFeedback } = useStore();
  const [edit, setEdit] = useState<ProductFeedback | null>(null);
  const [filter, setFilter] = useState<'all' | 'product' | 'learning' | 'unsure'>('all');
  const list = data.feedback.filter((f) => filter === 'all' || f.classification === filter).sort((a, b) => a.priority.localeCompare(b.priority) || b.date.localeCompare(a.date));
  if (edit) {
    const set = <K extends keyof ProductFeedback>(k: K, v: ProductFeedback[K]) => setEdit((x) => x && { ...x, [k]: v });
    return (
      <div className="space-y-4">
        <PageHeader title="VoiceNerd feedback" subtitle="Product observations from using VoiceNerd as a learner." />
        <Card className="space-y-3">
          <Field label="Is this about the product or about my learning?" hint="Keep them apart: a skill you haven't learned yet is not a product defect, and a confusing screen is not a learning gap.">
            <Segmented ariaLabel="Classification" value={edit.classification} onChange={(v) => set('classification', v)} options={[{ value: 'product', label: 'Product issue' }, { value: 'learning', label: 'My learning' }, { value: 'unsure', label: 'Not sure' }]} />
          </Field>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Date"><Input type="date" value={edit.date} max={today} onChange={(e) => set('date', e.target.value)} /></Field>
            <Field label="Feature"><Input value={edit.feature} onChange={(e) => set('feature', e.target.value)} placeholder="e.g. Interval training" /></Field>
          </div>
          <Field label="Context of use"><TextArea value={edit.context} onChange={(e) => set('context', e.target.value)} placeholder="Where, which mode, what you were trying to do" /></Field>
          <Field label="Observation"><TextArea value={edit.observation} onChange={(e) => set('observation', e.target.value)} /></Field>
          <Field label="Friction point"><TextArea value={edit.friction} onChange={(e) => set('friction', e.target.value)} /></Field>
          <Field label="Missing functionality"><TextArea value={edit.missing} onChange={(e) => set('missing', e.target.value)} /></Field>
          <Field label="Suggested improvement"><TextArea value={edit.improvement} onChange={(e) => set('improvement', e.target.value)} /></Field>
          <Field label="Educational impact"><TextArea value={edit.educationalImpact} onChange={(e) => set('educationalImpact', e.target.value)} /></Field>
          <div className="grid grid-cols-3 gap-3">
            <Field label="Severity"><Select value={edit.severity} onChange={(e) => set('severity', e.target.value as ProductFeedback['severity'])}>{['low', 'medium', 'high', 'critical'].map((x) => <option key={x}>{x}</option>)}</Select></Field>
            <Field label="Priority"><Select value={edit.priority} onChange={(e) => set('priority', e.target.value as ProductFeedback['priority'])}>{['P1', 'P2', 'P3', 'P4'].map((x) => <option key={x}>{x}</option>)}</Select></Field>
            <Field label="Status"><Select value={edit.status} onChange={(e) => set('status', e.target.value as ProductFeedback['status'])}>{['open', 'investigating', 'planned', 'resolved', 'wont-fix'].map((x) => <option key={x}>{x}</option>)}</Select></Field>
          </div>
          <Field label="Evidence" hint="Screenshot names, recording references, steps to reproduce."><TextArea value={edit.evidence} onChange={(e) => set('evidence', e.target.value)} /></Field>
        </Card>
        <div className="flex gap-2">
          <Button disabled={!edit.observation.trim() && !edit.friction.trim()} onClick={async () => { await saveFeedback({ ...edit, updatedAt: new Date().toISOString() }); setEdit(null); }}>Save</Button>
          <Button variant="ghost" onClick={() => setEdit(null)}>Cancel</Button>
          {data.feedback.some((f) => f.id === edit.id) && <Button variant="ghost" className="ml-auto text-bad" onClick={async () => { if (confirm('Delete this feedback item?')) { await deleteFeedback(edit.id); setEdit(null); } }}>Delete</Button>}
        </div>
      </div>
    );
  }
  return (
    <div className="space-y-4">
      <PageHeader title="Journal" subtitle="VoiceNerd product feedback, kept separate from your learning journal." actions={<Button onClick={() => setEdit(EMPTY_FB(today))}><Icon name="plus" className="size-5" />New</Button>} />
      <JournalTabs />
      <Segmented ariaLabel="Filter" value={filter} onChange={setFilter} options={[{ value: 'all', label: 'All' }, { value: 'product', label: 'Product' }, { value: 'learning', label: 'Learning' }, { value: 'unsure', label: 'Unsure' }]} />
      {list.length === 0 ? <Empty title="No feedback yet">When VoiceNerd gets in the way (or helps), note it here with the context.</Empty> : (
        <ul className="space-y-2">
          {list.map((f) => (
            <li key={f.id}>
              <button type="button" onClick={() => setEdit(f)} className="block w-full rounded-2xl border border-line bg-surface p-3.5 text-left hover:border-accent">
                <div className="flex flex-wrap items-center gap-1.5 text-xs"><Badge tone={f.priority === 'P1' ? 'bad' : f.priority === 'P2' ? 'warn' : 'neutral'}>{f.priority}</Badge><Badge>{f.classification === 'product' ? 'Product' : f.classification === 'learning' ? 'Learning' : 'Unsure'}</Badge><Badge>{f.status}</Badge><span className="text-muted">{formatShort(f.date)} · {f.feature || 'General'}</span></div>
                <p className="mt-1 line-clamp-2 text-[15px]">{f.observation || f.friction}</p>
              </button>
            </li>
          ))}
        </ul>
      )}
      {data.feedback.length > 0 && <SectionTitle>Export</SectionTitle>}
      {data.feedback.length > 0 && <p className="text-sm text-muted">Export product feedback as CSV from <Link to="/settings#data" className="underline">Settings → Data</Link>.</p>}
    </div>
  );
}
