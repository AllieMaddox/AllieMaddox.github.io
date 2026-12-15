import { Renderer, Stave, StaveNote, Voice, Formatter, Accidental, Beam, Tuplet, StaveTie, Dot, Annotation, Articulation, StaveConnector, Barline, Repetition, StaveHairpin, Modifier, type RenderContext } from 'vexflow';
import type { NotationSpec, NNote, NMeasure, Repetition as Rep } from '../../exercises/types';
import { type Pitch, diatonicIndex } from '../../lib/music/pitch';
import { keyAccidental, vexKeySpec } from '../../lib/music/keys';
import { measureTicks, vexDuration, isCompound, type Meter } from '../../lib/music/rhythm';

const ACC_CODE: Record<number, string> = { [-2]: 'bb', [-1]: 'b', 0: 'n', 1: '#', 2: '##' };
const ART_CODE: Record<string, string> = { staccato: 'a.', accent: 'a>', tenuto: 'a-', fermata: 'a@a', marcato: 'a^' };
const REP_TYPE: Record<Rep, number> = {
  segno: Repetition.type.SEGNO_LEFT, coda: Repetition.type.CODA_LEFT, 'to-coda': Repetition.type.TO_CODA, dc: Repetition.type.DC,
  'dc-al-fine': Repetition.type.DC_AL_FINE, 'dc-al-coda': Repetition.type.DC_AL_CODA, ds: Repetition.type.DS, 'ds-al-coda': Repetition.type.DS_AL_CODA,
  'ds-al-fine': Repetition.type.DS_AL_FINE, fine: Repetition.type.FINE,
};
const HIGHLIGHT: Record<string, string> = { error: '#c0392b', focus: '#1f5f99', correct: '#2e7d4f' };

function vexKey(p: Pitch): string {
  return `${p.letter.toLowerCase()}${p.acc === 1 ? '#' : p.acc === -1 ? 'b' : p.acc === 2 ? '##' : p.acc === -2 ? 'bb' : ''}/${p.octave}`;
}

function vexClef(c: string): string {
  return c === 'treble-8' ? 'treble' : c;
}

export interface RenderOptions {
  width: number;
  scale?: number;
}

function estimateMeasureWidth(ms: NMeasure[], extras: number): number {
  const maxNotes = Math.max(1, ...ms.map((m) => m.notes.length));
  const lyr = ms.some((m) => m.notes.some((n) => n.lyric)) ? 8 : 0;
  return extras + 30 + maxNotes * (25 + lyr);
}

