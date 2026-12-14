import { useMemo, useState } from 'react';
import { Link, NavLink } from 'react-router-dom';
import { useStore } from '../state/store';
import { SKILLS, TRACKS, TRACK_IDS, getSkill } from '../engine/curriculum';
import { recentAccuracy } from '../engine/mastery';
import { buildCalendar, dailySeries, monthlyTrends, practicedDates, recentBreakthroughs, streaks, strengthsAndWeaknesses, totalMinutes, upcomingFromToday, type CalendarDay } from '../engine/stats';
import { benchmarkSeries, BENCHMARK } from '../engine/assessments';
import { addDays, challengeDay, formatLong, formatShort, monthName, weekday } from '../lib/dates';
import { Badge, Card, cx, Empty, PageHeader, pct, Segmented, SectionTitle, Stat, TrackDot, StageBadge } from '../components/ui';
import { AccuracyChart, DataTable, MinutesChart, SourceLegend } from '../components/charts';
import { ASSESSMENT_LABEL } from './Assessments';
import type { TrackId } from '../db/schema';

export function ProgressTabs() {
  const tabs = [['/progress', 'Overview'], ['/progress/calendar', 'Calendar'], ['/progress/analytics', 'Charts'], ['/progress/assessments', 'Assessments']];
  return (
    <nav className="mb-4 flex gap-1 overflow-x-auto rounded-xl bg-surface-2 p-1" aria-label="Progress sections">
      {tabs.map(([to, l]) => <NavLink key={to} to={to} end className={({ isActive }) => cx('min-h-9 flex-1 whitespace-nowrap rounded-lg px-2 py-2 text-center text-[13px] font-medium', isActive ? 'bg-surface text-ink shadow-sm' : 'text-muted')}>{l}</NavLink>)}
    </nav>
  );
}

const TRACK_COLOR: Record<TrackId, string> = { A: 'var(--track-a)', B: 'var(--track-b)', C: 'var(--track-c)', D: 'var(--track-d)', E: 'var(--track-e)', F: 'var(--track-f)' };

