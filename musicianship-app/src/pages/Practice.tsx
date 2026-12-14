import { useMemo, useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { useStore } from '../state/store';
import type { Assignment, PracticeMode, PracticeSession } from '../db/schema';
import { generateSet } from '../exercises/registry';
import { ExerciseRunner, type RunResult } from '../components/exercise/ExerciseRunner';
import { runToAttempt, withProfile } from '../state/practice';
import { getSkill } from '../engine/curriculum';
import { Button, Card, Field, Input, Notice, PageHeader, TextArea, LinkButton } from '../components/ui';
import vn from '../content/voicenerd.json';

export function PracticePage() {
  const { date = '', mode = 'studio', aid = '' } = useParams();
  const { data, lessonFor, startSession, updateSession, recordAttempt } = useStore();
  const nav = useNavigate();
  const lesson = lessonFor(date);
  const assignment = lesson.modes[mode as PracticeMode]?.find((a) => a.id === aid);
  const [useBuiltIn, setUseBuiltIn] = useState(false);
  const startedAt = useRef(Date.now());
  const prior = data.attempts.filter((a) => a.assignmentId === aid).length;
  const [runNo] = useState(prior);

  if (!assignment) {
    return (
      <div className="space-y-3">
        <PageHeader title="Exercise not found" subtitle="Today's plan may have been regenerated." />
        <LinkButton to="/">Back to Today</LinkButton>
      </div>
    );
  }

  const getSession = async (): Promise<PracticeSession> => {
    const fresh = data.sessions.find((s) => s.date === date && s.mode === mode && s.status === 'in-progress');
    return fresh ?? startSession(mode as PracticeMode, lesson);
  };

  const markDone = async (accuracy?: number, note?: string) => {
    const s = await getSession();
    const secs = Math.round((Date.now() - startedAt.current) / 1000);
    const ids = s.completedAssignmentIds.includes(assignment.id) ? s.completedAssignmentIds : [...s.completedAssignmentIds, assignment.id];
    const results = { ...(s.results ?? {}), [assignment.id]: { accuracy, note } };
    await updateSession({ ...s, completedAssignmentIds: ids, results, activeSeconds: (s.activeSeconds ?? 0) + Math.min(secs, 3600) });
    return s;
  };

  const back = () => nav('/');

  if (assignment.block === 'doc') {
    return (
      <div className="space-y-4">
        <PageHeader eyebrow="Documentation" title="Document today" subtitle={assignment.reason} />
        <Card><p className="text-[15px]">{lesson.docPrompt}</p></Card>
        <div className="flex flex-wrap gap-2">
          <Button onClick={async () => { const s = await markDone(); nav(`/journal/new?session=${s.id}&prompt=${encodeURIComponent(lesson.docPrompt)}`); }}>Write it in the journal</Button>
          <Button variant="secondary" onClick={async () => { await markDone(undefined, 'Documented outside the app'); back(); }}>I documented it elsewhere</Button>
        </div>
      </div>
    );
  }

  if (assignment.companion && !useBuiltIn) {
    return <CompanionTask assignment={assignment} onBuiltIn={() => setUseBuiltIn(true)} onSave={async (r) => {
      const s = await getSession();
      await recordAttempt({
        exerciseId: `${assignment.id}#vn${runNo}`, sessionId: s.id, assignmentId: assignment.id, skillIds: [assignment.skillId!], type: 'companion',
        accuracy: r.accuracy, correct: r.correct, total: r.total, difficulty: getSkill(assignment.skillId!).minLevel, attempts: 1, corrections: 0,
        scoringSource: 'external', context: 'practice', unfamiliar: true, assisted: false, applied: false, observations: r.notes || undefined,
        companion: { feature: assignment.companion!.feature, difficulty: r.difficulty || undefined, questions: r.total, minutes: r.minutes },
      });
      await markDone(r.accuracy, 'VoiceNerd (entered manually)');
      back();
    }} />;
  }

  return <ExercisePlay assignment={assignment} runNo={runNo} date={date} onRecorded={async (r, sessionId) => {
    void sessionId;
    await markDone(r.total ? r.accuracy : undefined);
  }} getSession={getSession} onExit={back} />;
}

function ExercisePlay({ assignment, runNo, date, onRecorded, getSession, onExit }: { assignment: Assignment; runNo: number; date: string; onRecorded: (r: RunResult, sessionId: string) => Promise<void>; getSession: () => Promise<PracticeSession>; onExit: () => void }) {
  const { data, recordAttempt } = useStore();
  const ex = assignment.exercise!;
  const items = useMemo(() => generateSet({ type: ex.type, level: ex.level, params: withProfile(ex.params, data.profile) }, ex.count, `${assignment.id}#${runNo}`),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [assignment.id, runNo]);
  return (
    <ExerciseRunner
      items={items}
      runKey={`${assignment.id}#${runNo}`}
      title={`${assignment.title} · level ${ex.level}`}
      onExit={onExit}
      onFinish={async (r) => {
        if (!r.total) { await onRecorded(r, ''); return ['Nothing was scored (all items skipped).']; }
        const s = await getSession();
        const out = await recordAttempt({ ...runToAttempt(r, { skillId: assignment.skillId!, type: ex.type, level: ex.level, context: 'practice', exerciseId: `${assignment.id}#${runNo}`, sessionId: s.id, assignmentId: assignment.id, firstAttempt: runNo === 0, date }) });
        await onRecorded(r, s.id);
        return out.messages;
      }}
      afterSummary={() => (
        <Card>
          <p className="text-sm text-muted">Why this was assigned: {assignment.reason}</p>
          <Link to={`/learn/skill/${assignment.skillId}`} className="mt-2 inline-block text-sm font-medium text-accent">See your progress on this skill</Link>
        </Card>
      )}
    />
  );
}

export interface CompanionResult { accuracy: number; correct: number; total: number; difficulty: string; minutes?: number; notes: string }

export function CompanionTask({ assignment, onSave, onBuiltIn }: { assignment: Assignment; onSave: (r: CompanionResult) => Promise<void>; onBuiltIn: () => void }) {
  const { data } = useStore();
  const comp = assignment.companion!;
  const feature = (vn.features as Record<string, { name: string; use: string; instructions: string }>)[comp.feature];
  const [questions, setQuestions] = useState('');
  const [correct, setCorrect] = useState('');
  const [percent, setPercent] = useState('');
  const [difficulty, setDifficulty] = useState(comp.settings);
  const [minutes, setMinutes] = useState(String(assignment.minutes));
  const [notes, setNotes] = useState('');
  const q = Number(questions), c = Number(correct), p = Number(percent);
  const acc = q > 0 && correct !== '' ? c / q : percent !== '' ? p / 100 : NaN;
  const valid = isFinite(acc) && acc >= 0 && acc <= 1;
  return (
    <div className="space-y-4">
      <PageHeader eyebrow="VoiceNerd companion" title={feature?.name ?? comp.feature} subtitle={assignment.reason} />
      <Card className="space-y-2 text-[15px]">
        <p>{comp.instructions}</p>
        <p className="text-sm"><span className="font-medium">Settings:</span> {comp.settings}</p>
        {data.settings.voiceNerdUrl
          ? <a href={data.settings.voiceNerdUrl} target="_blank" rel="noreferrer" className="inline-flex min-h-11 items-center rounded-xl bg-accent px-4 font-medium text-on-accent">Open VoiceNerd</a>
          : <p className="text-sm text-muted">Open VoiceNerd on your phone. (Add its web address in Settings to get a button here.)</p>}
      </Card>
      <Notice>Results are entered by you. VoiceNerd does not send results to this app — no connection or sync is assumed.</Notice>
      <Card className="space-y-3">
        <h3 className="text-base">Enter your VoiceNerd result</h3>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Questions"><Input type="number" inputMode="numeric" min={0} value={questions} onChange={(e) => setQuestions(e.target.value)} /></Field>
          <Field label="Correct"><Input type="number" inputMode="numeric" min={0} value={correct} onChange={(e) => setCorrect(e.target.value)} /></Field>
        </div>
        <Field label="…or accuracy %" hint="Use this if VoiceNerd shows a percentage only."><Input type="number" inputMode="decimal" min={0} max={100} value={percent} onChange={(e) => setPercent(e.target.value)} /></Field>
        <Field label="Difficulty / settings used"><Input value={difficulty} onChange={(e) => setDifficulty(e.target.value)} /></Field>
        <Field label="Minutes"><Input type="number" inputMode="numeric" value={minutes} onChange={(e) => setMinutes(e.target.value)} /></Field>
        <Field label="Notes (optional)"><TextArea value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="What was hard? Anything the app did that got in the way? (Product issues can also go in the feedback journal.)" /></Field>
        {!valid && (questions || correct || percent) && <p className="text-sm text-bad">Enter questions and correct answers (correct ≤ questions), or a percentage from 0 to 100.</p>}
        <Button className="w-full" disabled={!valid} onClick={() => onSave({ accuracy: acc, correct: q > 0 ? c : Math.round(acc * 10), total: q > 0 ? q : 10, difficulty, minutes: Number(minutes) || undefined, notes })}>Save result</Button>
      </Card>
      <Button variant="ghost" onClick={onBuiltIn}>VoiceNerd unavailable? Use the built-in exercise instead</Button>
    </div>
  );
}
