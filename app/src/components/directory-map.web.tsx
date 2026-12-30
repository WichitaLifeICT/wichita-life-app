import { useCallback, useEffect, useRef } from 'react';

import { Brand } from '@/constants/theme';
import type { DirMapAction, DirPin } from '@/lib/directory';

/**
 * Web version of the directory's map: the map page in an iframe on the same site. The pins go in with
 * postMessage, and taps on Details, Directions and ⤢ come back the same way.
 */
export function DirectoryMap({ pins, height, onAction }: { pins: DirPin[]; height?: number; onAction: (a: DirMapAction) => void }) {
  const frame = useRef<HTMLIFrameElement>(null);
  const pinsRef = useRef(pins);
  const ready = useRef(false);
  const actionRef = useRef(onAction);
  const draw = useCallback(() => {
    frame.current?.contentWindow?.postMessage({ source: 'wl-dir-map-data', items: pinsRef.current }, window.location.origin);
  }, []);
  useEffect(() => {
    actionRef.current = onAction;
  }, [onAction]);
  useEffect(() => {
    pinsRef.current = pins;
    if (ready.current) draw();
  }, [pins, draw]);
  useEffect(() => {
    const on = (e: MessageEvent) => {
      if (e.origin !== window.location.origin || e.source !== frame.current?.contentWindow || e.data?.source !== 'wl-dir-map') return;
      if (e.data.action === 'ready') {
        ready.current = true;
        draw();
      } else actionRef.current({ action: e.data.action, slug: e.data.slug });
    };
    window.addEventListener('message', on);
    return () => window.removeEventListener('message', on);
  }, [draw]);

  return (
    <iframe
      ref={frame}
      src={`/map/directory/${height ? '?embed=1' : ''}`}
      title="Map of businesses"
      style={
        height
          ? { width: '100%', height, border: `2px solid ${Brand.navy}`, borderRadius: 14, display: 'block' }
          : { width: '100%', height: '100%', border: 0, display: 'block', flex: 1 }
      }
    />
  );
}
