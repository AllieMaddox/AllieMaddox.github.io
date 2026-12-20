import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useStore } from '../state/store';
import { MODE_INFO, PRACTICE_MODES, type PracticeMode, type PracticeSession } from '../db/schema';
import { challengeDay, daysBetween, formatLong, addDays, weekdayShort } from '../lib/dates';
import { getSkill } from '../engine/curriculum';
import { weeklyHymn } from '../engine/lessonEngine';
import { WEEKLY_HYMNS } from '../exercises/gen-piano';
import { SaveProgress } from '../components/SaveProgress';
import { practicedDates, weekConsistency } from '../engine/stats';
import { Badge, Button, Card, cx, LinkButton, Notice, pct, Segmented, SectionTitle, TrackDot, Field, Input, TextArea } from '../components/ui';
import { Icon } from '../components/Icon';
import { randomId } from '../lib/rng';

const KIND_LABEL: Record<string, string> = { weekly: 'Weekly check-in', monthly: 'Monthly assessment', quarterly: 'Quarterly benchmark', final: 'Final assessment' };

export function TodayPage() {
  const { data, today, ensureLesson, lessonFor, updateSession, updateProfile, saveContent } = useStore();
  const nav = useNavigate();
  const lesson = lessonFor(today);
  useEffect(() => { void ensureLesson(today); }, [today, ensureLesson]);
  const sessionsToday = data.sessions.filter((s) => s.date === today);
  const active = sessionsToday.find((s) => s.status === 'in-progress');
  const [mode, setMode] = useState<PracticeMode>(() => active?.mode ?? (sessionStorage.getItem('mp-mode') as PracticeMode) ?? data.profile.practice.defaultMode);
  useEffect(() => { sessionStorage.setItem('mp-mode', mode); }, [mode]);
  const [finishing, setFinishing] = useState(false);
  const [reelSaved, setReelSaved] = useState(false);

  const day = challengeDay(today, data.profile.challengeStart);
  const { hymn, week: hymnWeek } = weeklyHymn(day);
  const ownHymn = data.settings.hymn.substitutes[String(hymnWeek)];
  const before = day === 0;
  const after = day === null;
  const practiced = useMemo(() => practicedDates(data.sessions, data.attempts), [data.sessions, data.attempts]);
  const lastPracticed = [...practiced].filter((d) => d < today).sort().pop();
  const gap = lastPracticed ? daysBetween(lastPracticed, today) : 0;
  const week = weekConsistency(today, practiced, data.sessions);

  const session = sessionsToday.filter((s) => s.mode === mode).sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))[0];
  const assignments = lesson.modes[mode];
  const doneIds = new Set(sessionsToday.flatMap((s) => s.completedAssignmentIds));
  const results = Object.assign({}, ...sessionsToday.map((s) => s.results ?? {})) as NonNullable<PracticeSession['results']>;
  const playgroundMode = assignments.some((a) => a.block === 'piano' && !a.exercise);
  const focus = playgroundMode ? 'Playground Sessions + hymn reading' : lesson.primary.objective;
  const doneCount = assignments.filter((a) => doneIds.has(a.id)).length;
  const totalMin = assignments.reduce((s, a) => s + a.minutes, 0);
  const assessmentDone = lesson.assessment && data.assessments.some((a) => a.kind === lesson.assessment && (a.scheduledDate === today || a.date === today) && a.status === 'complete');

  return (
    <div className="academy-dashboard">
      <section className="academy-hero">
        <div className="academy-hero-copy">
          <p className="academy-kicker">THE PIANO STUDIO · 2027</p>
          <p className="academy-date">{formatLong(today)}</p>
          <h1>{before ? `${daysBetween(today, data.profile.challengeStart)} days to go` : after ? 'Challenge complete' : `Day ${day} of 365`}</h1>
          <p className="academy-hero-sub">{before ? 'Your year of reading and playing music begins here.' : after ? 'Keep practising — your course continues to adapt.' : focus}</p>
          {data.profile.placementStatus === 'not-started' || data.profile.placementStatus === 'in-progress' ? (
            <Link className="academy-cta" to="/placement">{data.profile.placementStatus === 'in-progress' ? 'Continue placement' : 'Begin placement'} <span aria-hidden="true">→</span></Link>
          ) : assignments.find((a) => !doneIds.has(a.id)) ? (
            <Link className="academy-cta" to={`/practice/${today}/${mode}/${encodeURIComponent(assignments.find((a) => !doneIds.has(a.id))!.id)}`}>{doneCount ? 'Continue practice' : 'Begin practice'} <span aria-hidden="true">→</span></Link>
          ) : <p className="academy-hero-sub">All assignments complete for this mode.</p>}
        </div>
        <div className="academy-keys" aria-hidden="true">{Array.from({ length: 8 }, (_, i) => <span key={i} className={[0,1,3,4,5].includes(i) ? 'has-black' : ''} />)}</div>
      </section>
      <section className="academy-metrics" aria-label="Practice overview">
        <div><span>Today's plan</span><strong>{totalMin}<small> min</small></strong></div>
        <div><span>Completed</span><strong>{doneCount}<small> / {assignments.length}</small></strong></div>
        <div><span>Days practised</span><strong>{[...practiced].length}</strong></div>
      </section>
      <div className="academy-progress" role="progressbar" aria-label="Today's assignments" aria-valuemin={0} aria-valuemax={Math.max(1, assignments.length)} aria-valuenow={doneCount}><span style={{ width: `${assignments.length ? doneCount / assignments.length * 100 : 0}%` }} /></div>

      {data.profile.placementStatus === 'not-started' && (
        <Card className="border-accent/40">
          <SectionTitle>Start with placement</SectionTitle>
          <p className="text-[15px] text-muted">Find your starting level in 30–45 minutes. Skip skills you already know; pause and resume anytime.</p>
          <div className="mt-3 flex flex-wrap gap-2">
            <LinkButton to="/placement">Begin placement</LinkButton>
            <Button variant="ghost" onClick={() => updateProfile({ placementStatus: 'skipped' })}>Skip — start from the beginning</Button>
          </div>
        </Card>
      )}
      {data.profile.placementStatus === 'in-progress' && <Notice>Placement in progress. <Link className="underline" to="/placement">Continue placement</Link></Notice>}
      {!data.profile.vocalRangeSet && <Notice>Set your comfortable vocal range in <Link to="/settings" className="underline">Settings</Link> so sight-singing melodies fit your voice.</Notice>}

      {gap > 2 && !before && (
        <Notice>Welcome back. It has been {gap} days since your last practice. Nothing piles up: today's plan already folds in the reviews that matter most. Just start here.</Notice>
      )}

      {lesson.assessment && (
        <Card className={assessmentDone ? '' : 'border-warn/50'}>
          <div className="flex items-center justify-between gap-3">
            <div>
              <div className="text-xs font-medium uppercase tracking-wider text-muted">Assessment day</div>
              <div className="font-display text-lg">{KIND_LABEL[lesson.assessment]}</div>
              <p className="text-sm text-muted">{assessmentDone ? 'Completed.' : 'Fresh material; no feedback until the end. You can do it instead of, or after, today’s practice.'}</p>
            </div>
            {!assessmentDone && <LinkButton to={`/assessments/new/${lesson.assessment}?scheduled=${today}`}>Start</LinkButton>}
          </div>
        </Card>
      )}

      <section className="academy-mode">
        <Segmented ariaLabel="Practice mode" value={mode} onChange={setMode} options={PRACTICE_MODES.map((m) => ({ value: m, label: MODE_INFO[m].label }))} />
        <p className="mt-2 text-sm text-muted">{MODE_INFO[mode].blurb} About {totalMin} minutes.</p>
      </section>

      <Card className="space-y-2">
        <SectionTitle>Week {hymnWeek} · Hymn of the week</SectionTitle>
        <h3 className="text-lg">{ownHymn || hymn.text}</h3>
        {!ownHymn && <p className="text-sm text-muted">{hymn.tune} · {hymn.meter}</p>}
        {ownHymn ? <p className="text-sm text-muted">Use your selected score from your hymnal.</p> : hymn.scoreUrl && <a href={hymn.scoreUrl} target="_blank" rel="noopener noreferrer" className="inline-flex min-h-11 items-center rounded-xl bg-accent px-4 font-medium text-on-accent">Open hymn sheet music ↗</a>}
        <p className="text-xs text-muted">Choose a four-part setting. Keys and harmonizations may differ from your hymnal.</p>
        <details className="pt-2">
          <summary className="cursor-pointer text-sm font-medium text-accent">All 52 weekly hymns</summary>
          <ol className="mt-2 max-h-96 space-y-2 overflow-y-auto pr-1">
            {WEEKLY_HYMNS.map((h, index) => <li key={h.id} className="flex items-center justify-between gap-3 border-b border-line pb-2 text-sm">
              <span><span className="text-xs text-muted">Week {index + 1}</span><br />{data.settings.hymn.substitutes[String(index + 1)] || h.text} <span className="text-xs text-muted">· {h.tune}</span></span>
              {h.scoreUrl && !data.settings.hymn.substitutes[String(index + 1)] && <a href={h.scoreUrl} target="_blank" rel="noopener noreferrer" className="shrink-0 font-medium text-accent underline">Score ↗</a>}
            </li>)}
          </ol>
        </details>
      </Card>

      {playgroundMode ? <Card className="space-y-2">
        <SectionTitle>Today's focus</SectionTitle>
        <h2 className="text-xl">Playground Sessions + hymn reading</h2>
        <p className="text-sm text-muted">Continue your next lesson, then use what you learned in the weekly hymn. Keep the beat during your first reading, even when you miss a note.</p>
        <Link to="/learn/lab" className="text-sm font-medium text-accent">Optional skill drills and review ↗</Link>
      </Card> : <Card>
        <div className="flex items-start justify-between gap-2">
          <div>
            <div className="flex items-center gap-2 text-xs font-medium uppercase tracking-wider text-muted"><TrackDot track={getSkill(lesson.primary.skillId).track} />Today's focus</div>
            <h2 className="mt-1 text-xl">{lesson.primary.objective}</h2>
          </div>
          {lesson.primary.isNew && <Badge tone="accent">New</Badge>}
        </div>
        <details className="mt-2 group">
          <summary className="cursor-pointer text-sm font-medium text-accent">How it works</summary>
          <p className="mt-2 text-[15px] leading-relaxed">{lesson.primary.explanation}</p>
        </details>
        <div className="mt-3 text-sm">
          <div className="mb-1 font-medium">Success today</div>
          <ul className="list-disc space-y-0.5 pl-5 text-muted">{lesson.successCriteria.map((c) => <li key={c}>{c}</li>)}</ul>
        </div>
      </Card>}

      <section className="academy-assignments">
        <SectionTitle action={<span className="text-sm text-muted">{doneCount}/{assignments.length} done</span>}>Today's practice</SectionTitle>
        <ol className="space-y-2">
          {assignments.map((a) => {
            const done = doneIds.has(a.id);
            const res = results[a.id];
            const sk = a.skillId ? getSkill(a.skillId) : undefined;
            return (
              <li key={a.id}>
                <Link to={`/practice/${today}/${mode}/${encodeURIComponent(a.id)}`} className={cx('flex items-start gap-3 academy-assignment rounded-2xl border bg-surface p-3.5 transition hover:border-accent', done ? 'border-good/40' : 'border-line')}>
                  <span className={cx('mt-0.5 grid size-7 shrink-0 place-items-center rounded-full border', done ? 'border-good bg-good text-white' : 'border-line')}>
                    {done ? <Icon name="check" className="size-4" /> : <span className="text-xs text-muted">{a.minutes}′</span>}
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="flex items-center gap-2">{sk && <TrackDot track={sk.track} />}<span className="font-medium">{a.title}</span></span>
                    <span className="mt-0.5 block text-sm text-muted">{a.reason}</span>{res?.note && a.block === 'piano' && !a.exercise && <span className="mt-1 block text-xs text-muted">{res.note}</span>}
                    <span className="mt-1 flex flex-wrap gap-1.5">
                      <Badge>{a.minutes} min</Badge>
                      {a.companion && <Badge tone="accent">VoiceNerd</Badge>}
                      {a.online && <Badge tone="warn">Needs internet</Badge>}
                      {res?.accuracy !== undefined && <Badge tone={res.accuracy >= 0.85 ? 'good' : res.accuracy >= 0.6 ? 'warn' : 'bad'}>{pct(res.accuracy)}</Badge>}
                    </span>
                  </span>
                  <Icon name="next" className="mt-1 size-5 shrink-0 text-faint" />
                </Link>
              </li>
            );
          })}
        </ol>
        {session && !finishing && (
          <div className="mt-3 flex flex-wrap items-center gap-2">
            <span className="text-sm text-muted">{session.status === 'in-progress' ? `Session in progress · ${Math.round((session.activeSeconds ?? 0) / 60)} active min` : `Session ${session.status} · ${session.durationMinutes} min`}</span>
            <Button variant={doneCount === assignments.length ? 'primary' : 'secondary'} size="sm" className="ml-auto" onClick={() => setFinishing(true)}>{session.status === 'in-progress' ? 'Finish session' : 'Edit session'}</Button>
          </div>
        )}
        {finishing && session && (
          <FinishSession session={session} allDone={doneCount === assignments.length} onCancel={() => setFinishing(false)} onSave={async (s, journal) => {
            await updateSession(s);
            setFinishing(false);
            if (journal) nav(`/journal/new?session=${s.id}`);
          }} />
        )}
      </section>

      <Card>
        <SectionTitle>Document & share</SectionTitle>
        <div className="space-y-3 text-[15px]">
          <div><div className="text-xs font-medium uppercase tracking-wider text-muted">Documentation prompt</div><p className="mt-0.5">{lesson.docPrompt}</p></div>
          <div><div className="text-xs font-medium uppercase tracking-wider text-muted">Reel idea</div><p className="mt-0.5">{lesson.reelIdea}</p></div>
          <div className="flex flex-wrap gap-2">
            <LinkButton variant="secondary" to={`/journal/new?prompt=${encodeURIComponent(lesson.docPrompt)}`}>Write in journal</LinkButton>
            <Button variant="ghost" disabled={reelSaved} onClick={async () => {
              const now = new Date().toISOString();
              await saveContent({ id: randomId('ct-'), challengeDay: day, category: 'Daily practice', title: lesson.reelIdea.slice(0, 80), hook: '', talkingPoints: lesson.reelIdea, footage: '', script: '', caption: '', cta: '', assets: [], status: 'idea', createdAt: now, updatedAt: now });
              setReelSaved(true);
            }}>{reelSaved ? 'Saved to Content Studio' : 'Save reel idea'}</Button>
          </div>
        </div>
      </Card>

      <Card>
        <SectionTitle action={<Link to="/progress/calendar" className="text-sm text-accent">Calendar</Link>}>This week</SectionTitle>
        <div className="grid grid-cols-7 gap-1.5 text-center">
          {week.map((w) => (
            <div key={w.date} className="space-y-1">
              <div className="text-[11px] text-muted">{weekdayShort(w.date)}</div>
              <div className={cx('mx-auto grid size-9 place-items-center rounded-full text-xs', w.practiced ? 'bg-accent text-on-accent' : w.date === today ? 'border-2 border-accent' : w.date < today ? 'bg-surface-2 text-faint' : 'border border-line text-faint')}>
                {w.minutes ? w.minutes : Number(w.date.slice(8))}
              </div>
            </div>
          ))}
        </div>
        <p className="mt-2 text-xs text-muted">Filled circles show minutes practised. A missed day never resets your challenge day — it simply follows the calendar.</p>
      </Card>

      <SaveProgress />

      {!before && !after && day! < 365 && <p className="text-center text-xs text-faint">Tomorrow is day {day! + 1} · {formatLong(addDays(today, 1))}</p>}
    </div>
  );
}

