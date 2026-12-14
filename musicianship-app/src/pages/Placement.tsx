import { useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useStore } from '../state/store';
import type { Assessment, AssessmentSection, PlacementCategory } from '../db/schema';
import { PLACEMENT_SECTIONS, initStair, stairStep, categorize, selfRatedToRight, inferredSkips, CATEGORY_LABEL, recommendedAllocation, type PlacementSectionDef } from '../engine/placement';
import { getSkill } from '../engine/curriculum';
import { generateSet } from '../exercises/registry';
import { ExerciseRunner, type RunResult } from '../components/exercise/ExerciseRunner';
import { withProfile } from '../state/practice';
import { randomId } from '../lib/rng';
import { Badge, Button, Card, Field, LinkButton, Notice, PageHeader, Select, SectionTitle, TrackDot, pct } from '../components/ui';
import { Icon } from '../components/Icon';

const CAT_TONE: Record<PlacementCategory, 'good' | 'accent' | 'warn' | 'bad' | 'neutral'> = { skip: 'good', review: 'accent', foundational: 'warn', intensive: 'bad', unassessed: 'neutral' };

function defFor(id: string): PlacementSectionDef { return PLACEMENT_SECTIONS.find((d) => d.skillId === id)!; }

function sectionCategory(sec: AssessmentSection): PlacementCategory | undefined {
  if (sec.skipped) return 'unassessed';
  if (!sec.stair?.done) return undefined;
  const s = getSkill(sec.skillId);
  return categorize(sec.stair, s.minLevel, s.maxLevel, s.masteryLevel);
}