export function ProgressPage() {
  const { data, today, masteryMap } = useStore();
  const practiced = useMemo(() => practicedDates(data.sessions, data.attempts), [data.sessions, data.attempts]);
  const st = streaks(practiced, today, data.profile.challengeStart);
  const day = challengeDay(today, data.profile.challengeStart);
  const t = data.settings.thresholds;
  const sw = strengthsAndWeaknesses(data.mastery, t.window);
  const br = recentBreakthroughs(data.mastery, data.journal, today);
  const up = upcomingFromToday(today, data.profile.challengeStart, data.assessments, 3);
  return (
    <div className="space-y-5">
      <PageHeader title="Progress" subtitle="Each competency is tracked separately. There is no single overall score." />
      <ProgressTabs />
      <Card>
        <div className="grid grid-cols-2 gap-4 sm:grid-cols-4">
          <Stat label="Challenge day" value={day === 0 ? 'Prep' : day === null ? 'Done' : day} hint={day ? `of 365` : undefined} />
          <Stat label="Days practised" value={st.practiced} hint={`${st.missed} missed so far`} />
          <Stat label="Current streak" value={`${st.current} d`} hint={`Longest ${st.longest} d`} />
          <Stat label="Total time" value={`${Math.round(totalMinutes(data.sessions) / 60 * 10) / 10} h`} hint="Confirmed session minutes" />
        </div>
      </Card>
      <Card>
        <SectionTitle>Competencies</SectionTitle>
        <ul className="divide-y divide-line">
          {TRACK_IDS.map((tr) => {
            const skills = SKILLS.filter((s) => s.track === tr);
            const ms = skills.map((s) => masteryMap[s.id]);
            const accurate = ms.filter((m) => m && (m.stage >= 3 || m.placement?.category === 'skip')).length;
            const fluent = ms.filter((m) => m && m.stage >= 4).length;
            const active = ms.filter((m) => m && m.stage >= 1 && m.stage <= 2).length;
            const accs = ms.map((m) => (m ? recentAccuracy(m, t.window) : undefined)).filter((x): x is number => x !== undefined);
            return (
              <li key={tr} className="py-3">
                <div className="flex items-center gap-2"><TrackDot track={tr} /><span className="flex-1 font-medium">{TRACKS[tr].name}</span><span className="text-sm tabular-nums text-muted">{accurate}/{skills.length} accurate+</span></div>
                <div className="mt-2 flex h-2 gap-0.5 overflow-hidden rounded-full" aria-hidden>
                  <span style={{ flex: fluent }} className="bg-accent" />
                  <span style={{ flex: accurate - fluent }} className="bg-accent/50" />
                  <span style={{ flex: active }} className="bg-warn/60" />
                  <span style={{ flex: skills.length - accurate - active }} className="bg-surface-2" />
                </div>
                <div className="mt-1 text-xs text-muted">{fluent} fluent or beyond · {accurate - fluent} accurate · {active} in progress · recent accuracy across practised skills {accs.length ? pct(accs.reduce((a, b) => a + b, 0) / accs.length) : '—'}</div>
              </li>
            );
          })}
        </ul>
      </Card>
      <div className="grid gap-4 sm:grid-cols-2">
        <Card>
          <SectionTitle>Strengths</SectionTitle>
          {sw.strengths.length ? <ul className="space-y-1.5 text-sm">{sw.strengths.map((s) => <li key={s.id} className="flex items-center gap-2"><TrackDot track={getSkill(s.id).track} /><Link className="flex-1" to={`/learn/skill/${s.id}`}>{getSkill(s.id).name}</Link><StageBadge stage={s.stage} /></li>)}</ul> : <p className="text-sm text-muted">Appears after a few practice days.</p>}
        </Card>
        <Card>
          <SectionTitle>Needs attention</SectionTitle>
          {sw.weaknesses.length ? <ul className="space-y-1.5 text-sm">{sw.weaknesses.map((s) => <li key={s.id} className="flex items-center gap-2"><TrackDot track={getSkill(s.id).track} /><Link className="flex-1" to={`/learn/skill/${s.id}`}>{getSkill(s.id).name}</Link><span className="tabular-nums text-muted">{pct(s.acc)}</span></li>)}</ul> : <p className="text-sm text-muted">Nothing flagged.</p>}
        </Card>
      </div>
      <Card>
        <SectionTitle>Recent breakthroughs</SectionTitle>
        {br.length ? <ul className="space-y-1.5 text-sm">{br.map((b, i) => <li key={i} className="flex gap-2"><span className="w-16 shrink-0 text-muted">{formatShort(b.date)}</span><span className="flex-1">{b.text}</span><Badge tone={b.source === 'measured' ? 'accent' : 'neutral'}>{b.source === 'measured' ? 'measured' : 'journal'}</Badge></li>)}</ul> : <p className="text-sm text-muted">Stage and level changes from the last two weeks, plus breakthroughs you write in the journal, appear here.</p>}
      </Card>
      <Card>
        <SectionTitle action={<Link to="/progress/assessments" className="text-sm text-accent">All</Link>}>Upcoming assessments</SectionTitle>
        <ul className="space-y-1 text-sm">{up.map((u) => <li key={u.date} className="flex gap-2"><span className="w-24 text-muted">{formatShort(u.date)}</span><span className="flex-1">{ASSESSMENT_LABEL[u.kind]}</span>{u.done && <Badge tone="good">Done</Badge>}</li>)}</ul>
      </Card>
    </div>
  );
}

const STATUS_CLS: Record<string, string> = {
  completed: 'bg-accent text-on-accent',
  partial: 'bg-accent/40 text-ink',
  missed: 'bg-surface-2 text-faint',
  today: 'ring-2 ring-accent text-ink',
  upcoming: 'text-muted',
};
const STATUS_TEXT: Record<string, string> = { completed: 'Completed', partial: 'Partial', missed: 'Missed', today: 'Today', upcoming: 'Upcoming' };

