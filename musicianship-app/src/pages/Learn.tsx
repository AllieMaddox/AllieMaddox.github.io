import { useMemo, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { useStore } from '../state/store';
import { SKILLS, TRACKS, TRACK_IDS, UNITS, getSkill, SKILL_BY_ID } from '../engine/curriculum';
import { analyseStage, emptyMastery, prerequisiteSatisfied, recentAccuracy } from '../engine/mastery';
import { CATEGORY_LABEL } from '../engine/placement';
import { ManualPlacement } from './Placement';
import { STAGES, type TrackId } from '../db/schema';
import { Badge, Button, Card, cx, LinkButton, PageHeader, pct, SectionTitle, StageBadge, StageMeter, TrackDot, Field, Input, TextArea, Select, Notice } from '../components/ui';
import { formatShort } from '../lib/dates';
import { generateSet, TYPE_INFO } from '../exercises/registry';
import { ExerciseRunner } from '../components/exercise/ExerciseRunner';
import { runToAttempt, withProfile } from '../state/practice';
import { Icon } from '../components/Icon';

export function LearnPage() {
  const { masteryMap } = useStore();
  const [track, setTrack] = useState<TrackId>(() => (sessionStorage.getItem('mp-learn-track') as TrackId) ?? 'A');
  const pick = (t: TrackId) => { setTrack(t); sessionStorage.setItem('mp-learn-track', t); };
  const skills = SKILLS.filter((s) => s.track === track);
  const counts = TRACK_IDS.map((t) => {
    const ss = SKILLS.filter((s) => s.track === t);
    return { t, total: ss.length, accurate: ss.filter((s) => (masteryMap[s.id]?.stage ?? 0) >= 3 || masteryMap[s.id]?.placement?.category === 'skip').length };
  });
  return (
    <div className="space-y-5">
      <PageHeader title="Learn" subtitle="The curriculum, your stage in every skill, and the Practice Lab." actions={<LinkButton to="/learn/lab" variant="secondary">Practice Lab</LinkButton>} />
      <div className="grid grid-cols-5 gap-1.5">
        {counts.map((c) => (
          <button key={c.t} type="button" onClick={() => pick(c.t)} aria-pressed={track === c.t}
            className={cx('rounded-xl border p-2 text-left', track === c.t ? 'border-accent bg-accent-soft' : 'border-line bg-surface')}>
            <div className="flex items-center gap-1.5"><TrackDot track={c.t} /><span className="text-xs font-semibold">{c.t}</span></div>
            <div className="mt-1 text-[11px] leading-tight text-muted">{TRACKS[c.t].short}</div>
            <div className="mt-1 text-xs tabular-nums">{c.accurate}/{c.total}</div>
          </button>
        ))}
      </div>
      <h2 className="text-xl">{TRACKS[track].name}</h2>
      {UNITS.map((u) => {
        const us = skills.filter((s) => s.unit === u.id).sort((a, b) => a.order - b.order);
        if (!us.length) return null;
        return (
          <section key={u.id}>
            <div className="mb-2 text-xs font-medium uppercase tracking-wider text-muted">{u.title}</div>
            <ul className="space-y-1.5">
              {us.map((s) => {
                const m = masteryMap[s.id];
                const locked = !s.prerequisites.every((p) => prerequisiteSatisfied(masteryMap[p]));
                return (
                  <li key={s.id}>
                    <Link to={`/learn/skill/${s.id}`} className="flex items-center gap-3 rounded-xl border border-line bg-surface px-3 py-2.5 hover:border-accent">
                      <div className="min-w-0 flex-1">
                        <div className={cx('font-medium', locked && 'text-muted')}>{s.name}</div>
                        <div className="mt-1 flex items-center gap-2">
                          <StageMeter stage={m?.stage ?? 0} peak={m?.peakStage} />
                          <span className="text-xs text-muted">{m?.placement?.category === 'skip' && (m.stage ?? 0) <= 3 ? 'Placed out' : STAGES[m?.stage ?? 0]}{m && m.stage > 0 ? ` · L${m.level}` : ''}</span>
                          {locked && <span className="text-xs text-faint">· locked</span>}
                        </div>
                      </div>
                      <Icon name="next" className="size-5 text-faint" />
                    </Link>
                  </li>
                );
              })}
            </ul>
          </section>
        );
      })}
    </div>
  );
}

export function SkillPage() {
  const { id = '' } = useParams();
  const skill = SKILL_BY_ID[id];
  const { data, masteryMap, today, recordAttempt, setPlacements, refreshLesson } = useStore();
  const nav = useNavigate();
  const [running, setRunning] = useState<number | null>(null);
  const [manual, setManual] = useState(false);
  const [placing, setPlacing] = useState(false);
  if (!skill) return <PageHeader title="Skill not found" />;
  const m = masteryMap[id] ?? emptyMastery(skill);
  const t = data.settings.thresholds;
  const an = analyseStage(m, skill, t);
  const acc = recentAccuracy(m, t.window);
  const attempts = data.attempts.filter((a) => a.skillIds.includes(id)).sort((a, b) => b.timestamp.localeCompare(a.timestamp));
  const level = m.stage === 0 ? (m.placement?.level ?? skill.minLevel) : m.level;

  if (running !== null) {
    return <SkillRun skillId={id} level={level} seed={`${id}:${today}:${running}`} onExit={() => setRunning(null)} />;
  }

  return (
    <div className="space-y-5">
      <button type="button" onClick={() => nav(-1)} className="-ml-2 inline-flex min-h-11 items-center gap-1 rounded-xl px-2 text-sm text-muted hover:text-ink"><Icon name="back" className="size-4" />Back</button>
      <PageHeader eyebrow={<span className="inline-flex items-center gap-1.5"><TrackDot track={skill.track} />{TRACKS[skill.track].name}</span>} title={skill.name} subtitle={skill.description} />
      <Card>
        <div className="flex flex-wrap items-center gap-2">
          <StageBadge stage={m.stage} />
          {m.peakStage > m.stage && <Badge>Peak: {STAGES[m.peakStage]}</Badge>}
          {m.placement && <Badge tone="accent">Placement: {CATEGORY_LABEL[m.placement.category]}</Badge>}
        </div>
        <div className="mt-3 grid grid-cols-3 gap-3 text-sm">
          <div><div className="text-xs text-muted">Level</div><div className="font-display text-2xl">{m.stage ? m.level : '—'}<span className="text-sm text-muted">/{skill.maxLevel}</span></div></div>
          <div><div className="text-xs text-muted">Recent accuracy</div><div className="font-display text-2xl">{pct(acc)}</div></div>
          <div><div className="text-xs text-muted">Next review</div><div className="font-display text-lg">{m.nextReview ? formatShort(m.nextReview) : '—'}</div></div>
        </div>
        {an.reasons.length > 0 && (
          <div className="mt-3 text-sm">
            <div className="font-medium">To reach the next stage</div>
            <ul className="mt-1 list-disc space-y-0.5 pl-5 text-muted">{an.reasons.map((r) => <li key={r}>{r}</li>)}</ul>
          </div>
        )}
        <div className="mt-4 flex flex-wrap gap-2">
          <Button onClick={() => setRunning(attempts.length)}>Practise now (level {level})</Button>
          <Button variant="secondary" onClick={() => setManual((x) => !x)}>Enter an outside result</Button>
          <Button variant="ghost" onClick={() => setPlacing((x) => !x)}>Set placement</Button>
        </div>
        {placing && <ManualPlacement skillId={id} onDone={async (lvl, cat) => {
          // Same record as entering an outside result during placement: external, never an app measurement.
          await recordAttempt({ exerciseId: `placement-${Date.now()}`, skillIds: [id], type: 'manual', accuracy: cat === 'skip' ? 0.95 : cat === 'review' ? 0.85 : 0.6, correct: 0, total: 0, difficulty: lvl, attempts: 1, corrections: 0, scoringSource: 'external', context: 'placement', unfamiliar: false, assisted: false, applied: false, placementLevel: lvl, placedOut: cat === 'skip', observations: 'Existing placement result entered by the learner' });
          await setPlacements([{ skillId: id, level: lvl, category: cat }]);
          if (!data.sessions.some((x) => x.date === today)) await refreshLesson(today);
          setPlacing(false);
        }} />}
      </Card>
      {manual && <ManualResult skillId={id} level={level} onDone={() => setManual(false)} />}
      <Card>
        <SectionTitle>How it works</SectionTitle>
        <p className="text-[15px] leading-relaxed">{skill.explanation}</p>
        {skill.prerequisites.length > 0 && (
          <div className="mt-3 text-sm">
            <span className="font-medium">Builds on: </span>
            {skill.prerequisites.map((p, i) => (
              <span key={p}>{i > 0 && ', '}<Link to={`/learn/skill/${p}`} className={cx('underline', prerequisiteSatisfied(masteryMap[p]) ? 'text-good' : 'text-muted')}>{getSkill(p).name}</Link></span>
            ))}
          </div>
        )}
        <p className="mt-2 text-xs text-muted">Exercise: {TYPE_INFO[skill.exercise.type].label} · mastery judged at level {skill.masteryLevel}{skill.fluencyMs ? ` · fluency target ${(skill.fluencyMs / 1000).toFixed(1)} s` : ''}</p>
      </Card>
      <Card>
        <SectionTitle>History</SectionTitle>
        {attempts.length === 0 ? <p className="text-sm text-muted">No results yet.</p> : (
          <ul className="divide-y divide-line text-sm">
            {attempts.slice(0, 30).map((a) => (
              <li key={a.id} className="flex items-center gap-2 py-2">
                <span className="w-16 shrink-0 text-muted">{formatShort(a.date)}</span>
                <span className="flex-1">{a.context === 'placement' ? 'Placement' : a.context === 'assessment' ? 'Assessment' : a.context === 'lab' ? 'Lab' : 'Practice'} · L{a.difficulty}{a.total ? ` · ${a.correct}/${a.total}` : ''}</span>
                <Badge tone={a.scoringSource === 'auto' ? 'accent' : a.scoringSource === 'external' ? 'neutral' : 'warn'}>{a.scoringSource === 'auto' ? 'measured' : a.scoringSource === 'external' ? 'external' : 'self'}</Badge>
                <span className="w-12 text-right font-medium tabular-nums">{pct(a.accuracy)}</span>
              </li>
            ))}
          </ul>
        )}
        {m.events.length > 0 && (
          <div className="mt-3 border-t border-line pt-3 text-sm">
            <div className="mb-1 font-medium">Milestones</div>
            <ul className="space-y-0.5 text-muted">
              {[...m.events].reverse().slice(0, 12).map((e, i) => <li key={i}>{formatShort(e.date)} — {e.kind === 'stage-up' ? `reached ${STAGES[e.to!]}` : e.kind === 'stage-down' ? `back to ${STAGES[e.to!]}` : e.kind === 'level-up' ? `level ${e.to}` : e.kind === 'level-down' ? `eased to level ${e.to}` : e.kind === 'forgotten' ? 'needed a refresher' : 'placed'}</li>)}
            </ul>
          </div>
        )}
      </Card>
    </div>
  );
}

function SkillRun({ skillId, level, seed, onExit }: { skillId: string; level: number; seed: string; onExit: () => void }) {
  const { data, recordAttempt } = useStore();
  const skill = getSkill(skillId);
  const count = TYPE_INFO[skill.exercise.type].defaultCount;
  const items = useMemo(() => generateSet({ type: skill.exercise.type, level, params: withProfile(skill.exercise.params, data.profile) }, count, seed),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [seed]);
  return (
    <ExerciseRunner items={items} runKey={seed} title={`${skill.name} · level ${level}`} onExit={onExit}
      onFinish={async (r) => {
        if (!r.total) return;
        const out = await recordAttempt(runToAttempt(r, { skillId, type: skill.exercise.type, level, context: 'practice', exerciseId: seed }));
        return out.messages;
      }} />
  );
}

/** Manual entry for results from outside the app (VoiceNerd, a teacher, a choir rehearsal). Never invented: entered by the learner. */
export function ManualResult({ skillId, level, onDone }: { skillId: string; level: number; onDone: () => void }) {
  const { recordAttempt, today } = useStore();
  const [source, setSource] = useState('VoiceNerd');
  const [date, setDate] = useState(today);
  const [questions, setQuestions] = useState('');
  const [correct, setCorrect] = useState('');
  const [lvl, setLvl] = useState(String(level));
  const [notes, setNotes] = useState('');
  const q = Number(questions), c = Number(correct);
  const valid = q > 0 && correct !== '' && c >= 0 && c <= q && date <= today;
  return (
    <Card className="space-y-3">
      <h3 className="text-base">Outside result</h3>
      <p className="text-sm text-muted">Recorded as an external result and shown separately from results the app measured.</p>
      <div className="grid grid-cols-2 gap-3">
        <Field label="Source"><Select value={source} onChange={(e) => setSource(e.target.value)}><option>VoiceNerd</option><option>Teacher / coach</option><option>Rehearsal</option><option>Other app</option><option>Other</option></Select></Field>
        <Field label="Date"><Input type="date" value={date} max={today} onChange={(e) => setDate(e.target.value)} /></Field>
        <Field label="Questions / items"><Input type="number" inputMode="numeric" value={questions} onChange={(e) => setQuestions(e.target.value)} /></Field>
        <Field label="Correct"><Input type="number" inputMode="numeric" value={correct} onChange={(e) => setCorrect(e.target.value)} /></Field>
        <Field label="Comparable level (1–5)"><Input type="number" min={1} max={5} value={lvl} onChange={(e) => setLvl(e.target.value)} /></Field>
      </div>
      <Field label="Notes"><TextArea value={notes} onChange={(e) => setNotes(e.target.value)} /></Field>
      <div className="flex gap-2">
        <Button disabled={!valid} onClick={async () => {
          await recordAttempt({ exerciseId: `manual-${Date.now()}`, skillIds: [skillId], type: 'manual', date, accuracy: c / q, correct: c, total: q, difficulty: Math.max(1, Math.min(5, Number(lvl) || level)), attempts: 1, corrections: 0, scoringSource: 'external', context: 'practice', unfamiliar: false, assisted: false, applied: false, observations: `${source}${notes ? ': ' + notes : ''}` });
          onDone();
        }}>Save</Button>
        <Button variant="ghost" onClick={onDone}>Cancel</Button>
      </div>
      {!valid && (questions || correct) && <Notice tone="warn">Correct must be between 0 and the number of questions, and the date cannot be in the future.</Notice>}
    </Card>
  );
}

