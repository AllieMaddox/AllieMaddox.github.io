import { useEffect, useRef, useState } from 'react';
import type { NotationSpec } from '../../exercises/types';
import { renderNotation } from './render';
import { useStore } from '../../state/store';

export function Notation({ spec, className = '', maxWidth, label }: { spec: NotationSpec; className?: string; maxWidth?: number; label?: string }) {
  const ref = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(0);
  const [err, setErr] = useState<string | null>(null);
  const { data } = useStore();
  const large = data.settings.accessibility.largeNotation;

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setWidth(Math.floor(el.clientWidth)));
    ro.observe(el);
    setWidth(Math.floor(el.clientWidth));
    return () => ro.disconnect();
  }, []);

  useEffect(() => {
    const el = ref.current;
    if (!el || !width) return;
    try {
      const scale = width < 480 ? (large ? 1.2 : 1) : large ? 1.35 : 1.1;
      const w = spec.free ? Math.min(width, Math.max(260, 140 + spec.staves[0].measures[0].notes.length * 70) * scale) : maxWidth ? Math.min(width, maxWidth) : width;
      renderNotation(el, spec, { width: w, scale });
      setErr(null);
    } catch (e) {
      setErr(String((e as Error).message));
    }
  }, [spec, width, large, maxWidth]);

  return (
    <div className={`paper px-2 py-2 ${className}`}>
      <div ref={ref} className={`w-full ${spec.free ? 'flex justify-center' : ''}`} aria-label={label ?? 'Music notation'} />
      {err && <p className="p-2 text-sm text-bad">Notation could not be drawn: {err}</p>}
    </div>
  );
}