export function PlacementPage() {
  const { data, saveAssessment, updateProfile, recordAttempt, setPlacements, refreshLesson, today } = useStore();
  const nav = useNavigate();
  const existing = data.assessments.filter((a) => a.kind === 'placement').sort((a, b) => b.startedAt.localeCompare(a.startedAt))[0];
  const [running, setRunning] = useState<{ secId: string; seed: string } | null>(null);
  const [manualFor, setManualFor] = useState<string | null>(null);

  const start = async () => {
    const a: Assessment = {
      id: randomId('pl-'), kind: 'placement', date: today, startedAt: new Date().toISOString(), status: 'in-progress',
      sections: PLACEMENT_SECTIONS.map((d) => ({ id: d.skillId, skillId: d.skillId, label: d.label, type: d.type, level: d.startLevel, count: d.block, benchmark: false, stair: initStair(d) })),
    };
    await saveAssessment(a);
    await updateProfile({ placementStatus: 'in-progress' });
  };

  if (!existing) {
    return (
      <div className="space-y-5">
        <PageHeader title="Placement" subtitle="Find your starting point in every skill — independently." />
        <Card className="space-y-3 text-[15px]">
          <p>Each of the {PLACEMENT_SECTIONS.length} sections is a short <strong>staircase</strong>: you answer a small block at one level; all correct moves you up, mostly wrong moves you down, and the section stops as soon as your level is clear. Strong areas finish fast.</p>
          <ul className="list-disc space-y-1 pl-5 text-muted">
            <li>No feedback during placement — the goal is an honest measurement.</li>
            <li>Do sections in any order, and stop any time; progress is saved.</li>
            <li>Already know a topic? Use <strong>I know this — test out</strong> to start at the hardest level. Pass it and the skill is skipped (later confirmed by an occasional review); miss it and the staircase steps down to find your level.</li>
            <li>Piano and singing sections are self-rated — you play or sing, then rate yourself honestly — and are labelled as self-assessed. Do the piano sections at your piano.</li>
            <li>Have headphones for the aural sections. Results from VoiceNerd or a teacher can be entered instead.</li>
          </ul>
          <Button size="lg" className="w-full" onClick={start}>Begin placement</Button>
        </Card>
      </div>
    );
  }

  const a = existing;
  const save = (sections: AssessmentSection[], extra?: Partial<Assessment>) => saveAssessment({ ...a, sections, ...extra });

  if (running) {
    const sec = a.sections.find((s) => s.id === running.secId)!;
    return <StairRunner key={running.seed} section={sec} def={defFor(sec.skillId)} seed={running.seed} onExit={() => setRunning(null)}
      onBlock={async (r) => {
        const def = defFor(sec.skillId);
        const skill = getSkill(sec.skillId);
        const asked = def.selfRated ? 3 : r.total;
        const right = def.selfRated ? selfRatedToRight(r.accuracy) : Math.round(r.accuracy * r.total * 100) / 100;
        const stair = stairStep(sec.stair!, right, asked, skill.minLevel, skill.maxLevel);
        const updated: AssessmentSection = { ...sec, stair, level: stair.level };
        if (stair.done) {
          const cat = categorize(stair, skill.minLevel, skill.maxLevel, skill.masteryLevel);
          const at = await recordAttempt({
            exerciseId: `${a.id}:${sec.id}`, assessmentId: a.id, skillIds: [sec.skillId], type: sec.type as never, accuracy: stair.asked ? stair.right / stair.asked : 0,
            correct: Math.round(stair.right), total: stair.asked, difficulty: stair.placed ?? stair.level, attempts: 1, corrections: 0,
            scoringSource: def.selfRated ? 'self' : 'auto', context: 'placement', unfamiliar: true, assisted: r.assisted, applied: false,
            placementLevel: stair.placed ?? stair.level, placedOut: cat === 'skip',
          });
          updated.result = { accuracy: stair.asked ? stair.right / stair.asked : 0, correct: Math.round(stair.right), total: stair.asked, attemptId: at.after.history.at(-1)?.attemptId ?? '', selfReported: !!def.selfRated };
        }
        await save(a.sections.map((s) => (s.id === sec.id ? updated : s)));
        if (stair.done) { setRunning(null); return [`Placed at level ${stair.placed} — ${CATEGORY_LABEL[categorize(stair, skill.minLevel, skill.maxLevel, skill.masteryLevel)]}.`]; }
        setRunning({ secId: sec.id, seed: `${a.id}:${sec.id}:${stair.history.length}` });
        return undefined;
      }} />;
  }

  const groups: PlacementSectionDef['group'][] = ['Piano', 'Written', 'Aural', 'Practical'];
  const doneCount = a.sections.filter((s) => s.stair?.done || s.skipped).length;
  const categories: Record<string, PlacementCategory> = {};
  for (const s of a.sections) { const c = sectionCategory(s); if (c && c !== 'unassessed') categories[s.skillId] = c; }
  const inferred = inferredSkips(categories);
  const complete = a.status === 'complete';

  const finish = async () => {
    const entries = a.sections.filter((s) => s.stair?.done).map((s) => ({ skillId: s.skillId, level: s.stair!.placed ?? s.stair!.level, category: sectionCategory(s)! }));
    for (const id of inferred) entries.push({ skillId: id, level: getSkill(id).maxLevel, category: 'skip' });
    await setPlacements(entries);
    await save(a.sections, { status: 'complete', completedAt: new Date().toISOString() });
    await updateProfile({ placementStatus: 'complete', placementCompletedAt: today });
    if (!data.sessions.some((s) => s.date === today)) await refreshLesson(today);
  };

  return (
    <div className="space-y-5">
      <PageHeader title="Placement" subtitle={complete ? 'Your skill profile' : `${doneCount} of ${a.sections.length} sections done`} />
      {complete && <SkillProfile sections={a.sections} inferred={inferred} />}
      {!complete && doneCount > 0 && (
        <Card>
          <p className="text-sm text-muted">You can finish now: unassessed skills simply start from the beginning and the daily engine will find your level as you practise.</p>
          <Button className="mt-2" onClick={finish}>Finish placement & build my plan</Button>
        </Card>
      )}
      {groups.map((g) => (
        <section key={g}>
          <SectionTitle>{g}</SectionTitle>
          <ul className="space-y-1.5">
            {a.sections.filter((s) => defFor(s.skillId).group === g).map((s) => {
              const cat = sectionCategory(s);
              return (
                <li key={s.id} className="rounded-xl border border-line bg-surface p-3">
                  <div className="flex items-center gap-2">
                    <TrackDot track={getSkill(s.skillId).track} />
                    <span className="flex-1 font-medium">{s.label}</span>
                    {cat ? <Badge tone={CAT_TONE[cat]}>{cat === 'unassessed' ? 'Not assessed' : CATEGORY_LABEL[cat]}</Badge> : s.stair && s.stair.history.length ? <Badge>In progress · L{s.stair.level}</Badge> : null}
                  </div>
                  {s.result && <div className="mt-1 text-xs text-muted">Placed at level {s.stair?.placed} · {pct(s.result.accuracy)} over {s.result.total} items{s.result.selfReported ? ' · self-assessed' : ''}</div>}
                  {!complete && !cat && (
                    <div className="mt-2 flex flex-wrap gap-2">
                      <Button size="sm" onClick={() => setRunning({ secId: s.id, seed: `${a.id}:${s.id}:${s.stair?.history.length ?? 0}` })}>{s.stair?.history.length ? 'Continue' : 'Start'}</Button>
                      {!s.stair?.history.length && (
                        <Button size="sm" variant="secondary" onClick={async () => {
                          const top = getSkill(s.skillId).maxLevel;
                          await save(a.sections.map((x) => (x.id === s.id ? { ...x, stair: { ...x.stair!, level: top } } : x)));
                          setRunning({ secId: s.id, seed: `${a.id}:${s.id}:top` });
                        }}>I know this — test out</Button>
                      )}
                      <Button size="sm" variant="ghost" onClick={() => setManualFor(manualFor === s.id ? null : s.id)}>Enter outside result</Button>
                      <Button size="sm" variant="ghost" onClick={() => save(a.sections.map((x) => (x.id === s.id ? { ...x, skipped: true } : x)))}>Leave unassessed</Button>
                    </div>
                  )}
                  {manualFor === s.id && <ManualPlacement section={s} onDone={async (level, cat) => {
                    const skill = getSkill(s.skillId);
                    const stair = { ...s.stair!, done: true, placed: level, level, history: [...(s.stair?.history ?? []), { level, right: cat === 'skip' ? 3 : cat === 'review' ? 2.5 : cat === 'foundational' ? 1.5 : 0.5, asked: 3 }] };
                    await recordAttempt({ exerciseId: `${a.id}:${s.id}:manual`, assessmentId: a.id, skillIds: [s.skillId], type: 'manual', accuracy: cat === 'skip' ? 0.95 : cat === 'review' ? 0.85 : 0.6, correct: 0, total: 0, difficulty: level, attempts: 1, corrections: 0, scoringSource: 'external', context: 'placement', unfamiliar: false, assisted: false, applied: false, placementLevel: Math.max(skill.minLevel, Math.min(skill.maxLevel, level)), placedOut: cat === 'skip', observations: 'Outside result entered by the learner during placement' });
                    await save(a.sections.map((x) => (x.id === s.id ? { ...x, stair, result: { accuracy: 0, correct: 0, total: 0, attemptId: '', selfReported: true } } : x)));
                    setManualFor(null);
                  }} />}
                </li>
              );
            })}
          </ul>
        </section>
      ))}
      {complete && (
        <div className="flex flex-wrap gap-2">
          <LinkButton to="/">Go to today's plan</LinkButton>
          {!data.assessments.some((x) => x.kind === 'baseline') && <LinkButton variant="secondary" to="/assessments/new/baseline">Take the baseline benchmark</LinkButton>}
          <Button variant="ghost" onClick={async () => { if (confirm('Start a new placement? Your existing results stay in your history.')) { await start(); } }}>Retake placement</Button>
        </div>
      )}
      {!complete && <button type="button" onClick={() => nav('/')} className="text-sm text-muted underline">Leave — progress is saved</button>}
    </div>
  );
}

