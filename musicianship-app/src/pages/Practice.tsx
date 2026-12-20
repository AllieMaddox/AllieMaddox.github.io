import { useMemo, useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { useStore } from '../state/store';
import type { Assignment, PracticeMode, PracticeSession } from '../db/schema';
import { generateSet } from '../exercises/registry';
import { ExerciseRunner, type RunResult } from '../components/exercise/ExerciseRunner';
import { runToAttempt, withProfile } from '../state/practice';
import { getSkill } from '../engine/curriculum';
import { weeklyHymn } from '../engine/lessonEngine';
import { HYMN_STEP_TITLES, UNFAMILIAR_STEPS } from '../exercises/gen-piano';
import { challengeDay } from '../lib/dates';
import { Button, Card, Field, Input, Notice, PageHeader, TextArea, LinkButton } from '../components/ui';
import { Notation } from '../components/notation/Notation';
import { AudioButton } from '../components/exercise/AudioButton';
import { pcName, accidentalSymbol } from '../lib/music/pitch';
import type { ExerciseItem } from '../exercises/types';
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

  const markDone = async (accuracy?: number, note?: string, manualMinutes?: number) => {
    const s = await getSession();
    const secs = manualMinutes === undefined ? Math.round((Date.now() - startedAt.current) / 1000) : Math.round(manualMinutes * 60);
    const ids = s.completedAssignmentIds.includes(assignment.id) ? s.completedAssignmentIds : [...s.completedAssignmentIds, assignment.id];
    const results = { ...(s.results ?? {}), [assignment.id]: { accuracy, note } };
    await updateSession({ ...s, completedAssignmentIds: ids, results, activeSeconds: (s.activeSeconds ?? 0) + Math.min(secs, 3600) });
    return s;
  };

  const back = () => nav('/');

  if (assignment.block === 'piano' && !assignment.exercise) {
    const previous = [...data.sessions].sort((a, b) => b.date.localeCompare(a.date)).flatMap((session) =>
      Object.entries(session.results ?? {}).filter(([id, result]) => id.endsWith('-studio-playground') && result.note).map(([, result]) => ({ date: session.date, note: result.note! })))[0];
    return <PlaygroundTask assignment={assignment} previous={previous} onSave={async (minutes, note) => {
      await markDone(undefined, note, minutes);
      back();
    }} />;
  }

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

  return <>{assignment.block === 'hymn' && <WeeklyScore date={date} assignment={assignment} />}<ExercisePlay assignment={assignment} runNo={runNo} date={date} onRecorded={async (r, sessionId) => {
    void sessionId;
    await markDone(r.total ? r.accuracy : undefined);
  }} getSession={getSession} onExit={back} /></>;
}

function PlaygroundTask({ assignment, previous, onSave }: { assignment: Assignment; previous?: { date: string; note: string }; onSave: (minutes: number, note: string) => Promise<void> }) {
  const [lesson, setLesson] = useState('');
  const [minutes, setMinutes] = useState(String(assignment.minutes));
  const [notes, setNotes] = useState('');
  const [saving, setSaving] = useState(false);
  const amount = Number(minutes);
  return <div className="space-y-4">
    <PageHeader eyebrow="Primary piano curriculum" title="Playground Sessions" subtitle="Continue the next lesson in your current level." />
    <Card className="space-y-3 text-[15px]">
      <p>Work through Bootcamp in sequence at your own level. Read the staff rather than relying on note labels, keep a steady beat, and repeat the difficult spots before moving on. Apply today's reading skill to your hymn afterward.</p>
      <a href="https://www.playgroundsessions.com/" target="_blank" rel="noopener noreferrer" className="inline-flex min-h-11 items-center rounded-xl bg-accent px-4 font-medium text-on-accent">Open Playground Sessions ↗</a>
      {previous && <p className="text-sm text-muted">Last logged ({previous.date}): {previous.note}</p>}
    </Card>
    <Card className="space-y-3">
      <Field label="Level / lesson completed"><Input value={lesson} onChange={(e) => setLesson(e.target.value)} placeholder="e.g. Rookie Bootcamp, lesson 12" /></Field>
      <Field label="Minutes practised"><Input type="number" inputMode="numeric" min={1} max={60} value={minutes} onChange={(e) => setMinutes(e.target.value)} /></Field>
      <Field label="What was difficult? (optional)"><TextArea value={notes} onChange={(e) => setNotes(e.target.value)} /></Field>
      <Notice>Progress is logged manually. Playground Sessions does not send scores to this app.</Notice>
      <Button className="w-full" disabled={saving || !lesson.trim() || !Number.isFinite(amount) || amount < 1 || amount > 60} onClick={async () => { setSaving(true); try { await onSave(amount, [lesson.trim(), `${amount} min`, notes.trim()].filter(Boolean).join(' · ')); } finally { setSaving(false); } }}>Save practice</Button>
    </Card>
  </div>;
}

