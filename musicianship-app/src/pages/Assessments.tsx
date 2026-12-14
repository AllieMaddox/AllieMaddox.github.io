import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, Navigate, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { useStore } from '../state/store';
import type { Assessment, AssessmentSection } from '../db/schema';
import { buildAssessment, compareWithBaseline, sectionParams } from '../engine/assessments';
import { upcomingFromToday } from '../engine/stats';
import { getSkill, SKILLS } from '../engine/curriculum';
import { generateSet } from '../exercises/registry';
import { ExerciseRunner } from '../components/exercise/ExerciseRunner';
import { runToAttempt, withProfile } from '../state/practice';
import { formatLong, formatShort } from '../lib/dates';
import { randomId } from '../lib/rng';
import { Badge, Button, Card, Empty, Field, Input, LinkButton, Notice, PageHeader, pct, Rating, SectionTitle, Select, TextArea, TrackDot } from '../components/ui';
import type { ExerciseType } from '../exercises/types';
import { ProgressTabs } from './Progress';

export const ASSESSMENT_LABEL: Record<string, string> = { weekly: 'Weekly check-in', monthly: 'Monthly assessment', quarterly: 'Quarterly benchmark', final: 'Final assessment', baseline: 'Baseline benchmark', placement: 'Placement', external: 'External assessment' };

