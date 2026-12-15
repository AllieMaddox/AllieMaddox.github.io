import { useEffect, useRef, useState } from 'react';
import type { AudioClip } from '../../exercises/types';
import { audioRunning, audioSupported, playClip, stopAll } from '../../lib/audio/engine';
import { Icon } from '../Icon';
import { cx } from '../ui';

/** Plays a clip; shows a stop state while playing. */
export function AudioButton({ clip, label, onPlay, className, autoPlay, size = 'md', disabled }: { clip: AudioClip; label?: string; onPlay?: () => void; className?: string; autoPlay?: boolean; size?: 'md' | 'lg'; disabled?: boolean }) {
  const [playing, setPlaying] = useState(false);
  const [blocked, setBlocked] = useState(false);
  const token = useRef(0);
  const play = async () => {
    if (playing) { stopAll(); setPlaying(false); return; }
    const my = ++token.current;
    onPlay?.();
    setPlaying(true);
    const h = await playClip(clip);
    setBlocked(!audioRunning());
    if (!h) { setPlaying(false); return; }
    await h.done;
    if (token.current === my) setPlaying(false);
  };
  useEffect(() => {
    if (autoPlay) void play();
    return () => { token.current++; stopAll(); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [clip]);
  if (!audioSupported()) return <span className="text-sm text-bad">Audio is not supported in this browser.</span>;
  return (
    <>
    <button type="button" disabled={disabled} onClick={play}
      className={cx('inline-flex items-center gap-2 rounded-xl border font-medium transition disabled:opacity-40', size === 'lg' ? 'min-h-13 px-5' : 'min-h-11 px-4 text-[15px]',
        playing ? 'border-accent bg-accent text-on-accent' : 'border-line bg-surface text-ink hover:bg-surface-2', className)}>
      <Icon name={playing ? 'stop' : 'play'} className="size-5" />
      {label ?? clip.label}
    </button>
    {blocked && <span role="alert" className="block text-sm text-bad">No sound: your browser has blocked audio. Turn the volume up, check that sound isn’t going to Bluetooth, then reload the page and try again.</span>}
    </>
  );
}