function WeeklyScore({ date, assignment }: { date: string; assignment: Assignment }) {
  const { data } = useStore();
  const { hymn, week } = weeklyHymn(challengeDay(date, data.profile.challengeStart));
  const own = data.settings.hymn.substitutes[String(week)];
  const step = assignment.exercise?.params?.step ?? 0;
  if (assignment.exercise?.params?.variant !== 'away' && UNFAMILIAR_STEPS.includes(step)) return null;
  return <Card className="mb-4 space-y-2">
    <p className="font-medium">Week {week} · {own || hymn.text}</p>
    <p className="text-sm text-muted">{own ? 'Use the score from your own hymnal.' : `Tune: ${hymn.tune}. Choose a four-part score; keys and arrangements can vary.`}</p>
    {!own && hymn.scoreUrl && <a className="inline-flex min-h-11 items-center rounded-xl bg-accent px-4 font-medium text-on-accent" href={hymn.scoreUrl} target="_blank" rel="noopener noreferrer">Open hymn sheet music ↗</a>}
  </Card>;
}

/** The correct answer of a worked example, in words, where the input has one. */
function exampleAnswer(item: ExerciseItem): string | null {
  const inp = item.input;
  switch (inp.kind) {
    case 'choice': return inp.choices.find((c) => c.id === inp.answer)?.label ?? null;
    case 'note-name': return pcName(inp.answer);
    case 'accidentals': return inp.letters.map((l, i) => l + accidentalSymbol(inp.answer[i])).join(' ');
    case 'sequence': return inp.answer.map((id) => inp.options.find((o) => o.id === id)?.label ?? id).join(' – ');
    default: return null;
  }
}

/**
 * Teach before testing: for a skill that is new or still developing, show the concept and one
 * fully worked example (with its answer and reasoning) before the scored set begins.
 */
function LearnFirst({ assignment, onStart }: { assignment: Assignment; onStart: () => void }) {
  const { data } = useStore();
  const skill = getSkill(assignment.skillId!);
  const ex = assignment.exercise!;
  const example = useMemo(() => generateSet({ type: ex.type, level: ex.level, params: withProfile(ex.params, data.profile) }, 1, `${assignment.id}#example`)[0],
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [assignment.id]);
  const answer = example ? exampleAnswer(example) : null;
  // Performances and self-rated piano work have no answer key: show how to approach them instead.
  const performance = example?.input.kind === 'performance' || example?.input.kind === 'self';
  return (
    <div className="space-y-4">
      <PageHeader eyebrow="Learn first" title={skill.name} subtitle={skill.description} />
      <Card className="space-y-2 text-[15px]">
        <h3 className="text-base">The concept</h3>
        <p>{skill.explanation}</p>
      </Card>
      {example && !performance && (
        <Card className="space-y-3">
          <h3 className="text-base">Worked example</h3>
          <p className="text-[15px]">{example.prompt}</p>
          {example.notation && <Notation spec={example.notation} />}
          {example.audio && example.audio.length > 0 && (
            <div className="flex flex-wrap gap-2">{example.audio.map((c, k) => <AudioButton key={k} clip={c} size="md" />)}</div>
          )}
          {answer && <p className="text-[15px]"><span className="font-medium">Answer:</span> {answer}</p>}
          {example.reveal && <Notation spec={example.reveal} />}
          <p className="text-sm text-muted">{example.explanation}</p>
        </Card>
      )}
      {performance && example?.explanation && <Card><h3 className="text-base">How to approach it</h3><p className="mt-1 text-[15px]">{example.explanation}</p></Card>}
      <Button size="lg" className="w-full" onClick={onStart}>Start practice ({ex.count} items)</Button>
    </div>
  );
}

