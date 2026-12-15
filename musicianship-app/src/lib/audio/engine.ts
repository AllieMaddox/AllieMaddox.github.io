/**
 * Web Audio playback: a soft piano-like tone, metronome clicks and scheduled clips.
 * Handles iOS/Safari restrictions: the context is created and resumed on a user gesture, and a
 * silent <audio> element is played once so iPhone audio is not muted by the ring/silent switch
 * where the platform allows it.
 */
import { midiToFrequency } from '../music/pitch';
import type { AudioClip } from '../../exercises/types';

let ctx: AudioContext | null = null;
let master: GainNode | null = null;
let active: { stop: () => void } | null = null;
let unlockedHtmlAudio = false;

const SILENT_WAV = 'data:audio/wav;base64,UklGRiQAAABXQVZFZm10IBAAAAABAAEAQB8AAEAfAAABAAgAZGF0YQAAAAA=';

export function audioSupported(): boolean {
  return typeof window !== 'undefined' && !!(window.AudioContext || (window as unknown as { webkitAudioContext?: unknown }).webkitAudioContext);
}

export async function unlockAudio(): Promise<AudioContext | null> {
  if (!audioSupported()) return null;
  // Everything up to the first await runs inside the tap: iOS only starts audio there.
  if (!ctx) {
    try {
      // Ask for media playback (not ambient) so the ring/silent switch does not mute it, where supported.
      const nav = navigator as unknown as { audioSession?: { type: string } };
      if (nav.audioSession) nav.audioSession.type = 'playback';
    } catch { /* ignore */ }
    const AC = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    ctx = new AC({ latencyHint: 'interactive' });
    master = ctx.createGain();
    master.gain.value = 0.8;
    const comp = ctx.createDynamicsCompressor();
    master.connect(comp).connect(ctx.destination);
  }
  const resumed = ctx.state !== 'running' ? ctx.resume().catch(() => undefined) : Promise.resolve();
  try {
    // A silent buffer played during the tap fully unlocks Web Audio on older iOS versions.
    const src = ctx.createBufferSource();
    src.buffer = ctx.createBuffer(1, 1, 22050);
    src.connect(ctx.destination);
    src.start(0);
  } catch { /* ignore */ }
  if (!unlockedHtmlAudio) {
    unlockedHtmlAudio = true;
    try { const el = new Audio(SILENT_WAV); el.setAttribute('playsinline', ''); void el.play().catch(() => undefined); } catch { /* ignore */ }
  }
  await resumed;
  return ctx;
}

/** True when sound can actually be heard (the browser has not blocked or suspended it). */
export function audioRunning(): boolean {
  return ctx?.state === 'running';
}

export function getAudioContext(): AudioContext | null {
  return ctx;
}

function tone(c: AudioContext, dest: AudioNode, freq: number, start: number, dur: number, vel = 0.8) {
  const partials = [1, 2, 3, 4, 5];
  const amps = [1, 0.45, 0.22, 0.12, 0.05];
  const g = c.createGain();
  const peak = 0.22 * vel;
  g.gain.setValueAtTime(0.0001, start);
  g.gain.exponentialRampToValueAtTime(peak, start + 0.008);
  g.gain.exponentialRampToValueAtTime(peak * 0.45, start + 0.25);
  g.gain.exponentialRampToValueAtTime(peak * 0.25, start + Math.max(0.3, dur));
  g.gain.exponentialRampToValueAtTime(0.0001, start + dur + 0.35);
  const lp = c.createBiquadFilter();
  lp.type = 'lowpass';
  lp.frequency.value = Math.min(9000, freq * 7);
  g.connect(lp).connect(dest);
  const oscs: OscillatorNode[] = [];
  partials.forEach((p, i) => {
    if (freq * p > 12000) return;
    const o = c.createOscillator();
    o.type = 'sine';
    o.frequency.value = freq * p;
    const pg = c.createGain();
    pg.gain.value = amps[i];
    o.connect(pg).connect(g);
    o.start(start);
    o.stop(start + dur + 0.4);
    oscs.push(o);
  });
  return oscs;
}

function click(c: AudioContext, dest: AudioNode, start: number, accent: boolean) {
  const o = c.createOscillator();
  const g = c.createGain();
  o.type = 'square';
  o.frequency.value = accent ? 1760 : 1320;
  g.gain.setValueAtTime(0.0001, start);
  g.gain.exponentialRampToValueAtTime(accent ? 0.25 : 0.15, start + 0.002);
  g.gain.exponentialRampToValueAtTime(0.0001, start + 0.05);
  o.connect(g).connect(dest);
  o.start(start);
  o.stop(start + 0.06);
  return o;
}

export function stopAll() {
  active?.stop();
  active = null;
}

/**
 * Play a clip. Returns the AudioContext time at which the clip starts (t=0) so callers can align
 * input timing, plus a promise that resolves when playback ends.
 */
export async function playClip(clip: AudioClip, opts: { leadIn?: number; a4?: number } = {}): Promise<{ startTime: number; done: Promise<void> } | null> {
  const c = await unlockAudio();
  if (!c || !master) return null;
  stopAll();
  const bus = c.createGain();
  bus.connect(master);
  const t0 = c.currentTime + (opts.leadIn ?? 0.08);
  const nodes: AudioScheduledSourceNode[] = [];
  let end = 0;
  clip.events.forEach((e, i) => {
    const cents = clip.cents?.[i] ?? 0;
    for (const m of e.midi) nodes.push(...tone(c, bus, midiToFrequency(m, opts.a4 ?? 440) * Math.pow(2, cents / 1200), t0 + e.t, e.d, e.vel ?? (e.midi.length > 1 ? 0.6 : 0.8)));
    end = Math.max(end, e.t + e.d + 0.4);
  });
  for (const k of clip.clicks ?? []) { nodes.push(click(c, bus, t0 + k.t, k.accent)); end = Math.max(end, k.t + 0.1); }
  let resolve!: () => void;
  const done = new Promise<void>((r) => (resolve = r));
  const timer = setTimeout(() => { resolve(); if (active === handle) active = null; }, (t0 - c.currentTime + end) * 1000);
  const handle = {
    stop: () => {
      clearTimeout(timer);
      try { bus.gain.setTargetAtTime(0, c.currentTime, 0.01); } catch { /* ignore */ }
      setTimeout(() => { nodes.forEach((n) => { try { n.stop(); } catch { /* ignore */ } }); bus.disconnect(); }, 80);
      resolve();
    },
  };
  active = handle;
  return { startTime: t0, done };
}

export async function playPitch(midi: number, dur = 1.2) {
  return playClip({ label: 'pitch', events: [{ t: 0, midi: [midi], d: dur }] });
}

/** Convert a DOM event timestamp to AudioContext time. */
export function eventToAudioTime(eventTimeStamp: number): number {
  if (!ctx) return 0;
  const lag = (performance.now() - eventTimeStamp) / 1000;
  return ctx.currentTime - Math.max(0, lag);
}

/** Output latency estimate (seconds) — sound reaches the ear this much after scheduling. */
export function outputLatency(): number {
  if (!ctx) return 0;
  const c = ctx as AudioContext & { outputLatency?: number };
  return (c.outputLatency ?? 0) + (c.baseLatency ?? 0);
}