function ManualPlacement({ section, onDone }: { section: AssessmentSection; onDone: (level: number, cat: PlacementCategory) => void }) {
  const s = getSkill(section.skillId);
  const [level, setLevel] = useState(String(s.minLevel));
  const [cat, setCat] = useState<PlacementCategory>('foundational');
  return (
    <div className="mt-3 space-y-2 rounded-xl bg-surface-2 p-3">
      <p className="text-xs text-muted">For a result you already have from outside the app (VoiceNerd level, teacher assessment). It is recorded as external, not as an app measurement.</p>
      <div className="grid grid-cols-2 gap-2">
        <Field label="Comparable level"><Select value={level} onChange={(e) => setLevel(e.target.value)}>{Array.from({ length: s.maxLevel - s.minLevel + 1 }, (_, i) => s.minLevel + i).map((l) => <option key={l} value={l}>Level {l}</option>)}</Select></Field>
        <Field label="Result"><Select value={cat} onChange={(e) => setCat(e.target.value as PlacementCategory)}>{(['skip', 'review', 'foundational', 'intensive'] as PlacementCategory[]).map((c) => <option key={c} value={c}>{CATEGORY_LABEL[c]}</option>)}</Select></Field>
      </div>
      <Button size="sm" onClick={() => onDone(Number(level), cat)}>Save</Button>
    </div>
  );
}