function ExercisePlay({ assignment, runNo, date, onRecorded, getSession, onExit }: { assignment: Assignment; runNo: number; date: string; onRecorded: (r: RunResult, sessionId: string) => Promise<void>; getSession: () => Promise<PracticeSession>; onExit: () => void }) {
  const { data, recordAttempt } = useStore();
  const ex = assignment.exercise!;
  const stage = data.mastery.find((m) => m.skillId === assignment.skillId)?.stage ?? 0;
  const inProgress = typeof localStorage !== 'undefined' && !!localStorage.getItem(`mp-run:${assignment.id}#${runNo}`);
  // The weekly hymn block repeats daily, so its introduction is shown only the first time.
  const [learning, setLearning] = useState(ex.type !== 'hymn-reading' && (assignment.block === 'hymn' ? stage === 0 : stage <= 2) && !!assignment.skillId && !inProgress);
  const paramKey = JSON.stringify(ex.params ?? {});
  const items = useMemo(() => generateSet({ type: ex.type, level: ex.level, params: withProfile(ex.params, data.profile) }, ex.count, `${assignment.id}#${runNo}`),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [assignment.id, runNo, paramKey]);
  // Only the weekly challenge and the replacement for a mastered step are music you have not practised.
  const hymnUnfamiliar = ex.type !== 'hymn-practice' || (ex.params?.variant !== 'away' && UNFAMILIAR_STEPS.includes(ex.params?.step ?? -1));
  if (learning) return <LearnFirst assignment={assignment} onStart={() => { setLearning(false); window.scrollTo(0, 0); }} />;
  return (
    <div className="space-y-4">
    {assignment.block === 'hymn' && <HymnOptions date={date} assignment={assignment} />}
    <ExerciseRunner
      key={paramKey}
      items={items}
      runKey={`${assignment.id}#${runNo}`}
      title={`${assignment.title} · level ${ex.level}`}
      onExit={onExit}
      onFinish={async (r) => {
        if (!r.total) { await onRecorded(r, ''); return ['Nothing was scored (all items skipped).']; }
        const s = await getSession();
        const out = await recordAttempt({ ...runToAttempt(r, { skillId: assignment.skillId!, type: ex.type, level: ex.level, context: 'practice', exerciseId: `${assignment.id}#${runNo}`, sessionId: s.id, assignmentId: assignment.id, firstAttempt: runNo === 0, date }), unfamiliar: hymnUnfamiliar });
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
    </div>
  );
}

/** Use a hymn from your own hymnal this week, or retire a practice step you have already mastered. */
function HymnOptions({ date, assignment }: { date: string; assignment: Assignment }) {
  const { data, setHymnPrefs } = useStore();
  const prefs = data.settings.hymn;
  const { week, step } = weeklyHymn(challengeDay(date, data.profile.challengeStart));
  const current = prefs.substitutes[String(week)] ?? '';
  const away = assignment.exercise?.params?.variant === 'away';
  const shownStep = assignment.exercise?.params?.step ?? step;
  const [open, setOpen] = useState(false);
  const [text, setText] = useState(current);
  const canSkip = !away && step < 6 && !prefs.skipSteps.includes(step);
  if (!away && UNFAMILIAR_STEPS.includes(shownStep)) {
    return prefs.skipSteps.length ? <p className="text-sm text-muted">Mastered steps you skip are listed in <Link to="/settings#hymn" className="underline">Settings</Link>, where you can bring them back.</p> : null;
  }
  return (
    <Card className="space-y-3">
      <div className="flex flex-wrap gap-2">
        <Button size="sm" variant="secondary" onClick={() => setOpen((x) => !x)}>{current ? 'Change the hymn from my hymnal' : 'Use a hymn from my hymnal'}</Button>
        {canSkip && <Button size="sm" variant="ghost" onClick={() => setHymnPrefs({ ...prefs, skipSteps: [...prefs.skipSteps, step].sort((a, b) => a - b) })}>I can already do “{HYMN_STEP_TITLES[step]}” — skip it</Button>}
      </div>
      {open && (
        <div className="space-y-2">
          <Field label={`Hymn for week ${week}`} hint="Number and title from your own hymnal. It replaces the suggested hymn for the rest of this week."><Input value={text} onChange={(e) => setText(e.target.value)} placeholder="e.g. No. 245, Holy, Holy, Holy" /></Field>
          <div className="flex flex-wrap gap-2">
            <Button size="sm" disabled={!text.trim()} onClick={async () => { await setHymnPrefs({ ...prefs, substitutes: { ...prefs.substitutes, [String(week)]: text.trim() } }); setOpen(false); }}>Use this hymn</Button>
            {current && <Button size="sm" variant="ghost" onClick={async () => { const rest = { ...prefs.substitutes }; delete rest[String(week)]; await setHymnPrefs({ ...prefs, substitutes: rest }); setText(''); setOpen(false); }}>Back to the suggested hymn</Button>}
          </div>
        </div>
      )}
    </Card>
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
