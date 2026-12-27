import React from 'react';
import { api } from '../api/client';

const thumbCache = new Map<string, any>();

const COLORS: Record<string, string> = {
  belt: '#e5b836',
  'belt-in': '#34d399',
  'belt-out': '#10b981',
  splitter: '#fb923c',
  underground: '#facc15',
  inserter: '#a78bfa',
  machine: '#38bdf8',
  beacon: '#22d3ee',
  power: '#34d399',
  pole: '#fde047',
  rail: '#94a3b8',
  fluid: '#60a5fa',
  defense: '#f87171',
  logistics: '#f59e0b',
  mining: '#4ade80',
  circuit: '#f472b6',
  other: '#64748b',
};

/**
 * Lazy-loaded compact HTML5 Canvas thumbnail for offline blueprint library cards.
 */
export function BlueprintMiniThumb({
  libraryId,
  profileId,
  onClick,
}: {
  libraryId: string;
  profileId: string;
  onClick?: () => void;
}) {
  const wrapRef = React.useRef<HTMLButtonElement>(null);
  const canvasRef = React.useRef<HTMLCanvasElement>(null);
  const [visible, setVisible] = React.useState(false);
  const [preview, setPreview] = React.useState<any>(() => thumbCache.get(`${profileId}:${libraryId}`) || null);

  React.useEffect(() => {
    const el = wrapRef.current;
    if (!el || preview) return;
    const io = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) {
          setVisible(true);
          io.disconnect();
        }
      },
      { rootMargin: '140px' }
    );
    io.observe(el);
    return () => io.disconnect();
  }, [preview]);

  React.useEffect(() => {
    if (!visible || preview) return;
    const key = `${profileId}:${libraryId}`;
    if (thumbCache.has(key)) {
      setPreview(thumbCache.get(key));
      return;
    }
    let cancelled = false;
    api
      .blueprintLibraryPreview(libraryId, 0, profileId)
      .then((res) => {
        thumbCache.set(key, res);
        if (!cancelled) setPreview(res);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [visible, preview, libraryId, profileId]);

  React.useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || !preview) return;
    const w = 88;
    const h = 62;
    const dpr = window.devicePixelRatio || 1;
    canvas.width = w * dpr;
    canvas.height = h * dpr;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.fillStyle = '#090c11';
    ctx.fillRect(0, 0, w, h);

    const pad = 5;
    const scale = Math.min((w - pad * 2) / Math.max(1, preview.width), (h - pad * 2) / Math.max(1, preview.height));
    const ox = (w - preview.width * scale) / 2;
    const oy = (h - preview.height * scale) / 2;

    ctx.fillStyle = 'rgba(20, 27, 38, 0.7)';
    ctx.fillRect(ox, oy, preview.width * scale, preview.height * scale);

    for (const e of preview.entities || []) {
      ctx.fillStyle = COLORS[e.kind] || '#64748b';
      const ex = ox + e.x * scale;
      const ey = oy + e.y * scale;
      ctx.fillRect(ex, ey, Math.max(1.2, e.w * scale), Math.max(1.2, e.h * scale));
    }
  }, [preview]);

  return (
    <button
      ref={wrapRef}
      type="button"
      onClick={onClick}
      className="shrink-0 w-[88px] h-[62px] rounded border border-[#253042] bg-[#090c11] hover:border-amber-500/50 overflow-hidden cursor-pointer flex items-center justify-center"
      title="Открыть полный предпросмотр"
    >
      {preview ? (
        <canvas ref={canvasRef} className="w-[88px] h-[62px] block" />
      ) : (
        <span className="text-[9px] font-mono-tech text-[#526278]">…</span>
      )}
    </button>
  );
}