function StairRunner({ section, def, seed, onBlock, onExit }: { section: AssessmentSection; def: PlacementSectionDef; seed: string; onBlock: (r: RunResult) => Promise<string[] | undefined>; onExit: () => void }) {
  const { data } = useStore();
  const level = section.stair!.level;
  const items = useMemo(() => generateSet({ type: def.type, level, params: withProfile(def.params, data.profile) }, def.block, seed),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [seed]);
  return (
    <div className="space-y-3">
      <Notice>Placement · {section.label} · step {section.stair!.history.length + 1}. No feedback until the section ends.</Notice>
      <ExerciseRunner items={items} runKey={seed} assessment canSkipAll={false} title={`${section.label} · level ${level}`} onExit={onExit}
        onFinish={async (r) => (await onBlock(r)) ?? []} />
    </div>
  );
}

function SkillProfile({ sections, inferred }: { sections: AssessmentSection[]; inferred: string[] }) {
  const cats: Record<string, PlacementCategory> = {};
  for (const s of sections) { const c = sectionCategory(s); if (c) cats[s.skillId] = c; }
  const assessed = Object.fromEntries(Object.entries(cats).filter(([, c]) => c !== 'unassessed'));
  const alloc = recommendedAllocation(assessed);
  const by = (c: PlacementCategory) => Object.entries(cats).filter(([, x]) => x === c).map(([id]) => id);
  return (
    <Card className="space-y-4">
      {(['skip', 'review', 'foundational', 'intensive'] as PlacementCategory[]).map((c) => by(c).length ? (
        <div key={c}>
          <div className="mb-1 flex items-center gap-2"><Badge tone={CAT_TONE[c]}>{CATEGORY_LABEL[c]}</Badge></div>
          <ul className="flex flex-wrap gap-1.5">{by(c).map((id) => <li key={id}><Link to={`/learn/skill/${id}`} className="inline-flex items-center gap-1.5 rounded-lg bg-surface-2 px-2 py-1 text-sm"><TrackDot track={getSkill(id).track} />{getSkill(id).name}</Link></li>)}</ul>
        </div>
      ) : null)}
      {inferred.length > 0 && <p className="text-sm text-muted">Also skipped because you placed out of skills built on them: {inferred.map((id) => getSkill(id).name).join(', ')}.</p>}
      <div>
        <div className="mb-2 text-sm font-medium">Recommended Studio allocation (minutes)</div>
        <div className="grid grid-cols-5 gap-2 text-center">
          {([['piano', 'Piano & hymn'], ['ear', 'Ear & singing'], ['notation', 'Notation'], ['rhythm', 'Rhythm']] as const).map(([k, l]) => (
            <div key={k} className="rounded-xl bg-surface-2 p-2"><div className="font-display text-2xl">{alloc[k]}</div><div className="text-[11px] text-muted">{l}</div></div>
          ))}
          <div className="rounded-xl bg-surface-2 p-2"><div className="font-display text-2xl">2</div><div className="text-[11px] text-muted">Document</div></div>
        </div>
        <p className="mt-2 text-xs text-muted"><Icon name="check" className="mr-1 inline size-3.5" />The daily engine starts from these placements and keeps adjusting as you practise. Placement results never count as mastery on their own; skipped skills are confirmed by a later review.</p>
      </div>
    </Card>
  );
}