export function CalendarPage() {
  const { data, today } = useStore();
  const cal = useMemo(() => buildCalendar(data.profile.challengeStart, today, data.sessions, data.attempts), [data.profile.challengeStart, today, data.sessions, data.attempts]);
  const [sel, setSel] = useState<CalendarDay | null>(() => cal.find((d) => d.date === today) ?? null);
  const months = Array.from({ length: 12 }, (_, i) => cal.filter((d) => Number(d.date.slice(5, 7)) === i + 1));
  return (
    <div className="space-y-5">
      <PageHeader title="Progress" subtitle="365 days, by calendar date. A missed day never moves the schedule." />
      <ProgressTabs />
      <div className="flex flex-wrap gap-3 text-xs text-muted">
        {Object.entries(STATUS_TEXT).map(([k, l]) => <span key={k} className="inline-flex items-center gap-1.5"><span className={cx('inline-block size-4 rounded', STATUS_CLS[k], k === 'upcoming' && 'border border-line')} />{l}</span>)}
        <span className="inline-flex items-center gap-1.5"><span className="inline-block size-1.5 rounded-full bg-warn" />Assessment day</span>
      </div>
      {sel && <DayDetail day={sel} />}
      <div className="grid gap-4 sm:grid-cols-2">
        {months.map((days, mi) => {
          if (!days.length) return null;
          const lead = (weekday(days[0].date) + 6) % 7;
          return (
            <Card key={mi} className="p-3">
              <div className="mb-2 font-display">{monthName(Number(days[0].date.slice(5, 7)) - 1)} {days[0].date.slice(0, 4)}</div>
              <div className="grid grid-cols-7 gap-1 text-center text-[10px] text-faint">{['M', 'T', 'W', 'T', 'F', 'S', 'S'].map((d, i) => <div key={i}>{d}</div>)}</div>
              <div className="mt-1 grid grid-cols-7 gap-1">
                {Array.from({ length: lead }, (_, i) => <div key={`x${i}`} />)}
                {days.map((d) => (
                  <button key={d.date} type="button" onClick={() => setSel(d)} aria-label={`${formatLong(d.date)}: day ${d.day}, ${STATUS_TEXT[d.status]}${d.assessment ? `, ${ASSESSMENT_LABEL[d.assessment]}` : ''}`}
                    className={cx('relative aspect-square rounded-md text-[11px] tabular-nums', STATUS_CLS[d.status], sel?.date === d.date && 'outline-2 outline-offset-1 outline-ink')}>
                    {Number(d.date.slice(8))}
                    {d.assessment && <span className="absolute right-0.5 top-0.5 size-1.5 rounded-full bg-warn" />}
                  </button>
                ))}
              </div>
            </Card>
          );
        })}
      </div>
    </div>
  );
}