function FinishSession({ session, allDone, onCancel, onSave }: { session: PracticeSession; allDone: boolean; onCancel: () => void; onSave: (s: PracticeSession, journal: boolean) => void }) {
  const [minutes, setMinutes] = useState(String(session.durationMinutes || Math.max(1, Math.round((session.activeSeconds ?? 0) / 60))));
  const [notes, setNotes] = useState(session.notes ?? '');
  const build = (): PracticeSession => ({ ...session, durationMinutes: Math.max(0, Math.round(Number(minutes) || 0)), notes, status: allDone ? 'completed' : 'partial', endedAt: new Date().toISOString() });
  return (
    <Card className="mt-3 space-y-3">
      <h3 className="text-base">{allDone ? 'Session complete' : 'Finish early (recorded as partial)'}</h3>
      <Field label="Minutes practised" hint={`Measured active time inside exercises: ${Math.round((session.activeSeconds ?? 0) / 60)} min. Adjust to include off-app work.`}>
        <Input type="number" inputMode="numeric" min={0} max={600} value={minutes} onChange={(e) => setMinutes(e.target.value)} />
      </Field>
      <Field label="Session notes (optional)"><TextArea value={notes} onChange={(e) => setNotes(e.target.value)} /></Field>
      <div className="flex flex-wrap gap-2">
        <Button onClick={() => onSave(build(), true)}>Save & write journal</Button>
        <Button variant="secondary" onClick={() => onSave(build(), false)}>Save</Button>
        <Button variant="ghost" onClick={onCancel}>Cancel</Button>
      </div>
    </Card>
  );
}
