import { useEffect, useRef, useState } from 'react';
import type { AudioClip } from '../../exercises/types';
import type { InputProps } from './inputs';
import { beatTicks, beatsPerMeasure, isCompound, TPQ } from '../../lib/music/rhythm';
import { quarterBpm, scoreTaps } from '../../exercises/gen-rhythm';
import { eventToAudioTime, outputLatency, playClip, stopAll, unlockAudio } from '../../lib/audio/engine';
import { useStore } from '../../state/store';
import { Button, cx } from '../ui';

/**
 * Tap the rhythm on a large pad (or Space / any key). Timing is measured on the AudioContext
 * clock, compensated for output latency and the learner's calibrated tap latency.
 */
export function TapInput({ input, answered, onSubmit, onRetry }: InputProps<'tap'> & { onRetry?: () => void }) {
  const { data } = useStore();
  const [phase, setPhase] = useState<'ready' | 'countin' | 'tapping' | 'done'>('ready');
  const [taps, setTaps] = useState<number[]>([]);
  const [beat, setBeat] = useState(-1);
  const [blocked, setBlocked] = useState(false);
  const downbeat = useRef(0);
  const tapsRef = useRef<number[]>([]);
  const timers = useRef<number[]>([]);
  const compound = isCompound(input.measures[0].meter);
  const spt = 60 / quarterBpm(input.bpm, compound) / TPQ;
  const latency = data.settings.tapLatencyMs / 1000;

  const clear = () => { timers.current.forEach(clearTimeout); timers.current = []; };
  useEffect(() => () => { clear(); stopAll(); }, []);

  const start = async () => {
    const c = await unlockAudio();
    if (!c) return;
    // Without sound there is no count-in to tap against: say so instead of running silently.
    if (c.state !== 'running') { setBlocked(true); return; }
    setBlocked(false);
    const bt = input.beatUnitTicks;
    const countIn = input.countInBeats * bt;
    const clicks: AudioClip['clicks'] = [];
    for (let b = 0; b < input.countInBeats; b++) clicks.push({ t: b * bt * spt, accent: b === 0 });
    if (input.metronome === 'on') {
      let t0 = countIn;
      for (const m of input.measures) {
        const n = beatsPerMeasure(m.meter), b2 = beatTicks(m.meter);
        for (let b = 0; b < n; b++) clicks.push({ t: (t0 + b * b2) * spt, accent: b === 0 });
        t0 += n * b2;
      }
    }
    tapsRef.current = [];
    setTaps([]);
    const h = await playClip({ label: 'metronome', events: [], clicks });
    if (!h) return;
    downbeat.current = h.startTime + countIn * spt;
    setPhase('countin');
    const now = c.currentTime;
    for (let b = 0; b < input.countInBeats; b++) {
      timers.current.push(window.setTimeout(() => setBeat(b), (h.startTime - now + b * bt * spt) * 1000));
    }
    // Taps are accepted from half a beat before the downbeat.
    timers.current.push(window.setTimeout(() => { setPhase('tapping'); setBeat(-1); }, (downbeat.current - now - bt * spt * 0.5) * 1000));
    const end = downbeat.current + input.totalTicks * spt + 0.8;
    timers.current.push(window.setTimeout(() => setPhase('done'), (end - now) * 1000));
  };

  const tap = (ts: number) => {
    if (phase !== 'tapping' && phase !== 'countin') return;
    const t = eventToAudioTime(ts) - downbeat.current - outputLatency() - latency;
    if (t < -input.beatUnitTicks * spt * 0.5) return;
    tapsRef.current = [...tapsRef.current, t];
    setTaps(tapsRef.current);
  };

  useEffect(() => {
    if (phase !== 'tapping' && phase !== 'countin') return;
    const onKey = (e: KeyboardEvent) => { if (e.repeat) return; if (e.key === ' ' || e.key === 'Enter' || e.key.length === 1) { e.preventDefault(); tap(e.timeStamp); } };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  const preview = phase === 'done' ? scoreTaps(input.onsets, taps, spt) : null;

  if (answered) return null;
  return (
    <div className="space-y-3">
      <button type="button" aria-label="Tap pad"
        onPointerDown={(e) => { e.preventDefault(); tap(e.timeStamp); }}
        className={cx('flex h-40 w-full touch-none select-none flex-col items-center justify-center rounded-2xl border-2 text-lg font-medium transition-colors',
          phase === 'tapping' ? 'border-accent bg-accent-soft active:bg-accent active:text-on-accent' : 'border-line bg-surface-2 text-muted')}>
        {phase === 'ready' && 'Press Start, listen to the count-in, then tap here'}
        {phase === 'countin' && <span className="font-display text-5xl text-ink">{beat >= 0 ? beat + 1 : '…'}</span>}
        {phase === 'tapping' && <>Tap<span className="mt-1 text-sm text-muted">{taps.length} tap{taps.length === 1 ? '' : 's'}</span></>}
        {phase === 'done' && <>Finished — {taps.length} taps</>}
      </button>
      <div className="flex gap-2">
        {phase === 'ready' && <Button className="flex-1" size="lg" onClick={start}>Start</Button>}
        {phase === 'done' && (
          <>
            <Button variant="secondary" onClick={() => { onRetry?.(); setPhase('ready'); setTaps([]); }}>Retry</Button>
            <Button className="flex-1" onClick={() => onSubmit(taps)}>Submit {preview ? `(${preview.matched}/${preview.expected} on time)` : ''}</Button>
          </>
        )}
      </div>
      {blocked && <p role="alert" className="text-sm text-bad">No sound: your browser has blocked audio. Turn the volume up, check that sound isn’t going to Bluetooth, then reload the page and try again.</p>}
      <p className="text-xs text-muted">Tap on screen, or press Space / any key on a keyboard. {data.settings.tapLatencyMs ? `Latency compensation: ${data.settings.tapLatencyMs} ms.` : 'Calibrate tap latency in Settings for tighter timing.'} Retries count as additional attempts.</p>
    </div>
  );
}