function DayDetail({ day }: { day: CalendarDay }) {
  const { data, today } = useStore();
  const sessions = data.sessions.filter((s) => s.date === day.date);
  const attempts = data.attempts.filter((a) => a.date === day.date);
  const journal = data.journal.filter((j) => j.date === day.date);
  const lesson = data.lessons.find((l) => l.date === day.date);
  return (
    <Card>
      <div className="flex items-start justify-between gap-2">
        <div><div className="text-xs text-muted">Day {day.day}</div><div className="font-display text-lg">{formatLong(day.date)}</div></div>
        <Badge tone={day.status === 'completed' ? 'good' : day.status === 'partial' ? 'warn' : 'neutral'}>{STATUS_TEXT[day.status]}</Badge>
      </div>
      {day.assessment && <p className="mt-1 text-sm">{ASSESSMENT_LABEL[day.assessment]} scheduled.</p>}
      {lesson && <p className="mt-2 text-sm"><span className="text-muted">Focus: </span>{lesson.primary.objective}</p>}
      {sessions.map((s) => <p key={s.id} className="mt-1 text-sm">{s.mode[0].toUpperCase() + s.mode.slice(1)} session · {s.durationMinutes || Math.round((s.activeSeconds ?? 0) / 60)} min · {s.completedAssignmentIds.length} exercises · {s.status}</p>)}
      {attempts.length > 0 && (
        <ul className="mt-2 space-y-0.5 text-sm">{attempts.map((a) => <li key={a.id} className="flex gap-2"><span className="flex-1 truncate">{getSkill(a.skillIds[0])?.name ?? a.skillIds[0]}</span><span className="text-xs text-muted">{a.scoringSource === 'auto' ? 'measured' : a.scoringSource}</span><span className="w-10 text-right tabular-nums">{pct(a.accuracy)}</span></li>)}</ul>
      )}
      {journal.map((j) => <Link key={j.id} to={`/journal/${j.id}`} className="mt-2 block text-sm text-accent">Journal entry →</Link>)}
      {!sessions.length && !attempts.length && day.date < today && <p className="mt-2 text-sm text-muted">No practice recorded. That's fine — the plan carries on from today.</p>}
      {day.date === today && !sessions.length && <Link to="/" className="mt-2 inline-block text-sm text-accent">Go to today's practice →</Link>}
    </Card>
  );
}

export function AnalyticsPage() {
  const { data, today } = useStore();
  const [range, setRange] = useState<'30' | '90' | 'all'>('30');
  const from = range === 'all' ? (data.attempts.map((a) => a.date).sort()[0] ?? addDays(today, -30)) : addDays(today, -Number(range));
  const inRange = data.attempts.filter((a) => a.date >= from && a.date <= today && a.context !== 'placement');
  const practiced = practicedDates(data.sessions, data.attempts);
  const minutesDays = Array.from({ length: Math.min(90, Number(range) || 90) }, (_, i) => {
    const d = addDays(today, i - (Math.min(90, Number(range) || 90) - 1));
    return { date: d, minutes: data.sessions.filter((s) => s.date === d).reduce((a, s) => a + (s.durationMinutes || Math.round((s.activeSeconds ?? 0) / 60)), 0) };
  });
  const trends = monthlyTrends(data.attempts, data.sessions, practiced);
  const bench = benchmarkSeries(data.assessments);
  const selfCount = inRange.filter((a) => a.scoringSource !== 'auto').length;
  return (
    <div className="space-y-5">
      <PageHeader title="Progress" subtitle="Accuracy by track over time. Measured and self-reported results are drawn differently and never averaged together into the line." />
      <ProgressTabs />
      <Segmented ariaLabel="Time range" value={range} onChange={setRange} options={[{ value: '30', label: '30 days' }, { value: '90', label: '90 days' }, { value: 'all', label: 'All' }]} />
      {data.attempts.length === 0 ? <Empty title="No results yet">Charts appear after your first exercises.</Empty> : (
        <>
          <Card className="space-y-5">
            <SourceLegend />
            {TRACK_IDS.map((tr) => (
              <AccuracyChart key={tr} label={TRACKS[tr].name} color={TRACK_COLOR[tr]} from={from} to={today} target={data.settings.thresholds.accuracy}
                points={dailySeries(inRange, (a) => getSkillSafe(a.skillIds[0])?.track === tr)} />
            ))}
            <p className="text-xs text-muted">The line joins measured results only. {selfCount ? `${selfCount} self-assessed or external result${selfCount === 1 ? '' : 's'} in this period are shown as hollow markers.` : ''} Difficulty rises as you improve, so a flat line can still mean progress — check levels on each skill page.</p>
          </Card>
          <Card><MinutesChart label="Minutes per day" days={minutesDays} /></Card>
          <Card>
            <SectionTitle>Monthly trends (measured accuracy)</SectionTitle>
            <DataTable head={['Month', 'Days', 'Min', ...TRACK_IDS]} rows={trends.map((m) => [monthName(Number(m.month.slice(5, 7)) - 1).slice(0, 3) + ' ' + m.month.slice(2, 4), String(m.days), String(m.minutes), ...TRACK_IDS.map((t) => (m.accuracyByTrack[t] === undefined ? '—' : pct(m.accuracyByTrack[t])))])} />
          </Card>
          {Object.keys(bench).length > 0 && (
            <Card>
              <SectionTitle>Benchmark history</SectionTitle>
              <DataTable head={['Benchmark', ...Array.from(new Set(Object.values(bench).flat().map((p) => p.date))).sort().map(formatShort)]}
                rows={BENCHMARK.filter((b) => bench[b.id]).map((b) => {
                  const dates = Array.from(new Set(Object.values(bench).flat().map((p) => p.date))).sort();
                  return [b.label.replace('Benchmark: ', ''), ...dates.map((d) => { const p = bench[b.id].find((x) => x.date === d); return p ? pct(p.accuracy) : '—'; })];
                })} />
            </Card>
          )}
        </>
      )}
    </div>
  );
}

function getSkillSafe(id: string) { try { return getSkill(id); } catch { return undefined; } }
