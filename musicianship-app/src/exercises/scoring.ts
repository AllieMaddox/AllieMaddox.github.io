import type { ExerciseItem, ItemScore } from './types';
import { pcName, LETTERS, type Letter } from '../lib/music/pitch';
import { scoreTaps } from './gen-rhythm';
import { TPQ, isCompound } from '../lib/music/rhythm';
import { quarterBpm } from './gen-rhythm';

/** Validate a learner response. Pure and deterministic. */
export function scoreResponse(item: ExerciseItem, value: unknown): ItemScore {
  const inp = item.input;
  switch (inp.kind) {
    case 'choice': {
      const ok = value === inp.answer;
      const ans = inp.choices.find((c) => c.id === inp.answer)?.label ?? inp.answer;
      return { score: ok ? 1 : 0, correct: ok, feedback: ok ? 'Correct.' : `The answer is ${ans}. ${item.explanation}` };
    }
    case 'note-name': {
      const v = value as { letter: Letter; acc: number } | undefined;
      const ok = !!v && v.letter === inp.answer.letter && v.acc === inp.answer.acc;
      return { score: ok ? 1 : 0, correct: ok, feedback: ok ? 'Correct.' : `It is ${pcName(inp.answer)}. ${item.explanation}` };
    }
    case 'accidentals': {
      const v = (value as number[] | undefined) ?? [];
      const free = inp.answer.map((_, i) => i).filter((i) => !inp.given.includes(i));
      const right = free.filter((i) => v[i] === inp.answer[i]).length;
      const score = free.length ? right / free.length : 1;
      const ok = right === free.length;
      return { score, correct: ok, feedback: ok ? 'Correctly spelled.' : `${right} of ${free.length} correct. ${item.explanation}` };
    }
    case 'sequence': {
      const v = (value as string[] | undefined) ?? [];
      const free = inp.answer.length - inp.given;
      let right = 0;
      for (let i = inp.given; i < inp.answer.length; i++) if (v[i] === inp.answer[i]) right++;
      const score = free ? right / free : 1;
      return { score, correct: right === free, feedback: right === free ? 'Every note correct.' : `${right} of ${free} notes correct. ${item.explanation}` };
    }
    case 'tap': {
      const taps = (value as number[] | undefined) ?? [];
      const compound = isCompound(inp.measures[0].meter);
      const spt = 60 / quarterBpm(inp.bpm, compound) / TPQ;
      const s = scoreTaps(inp.onsets, taps, spt);
      const ok = s.score >= 0.9 && s.extra === 0;
      const timing = s.matched ? ` Average timing error ${s.meanAbsMs} ms (${s.meanOffsetMs >= 0 ? 'late' : 'early'} on average by ${Math.abs(s.meanOffsetMs)} ms)${Math.abs(s.driftMs) > 60 ? `; your tempo drifted ${s.driftMs > 0 ? 'slower' : 'faster'} toward the end` : ''}.` : '';
      return {
        score: s.score, correct: ok,
        feedback: `${s.matched} of ${s.expected} notes on time${s.extra ? `, ${s.extra} extra tap${s.extra > 1 ? 's' : ''}` : ''}.${timing}${ok ? '' : ' ' + item.explanation}`,
        detail: { matched: s.matched, expected: s.expected, extra: s.extra, meanAbsMs: s.meanAbsMs, meanOffsetMs: s.meanOffsetMs, driftMs: s.driftMs },
      };
    }
    case 'self': {
      const v = value as string | undefined;
      const score = v === inp.rubric[0]?.id ? 1 : v === inp.rubric[1]?.id ? 0.5 : 0;
      return { score, correct: score === 1, feedback: score === 1 ? 'Recorded as in tune.' : item.explanation };
    }
    case 'performance': {
      const v = value as { score: number } | undefined;
      const score = Math.max(0, Math.min(1, v?.score ?? 0));
      return { score, correct: score >= 0.85, feedback: 'Self-assessed performance recorded.' };
    }
  }
}

export { LETTERS };