export function AssessmentsPage() {
  const { data, today } = useStore();
  const upcoming = upcomingFromToday(today, data.profile.challengeStart, data.assessments, 4);
  const list = [...data.assessments].filter((a) => a.kind !== 'placement').sort((a, b) => b.date.localeCompare(a.date));
  const cmp = compareWithBaseline(data.assessments);
  const [external, setExternal] = useState(false);
  return (
    <div className="space-y-5">
      <PageHeader title="Progress" subtitle="Standardised benchmarks repeat all year so results are comparable; current-level sections use fresh material." />
      <ProgressTabs />
      <Card>
        <SectionTitle>Upcoming</SectionTitle>
        <ul className="divide-y divide-line">
          {upcoming.map((u) => (
            <li key={u.date} className="flex items-center gap-2 py-2 text-sm">
              <span className="w-24 shrink-0 text-muted">{formatShort(u.date)}</span>
              <span className="flex-1">{ASSESSMENT_LABEL[u.kind]}</span>
              {u.done ? <Badge tone="good">Done</Badge> : u.date <= today ? <LinkButton to={`/assessments/new/${u.kind}?scheduled=${u.date}`} className="min-h-9 px-3 text-sm">Start</LinkButton> : null}
            </li>
          ))}
        </ul>
        <div className="mt-3 flex flex-wrap gap-2">
          {!data.assessments.some((a) => a.kind === 'baseline' && a.status === 'complete') && <LinkButton to="/assessments/new/baseline">Take baseline benchmark</LinkButton>}
          <LinkButton variant="secondary" to="/assessments/new/weekly">Run a check-in now</LinkButton>
          <Button variant="ghost" onClick={() => setExternal((x) => !x)}>Record an outside assessment</Button>
        </div>
      </Card>
      {external && <ExternalAssessment onDone={() => setExternal(false)} />}
      {cmp.length > 0 && (
        <Card>
          <SectionTitle>Benchmarks: first vs latest</SectionTitle>
          <ul className="space-y-1.5 text-sm">
            {cmp.map((c) => (
              <li key={c.id} className="flex items-center gap-2">
                <span className="flex-1">{c.label}</span>
                <span className="w-12 text-right tabular-nums text-muted">{pct(c.baseline)}</span>
                <span className="text-faint">→</span>
                <span className="w-12 text-right font-medium tabular-nums">{pct(c.latest)}</span>
                <span className={`w-14 text-right tabular-nums ${c.delta > 0.02 ? 'text-good' : c.delta < -0.02 ? 'text-bad' : 'text-muted'}`}>{c.delta > 0 ? '+' : ''}{Math.round(c.delta * 100)}</span>
              </li>
            ))}
          </ul>
        </Card>
      )}
      <section>
        <SectionTitle>History</SectionTitle>
        {list.length === 0 ? <Empty title="No assessments yet">Your first scheduled check-in is on the first Sunday after day 7.</Empty> : (
          <ul className="space-y-1.5">
            {list.map((a) => (
              <li key={a.id}>
                <Link to={`/assessments/${a.id}`} className="flex items-center gap-2 rounded-xl border border-line bg-surface px-3 py-2.5 text-sm hover:border-accent">
                  <span className="w-24 shrink-0 text-muted">{formatShort(a.date)}</span>
                  <span className="flex-1 font-medium">{ASSESSMENT_LABEL[a.kind]}</span>
                  <Badge tone={a.status === 'complete' ? 'good' : 'warn'}>{a.status === 'complete' ? 'Complete' : 'In progress'}</Badge>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}

export function NewAssessmentPage() {
  const { kind = 'weekly' } = useParams();
  const [q] = useSearchParams();
  const { data, today, masteryMap, saveAssessment } = useStore();
  const nav = useNavigate();
  const started = useRef(false);
  useEffect(() => {
    if (started.current) return;
    started.current = true;
    const scheduled = q.get('scheduled') ?? undefined;
    const existing = data.assessments.find((a) => a.kind === kind && a.status === 'in-progress' && (scheduled ? a.scheduledDate === scheduled : a.date === today));
    if (existing) { nav(`/assessments/${existing.id}`, { replace: true }); return; }
    const a = buildAssessment(kind as 'weekly', today, masteryMap, data.attempts, scheduled);
    void saveAssessment(a).then(() => nav(`/assessments/${a.id}`, { replace: true }));
  });
  return <p className="text-muted">Preparing assessment…</p>;
}

export function AssessmentPage() {
  const { id = '' } = useParams();
  const { data, saveAssessment, deleteAssessment, recordAttempt } = useStore();
  const nav = useNavigate();
  const a = data.assessments.find((x) => x.id === id);
  const [running, setRunning] = useState<string | null>(null);
  const [confidence, setConfidence] = useState<number | undefined>(a?.confidence);
  const [independence, setIndependence] = useState<number | undefined>(a?.independence);
  const [obs, setObs] = useState(a?.observations ?? '');
  if (!a) return <Empty title="Assessment not found" />;
  if (a.kind === 'placement') return <Navigate to="/placement" replace />;

  if (running) {
    const sec = a.sections.find((s) => s.id === running)!;
    return <SectionRunner a={a} sec={sec} onExit={() => setRunning(null)} onDone={async (secResult) => {
      await saveAssessment({ ...a, sections: a.sections.map((s) => (s.id === sec.id ? { ...s, result: secResult } : s)) });
    }} recordAttempt={recordAttempt} />;
  }

  const done = a.sections.filter((s) => s.result || s.skipped).length;
  const allDone = done === a.sections.length;
  const baseline = a.kind !== 'baseline' ? data.assessments.filter((x) => x.kind === 'baseline' || x.kind === 'quarterly' || x.kind === 'monthly' || x.kind === 'final').filter((x) => x.id !== a.id && x.date <= a.date).sort((x, y) => x.date.localeCompare(y.date))[0] : undefined;

  return (
    <div className="space-y-5">
      <PageHeader eyebrow={formatLong(a.date)} title={ASSESSMENT_LABEL[a.kind]} subtitle={a.status === 'complete' ? 'Complete' : `${done} of ${a.sections.length} sections done · no feedback until the end`} />
      {a.kind === 'external' && <Notice>Recorded from outside the app ({a.source}). Shown separately from app-measured results.</Notice>}
      <ul className="space-y-1.5">
        {a.sections.map((s) => {
          const base = baseline?.sections.find((b) => b.id === s.id && b.result);
          return (
            <li key={s.id} className="rounded-xl border border-line bg-surface p-3">
              <div className="flex items-center gap-2">
                {s.type !== 'manual' && <TrackDot track={getSkill(s.skillId).track} />}
                <span className="flex-1 font-medium">{s.label}</span>
                {s.benchmark && <Badge>Benchmark</Badge>}
                {s.result ? <span className="font-medium tabular-nums">{pct(s.result.accuracy)}</span> : s.skipped ? <Badge>Skipped</Badge> : a.status !== 'complete' && a.kind !== 'external' ? <Button size="sm" onClick={() => setRunning(s.id)}>Start</Button> : null}
              </div>
              {s.result && <div className="mt-1 text-xs text-muted">{s.result.correct}/{s.result.total} fully correct{s.result.medianMs ? ` · median ${(s.result.medianMs / 1000).toFixed(1)} s` : ''}{s.result.selfReported ? ' · self-assessed' : ' · measured'}{base?.result ? ` · ${baseline!.kind === 'baseline' ? 'baseline' : formatShort(baseline!.date)}: ${pct(base.result.accuracy)}` : ''}</div>}
              {!s.result && !s.skipped && a.status !== 'complete' && <button type="button" className="mt-1 text-xs text-muted underline" onClick={() => saveAssessment({ ...a, sections: a.sections.map((x) => (x.id === s.id ? { ...x, skipped: true } : x)) })}>Skip this section</button>}
            </li>
          );
        })}
      </ul>
      {a.status !== 'complete' && done > 0 && (
        <Card className="space-y-3">
          <h3 className="text-base">{allDone ? 'Finish' : 'Finish early'}</h3>
          <Field label="Confidence (self-reported)"><Rating ariaLabel="Confidence" value={confidence} onChange={setConfidence} labels={['Shaky', 'Secure']} /></Field>
          <Field label="Independence (self-reported)" hint="How much could you do without references, labels or replays?"><Rating ariaLabel="Independence" value={independence} onChange={setIndependence} labels={['Needed help', 'Fully independent']} /></Field>
          <Field label="Observations"><TextArea value={obs} onChange={(e) => setObs(e.target.value)} /></Field>
          <Button onClick={() => saveAssessment({ ...a, status: 'complete', completedAt: new Date().toISOString(), confidence, independence, observations: obs })}>Complete assessment</Button>
        </Card>
      )}
      {a.status === 'complete' && (a.confidence || a.independence || a.observations) && (
        <Card className="text-sm">
          {a.confidence && <div>Confidence: {a.confidence}/5 <span className="text-muted">(self-reported)</span></div>}
          {a.independence && <div>Independence: {a.independence}/5 <span className="text-muted">(self-reported)</span></div>}
          {a.observations && <p className="mt-2 whitespace-pre-wrap">{a.observations}</p>}
        </Card>
      )}
      <div className="flex gap-2">
        <LinkButton variant="secondary" to="/progress/assessments">All assessments</LinkButton>
        <Button variant="ghost" onClick={async () => { if (confirm('Delete this assessment record? Results already counted toward skills stay in your history.')) { await deleteAssessment(a.id); nav('/progress/assessments'); } }}>Delete</Button>
      </div>
    </div>
  );
}

function SectionRunner({ a, sec, onExit, onDone, recordAttempt }: { a: Assessment; sec: AssessmentSection; onExit: () => void; onDone: (r: NonNullable<AssessmentSection['result']>) => Promise<void>; recordAttempt: ReturnType<typeof useStore>['recordAttempt'] }) {
  const { data } = useStore();
  const seed = `${a.id}:${sec.id}`;
  const items = useMemo(() => generateSet({ type: sec.type as ExerciseType, level: sec.level, params: withProfile(sectionParams(sec), data.profile) }, sec.count, seed),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [seed]);
  return (
    <ExerciseRunner items={items} runKey={seed} assessment canSkipAll title={`${sec.label} · level ${sec.level}`} onExit={onExit}
      onFinish={async (r) => {
        if (!r.total) return ['Nothing scored.'];
        const out = await recordAttempt(runToAttempt(r, { skillId: sec.skillId, type: sec.type as ExerciseType, level: sec.level, context: 'assessment', exerciseId: seed, assessmentId: a.id, firstAttempt: true }));
        await onDone({ accuracy: r.accuracy, correct: r.correct, total: r.total, medianMs: r.medianMs, attemptId: out.after.history.at(-1)?.attemptId ?? '', selfReported: r.scoringSource !== 'auto' });
        return out.messages;
      }} />
  );
}

function ExternalAssessment({ onDone }: { onDone: () => void }) {
  const { today, saveAssessment, recordAttempt } = useStore();
  const [source, setSource] = useState('');
  const [date, setDate] = useState(today);
  const [skillId, setSkillId] = useState(SKILLS[0].id);
  const [label, setLabel] = useState('');
  const [correct, setCorrect] = useState('');
  const [total, setTotal] = useState('');
  const [notes, setNotes] = useState('');
  const c = Number(correct), t = Number(total);
  const valid = source.trim() && t > 0 && correct !== '' && c >= 0 && c <= t && date <= today;
  return (
    <Card className="space-y-3">
      <h3 className="text-base">Outside assessment</h3>
      <p className="text-sm text-muted">For a real result from a teacher, exam, audition or another app. Enter exactly what you received.</p>
      <div className="grid grid-cols-2 gap-3">
        <Field label="Source"><Input value={source} onChange={(e) => setSource(e.target.value)} placeholder="e.g. VoiceNerd, choir audition" /></Field>
        <Field label="Date"><Input type="date" max={today} value={date} onChange={(e) => setDate(e.target.value)} /></Field>
      </div>
      <Field label="Closest skill"><Select value={skillId} onChange={(e) => setSkillId(e.target.value)}>{SKILLS.map((s) => <option key={s.id} value={s.id}>{s.track} · {s.name}</option>)}</Select></Field>
      <Field label="What was assessed"><Input value={label} onChange={(e) => setLabel(e.target.value)} /></Field>
      <div className="grid grid-cols-2 gap-3">
        <Field label="Score"><Input type="number" inputMode="decimal" value={correct} onChange={(e) => setCorrect(e.target.value)} /></Field>
        <Field label="Out of"><Input type="number" inputMode="decimal" value={total} onChange={(e) => setTotal(e.target.value)} /></Field>
      </div>
      <Field label="Notes"><TextArea value={notes} onChange={(e) => setNotes(e.target.value)} /></Field>
      <div className="flex gap-2">
        <Button disabled={!valid} onClick={async () => {
          const id = randomId('as-');
          const out = await recordAttempt({ exerciseId: `${id}:ext`, assessmentId: id, skillIds: [skillId], type: 'manual', date, accuracy: c / t, correct: Math.round(c), total: Math.round(t), difficulty: getSkill(skillId).masteryLevel, attempts: 1, corrections: 0, scoringSource: 'external', context: 'assessment', unfamiliar: true, assisted: false, applied: false, observations: `${source}${notes ? ': ' + notes : ''}` });
          await saveAssessment({ id, kind: 'external', date, startedAt: new Date().toISOString(), completedAt: new Date().toISOString(), status: 'complete', source, observations: notes, sections: [{ id: 'ext', skillId, label: label || getSkill(skillId).name, type: 'manual', level: getSkill(skillId).masteryLevel, count: Math.round(t), benchmark: false, result: { accuracy: c / t, correct: Math.round(c), total: Math.round(t), attemptId: out.after.history.at(-1)?.attemptId ?? '', selfReported: true } }] });
          onDone();
        }}>Save</Button>
        <Button variant="ghost" onClick={onDone}>Cancel</Button>
      </div>
    </Card>
  );
}