/** Render a notation spec into a container. Returns the rendered height (px). */
export function renderNotation(el: HTMLElement, spec: NotationSpec, opts: RenderOptions): number {
  el.innerHTML = '';
  const scale = opts.scale ?? 1;
  const width = Math.max(240, Math.floor(opts.width / scale));
  const staves = spec.staves;
  const nMeasures = Math.max(...staves.map((s) => s.measures.length));
  const fifths = spec.fifths;
  const keyWidth = Math.abs(fifths) * 11;
  const startExtras = 52 + keyWidth;
  const hasLyrics = staves.some((s) => s.measures.some((m) => m.notes.some((n) => n.lyric || n.dynamic))) || !!spec.counts;
  const staffGap = hasLyrics ? 120 : 96;

  // Greedy line breaking.
  const lines: number[][] = [];
  let cur: number[] = [], used = 0;
  for (let i = 0; i < nMeasures; i++) {
    const ms = staves.map((s) => s.measures[i]).filter(Boolean);
    const w = estimateMeasureWidth(ms, cur.length === 0 ? startExtras + (i === 0 && !spec.free ? 26 : 0) : 0);
    if (cur.length && used + w > width - 20) { lines.push(cur); cur = []; used = 0; }
    cur.push(i);
    used += cur.length === 1 ? estimateMeasureWidth(ms, startExtras + (i === 0 && !spec.free ? 26 : 0)) : w;
  }
  if (cur.length) lines.push(cur);

  const lineHeight = staves.length * staffGap + 24;
  // Segno and coda marks are drawn well above the staff; leave room so they are not cut off.
  const topPad = staves.some((s) => s.measures.some((m) => m?.repetition)) ? 40 : 10;
  const height = lines.length * lineHeight + 10 + topPad;
  const renderer = new Renderer(el as HTMLDivElement, Renderer.Backends.SVG);
  renderer.resize(width * scale, height * scale);
  const ctx = renderer.getContext() as RenderContext;
  ctx.scale(scale, scale);
  const svg = el.querySelector('svg');
  if (svg) { svg.setAttribute('role', 'img'); svg.setAttribute('aria-label', 'Music notation'); }

  // Accidental state per staff per measure.
  let meter: Meter | undefined = spec.meter;
  const allNotes: StaveNote[][][] = staves.map(() => []); // [staff][measure][note]
  const tieQueue: { staff: number; from: StaveNote; fromLine: number; fromStave: Stave }[] = [];
  const pendingTies: { first: StaveNote | null; last: StaveNote | null }[] = [];

  lines.forEach((line, li) => {
    const y0 = topPad + li * lineHeight;
    const lineMeasureWidths = line.map((mi) => estimateMeasureWidth(staves.map((s) => s.measures[mi]).filter(Boolean), mi === line[0] ? startExtras + (mi === 0 && !spec.free ? 26 : 0) : 0));
    const total = lineMeasureWidths.reduce((a, b) => a + b, 0);
    const avail = width - 20;
    const stretch = li === lines.length - 1 && total < avail * 0.6 && !spec.free ? 1 : avail / total;
    let x = 10;
    line.forEach((mi, k) => {
      const mw = lineMeasureWidths[k] * stretch;
      const measureStaves: Stave[] = [];
      const voices: Voice[] = [];
      const measureNotes: StaveNote[][] = [];
      const meterHere = staves[0].measures[mi]?.meter;
      if (meterHere) meter = meterHere;
      staves.forEach((st, si) => {
        const m = st.measures[mi] ?? { notes: [] };
        const stave = new Stave(x, y0 + si * staffGap, mw);
        if (k === 0) {
          stave.addClef(vexClef(st.clef), 'default', st.clef === 'treble-8' ? '8vb' : undefined);
          if (st.clef !== 'percussion' && fifths !== 0) stave.addKeySignature(vexKeySpec(fifths));
        }
        if (!spec.free && meter && (mi === 0 || meterHere)) stave.addTimeSignature(`${meter.num}/${meter.den}`);
        if (m.begBar === 'repeat-begin') stave.setBegBarType(Barline.type.REPEAT_BEGIN);
        if (m.endBar === 'repeat-end') stave.setEndBarType(Barline.type.REPEAT_END);
        else if (m.endBar === 'end') stave.setEndBarType(Barline.type.END);
        else if (m.endBar === 'double') stave.setEndBarType(Barline.type.DOUBLE);
        if (m.repetition && si === 0) stave.setRepetitionType(REP_TYPE[m.repetition]);
        if (k === 0 && li === 0 && st.label && staves.length > 1) stave.setText(st.label, Modifier.Position.ABOVE, { shift_y: -6, justification: 1 } as never);
        stave.setContext(ctx);
        measureStaves.push(stave);

        // Notes
        const accState = new Map<string, number>();
        const notes: StaveNote[] = [];
        const clef = vexClef(st.clef);
        m.notes.forEach((nn: NNote, ni) => {
          const inTuplet = !!nn.tuplet;
          const { dur, dots } = vexDuration(nn.ticks, inTuplet);
          let sn: StaveNote;
          if (nn.rest || nn.keys.length === 0) {
            sn = new StaveNote({ clef, keys: [clef === 'bass' ? 'd/3' : 'b/4'], duration: `${dur}r`, dots } as never);
          } else {
            const keys = [...nn.keys].sort((a, b) => diatonicIndex(a) - diatonicIndex(b));
            sn = new StaveNote({ clef, keys: clef === 'percussion' ? ['b/4'] : keys.map(vexKey), duration: dur, dots, auto_stem: true } as never);
            if (clef !== 'percussion') {
              keys.forEach((p, idx) => {
                const id = `${p.letter}${p.octave}`;
                const current = accState.has(id) ? accState.get(id)! : keyAccidental(p.letter, fifths);
                if (p.acc !== current || nn.forceAccidental || spec.free && p.acc !== keyAccidental(p.letter, fifths)) {
                  sn.addModifier(new Accidental(ACC_CODE[p.acc] ?? 'n'), idx);
                }
                accState.set(id, p.acc);
              });
            }
          }
          if (dots) Dot.buildAndAttach([sn], { all: true });
          if (nn.articulation) sn.addModifier(new Articulation(ART_CODE[nn.articulation]).setPosition(nn.articulation === 'fermata' ? Modifier.Position.ABOVE : 3), 0);
          if (nn.dynamic) sn.addModifier(new Annotation(nn.dynamic).setFont('Times New Roman', 15, 'bold', 'italic').setVerticalJustification(Annotation.VerticalJustify.BOTTOM), 0);
          const count = spec.counts?.[mi]?.[ni];
          const lyric = nn.lyric ?? count;
          if (lyric) sn.addModifier(new Annotation(lyric).setFont('Helvetica', 11, 'normal').setVerticalJustification(Annotation.VerticalJustify.BOTTOM), 0);
          if (nn.highlight) sn.setStyle({ fillStyle: HIGHLIGHT[nn.highlight], strokeStyle: HIGHLIGHT[nn.highlight] });
          notes.push(sn);
        });
        // Tuplets (must be created before formatting)
        const tupletGroups = new Map<number, StaveNote[]>();
        m.notes.forEach((nn, ni) => { if (nn.tuplet) { const g = tupletGroups.get(nn.tuplet) ?? []; g.push(notes[ni]); tupletGroups.set(nn.tuplet, g); } });
        const tuplets = [...tupletGroups.values()].map((g) => new Tuplet(g, { num_notes: 3, notes_occupied: 2, ratioed: false } as never));
        (stave as unknown as { _tuplets: Tuplet[] })._tuplets = tuplets;
        const voice = new Voice(spec.free || !meter ? { num_beats: 4, beat_value: 4 } : { num_beats: meter.num, beat_value: meter.den }).setMode(Voice.Mode.SOFT);
        if (notes.length) voice.addTickables(notes);
        voices.push(voice);
        measureNotes.push(notes);
        allNotes[si][mi] = notes;
        void measureTicks;
      });
      // Align note start across staves
      const startX = Math.max(...measureStaves.map((s) => s.getNoteStartX()));
      measureStaves.forEach((s) => s.setNoteStartX(startX));
      measureStaves.forEach((s) => s.draw());
      if (k === 0 && staves.length > 1) {
        const conn = new StaveConnector(measureStaves[0], measureStaves[measureStaves.length - 1]);
        conn.setType(spec.brace ? 'brace' : 'singleLeft').setContext(ctx).draw();
        if (spec.brace) new StaveConnector(measureStaves[0], measureStaves[measureStaves.length - 1]).setType('singleLeft').setContext(ctx).draw();
      }
      if (staves.length > 1) new StaveConnector(measureStaves[0], measureStaves[measureStaves.length - 1]).setType(staves[0].measures[mi]?.endBar === 'end' ? 'boldDoubleRight' : 'singleRight').setContext(ctx).draw();
      const nonEmpty = voices.filter((v) => v.getTickables().length);
      if (nonEmpty.length) {
        const fmt = new Formatter();
        nonEmpty.forEach((v) => fmt.joinVoices([v]));
        const justify = Math.max(40, measureStaves[0].getNoteEndX() - startX - 14);
        fmt.format(nonEmpty, justify);
      }
      voices.forEach((v, si) => {
        if (!v.getTickables().length) return;
        const notes = measureNotes[si];
        const st = measureStaves[si];
        // Beams by beat groups, never across tuplets
        const beams: Beam[] = [];
        if (!spec.free && meter) {
          const groups = Beam.getDefaultBeamGroups(`${meter.num}/${meter.den}`);
          const m = staves[si].measures[mi];
          let run: StaveNote[] = [];
          const flush = () => { if (run.length > 1) beams.push(...Beam.generateBeams(run, { groups, beam_rests: false, maintain_stem_directions: false } as never)); run = []; };
          m.notes.forEach((nn, ni) => {
            if (nn.tuplet) { flush(); return; }
            run.push(notes[ni]);
          });
          flush();
          const tg = new Map<number, StaveNote[]>();
          m.notes.forEach((nn, ni) => { if (nn.tuplet && nn.ticks <= 4 && !nn.rest) { const g = tg.get(nn.tuplet) ?? []; g.push(notes[ni]); tg.set(nn.tuplet, g); } });
          tg.forEach((g) => { if (g.length > 1) beams.push(new Beam(g)); });
        } else if (spec.free) {
          // no beams in free notation
        }
        void isCompound;
        v.draw(ctx, st);
        beams.forEach((b) => b.setContext(ctx).draw());
        ((st as unknown as { _tuplets: Tuplet[] })._tuplets ?? []).forEach((t) => t.setContext(ctx).draw());
        // Hairpins
        const m = staves[si].measures[mi];
        if (m?.hairpin && notes.length > 1) {
          const hp = new StaveHairpin({ first_note: notes[0], last_note: notes[notes.length - 1] }, m.hairpin === 'cresc' ? StaveHairpin.type.CRESC : StaveHairpin.type.DECRESC);
          hp.setContext(ctx).setPosition(Modifier.Position.BELOW);
          hp.setRenderOptions({ height: 10, y_shift: 4, left_shift_px: 0, right_shift_px: 0 });
          hp.draw();
        }
        // Ties
        m?.notes.forEach((nn, ni) => {
          if (nn.tieNext) tieQueue.push({ staff: si, from: notes[ni], fromLine: li, fromStave: st });
        });
      });
      // resolve ties whose targets are now available
      for (let q = tieQueue.length - 1; q >= 0; q--) {
        const t = tieQueue[q];
        const flat = allNotes[t.staff].flat();
        const idx = flat.indexOf(t.from);
        const next = flat[idx + 1];
        if (!next) continue;
        const nextLine = lines.findIndex((ln) => ln.includes(allNotes[t.staff].findIndex((ms) => ms?.includes(next))));
        if (nextLine === t.fromLine) pendingTies.push({ first: t.from, last: next });
        else { pendingTies.push({ first: t.from, last: null }); pendingTies.push({ first: null, last: next }); }
        tieQueue.splice(q, 1);
      }
      x += mw;
    });
  });
  for (const t of pendingTies) {
    try {
      new StaveTie({ first_note: t.first ?? undefined, last_note: t.last ?? undefined, first_indices: [0], last_indices: [0] } as never).setContext(ctx).draw();
    } catch { /* tie rendering is best-effort */ }
  }
  return height * scale;
}
