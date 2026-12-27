import React from 'react';
import { ZoomIn, ZoomOut, Maximize2, Grid3X3, Image as ImageIcon } from 'lucide-react';
import { Button } from './ui';

export interface CanvasPreviewEntity {
  name: string;
  kind: string;
  x: number;
  y: number;
  w: number;
  h: number;
  cx?: number;
  cy?: number;
  dir?: number;
  direction?: number;
  recipe?: string | null;
  icon?: string | null;
}

const KIND_STYLE: Record<string, { fill: string; stroke: string; label: string }> = {
  belt: { fill: 'rgba(245, 197, 66, 0.35)', stroke: '#e5b836', label: 'Ленты' },
  'belt-in': { fill: 'rgba(52, 211, 153, 0.28)', stroke: '#34d399', label: 'Вход. лента' },
  'belt-out': { fill: 'rgba(16, 185, 129, 0.42)', stroke: '#10b981', label: 'Выход. лента' },
  splitter: { fill: 'rgba(251, 146, 60, 0.45)', stroke: '#fb923c', label: 'Разделители' },
  underground: { fill: 'rgba(234, 179, 8, 0.45)', stroke: '#facc15', label: 'Подземные' },
  inserter: { fill: 'rgba(167, 139, 250, 0.48)', stroke: '#a78bfa', label: 'Манипуляторы' },
  machine: { fill: 'rgba(56, 189, 248, 0.32)', stroke: '#38bdf8', label: 'Машины' },
  beacon: { fill: 'rgba(34, 211, 238, 0.34)', stroke: '#22d3ee', label: 'Маяки' },
  power: { fill: 'rgba(52, 211, 153, 0.34)', stroke: '#34d399', label: 'Энергетика' },
  pole: { fill: 'rgba(250, 204, 21, 0.65)', stroke: '#fde047', label: 'Опоры ЛЭП' },
  rail: { fill: 'rgba(148, 163, 184, 0.42)', stroke: '#94a3b8', label: 'Рельсы' },
  fluid: { fill: 'rgba(96, 165, 250, 0.42)', stroke: '#60a5fa', label: 'Трубы/Баки' },
  defense: { fill: 'rgba(248, 113, 113, 0.42)', stroke: '#f87171', label: 'Оборона' },
  logistics: { fill: 'rgba(217, 119, 6, 0.42)', stroke: '#f59e0b', label: 'Логистика' },
  mining: { fill: 'rgba(74, 222, 128, 0.38)', stroke: '#4ade80', label: 'Добыча' },
  circuit: { fill: 'rgba(244, 114, 182, 0.48)', stroke: '#f472b6', label: 'Логика' },
  other: { fill: 'rgba(100, 116, 139, 0.35)', stroke: '#64748b', label: 'Прочее' },
};

const DIR_ARROW: Record<number, string> = { 0: '↑', 4: '→', 8: '↓', 12: '←' };

export function BlueprintCanvasViewer({
  width,
  height,
  entities,
  tiles = [],
  className = 'h-[360px]',
}: {
  width: number;
  height: number;
  entities: CanvasPreviewEntity[];
  tiles?: Array<{ name: string; x: number; y: number }>;
  className?: string;
}) {
  const [showGrid, setShowGrid] = React.useState(true);
  const [showIcons, setShowIcons] = React.useState(true);
  const [hovered, setHovered] = React.useState<CanvasPreviewEntity | null>(null);
  const [mousePos, setMousePos] = React.useState({ x: 0, y: 0 });
  const [scale, setScale] = React.useState(22);
  const [offset, setOffset] = React.useState({ x: 24, y: 24 });
  const dragRef = React.useRef<{ active: boolean; sx: number; sy: number; ox: number; oy: number }>({
    active: false, sx: 0, sy: 0, ox: 0, oy: 0,
  });
  const canvasRef = React.useRef<HTMLCanvasElement>(null);
  const wrapRef = React.useRef<HTMLDivElement>(null);
  const imgCacheRef = React.useRef<Map<string, HTMLImageElement>>(new Map());

  const fitView = React.useCallback(() => {
    const wrap = wrapRef.current;
    if (!wrap || !width || !height) return;
    const cw = wrap.clientWidth || 640;
    const ch = wrap.clientHeight || 360;
    const pad = 32;
    const fitScale = Math.max(2, Math.min(46, Math.min((cw - pad * 2) / width, (ch - pad * 2) / height)));
    setScale(fitScale);
    setOffset({
      x: (cw - width * fitScale) / 2,
      y: (ch - height * fitScale) / 2,
    });
  }, [width, height]);

  React.useEffect(() => {
    const t = setTimeout(fitView, 25);
    return () => clearTimeout(t);
  }, [fitView, entities.length]);

  const draw = React.useCallback(() => {
    const canvas = canvasRef.current;
    const wrap = wrapRef.current;
    if (!canvas || !wrap) return;

    const dpr = window.devicePixelRatio || 1;
    const cw = wrap.clientWidth || 640;
    const ch = wrap.clientHeight || 360;
    if (canvas.width !== Math.round(cw * dpr) || canvas.height !== Math.round(ch * dpr)) {
      canvas.width = Math.round(cw * dpr);
      canvas.height = Math.round(ch * dpr);
    }
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.fillStyle = '#0a0d12';
    ctx.fillRect(0, 0, cw, ch);

    if (showGrid && scale >= 6) {
      ctx.strokeStyle = 'rgba(42, 53, 71, 0.42)';
      ctx.lineWidth = 1;
      const sx = Math.floor(offset.x % scale);
      const sy = Math.floor(offset.y % scale);
      ctx.beginPath();
      for (let x = sx; x < cw; x += scale) {
        ctx.moveTo(x + 0.5, 0);
        ctx.lineTo(x + 0.5, ch);
      }
      for (let y = sy; y < ch; y += scale) {
        ctx.moveTo(0, y + 0.5);
        ctx.lineTo(cw, y + 0.5);
      }
      ctx.stroke();
    }

    ctx.fillStyle = 'rgba(18, 24, 34, 0.65)';
    ctx.strokeStyle = 'rgba(229, 154, 36, 0.35)';
    ctx.lineWidth = 1;
    ctx.fillRect(offset.x, offset.y, width * scale, height * scale);
    ctx.strokeRect(offset.x, offset.y, width * scale, height * scale);

    for (const t of tiles) {
      const px = offset.x + t.x * scale;
      const py = offset.y + t.y * scale;
      if (px + scale < 0 || py + scale < 0 || px > cw || py > ch) continue;
      ctx.fillStyle = /hazard/.test(t.name)
        ? 'rgba(234, 179, 8, 0.16)'
        : /concrete/.test(t.name)
          ? 'rgba(100, 116, 139, 0.22)'
          : 'rgba(120, 113, 108, 0.18)';
      ctx.fillRect(px, py, scale, scale);
    }

    const drawBorders = scale >= 5;
    const drawSymbols = scale >= 12;
    const drawIcons = showIcons && scale >= 18;

    for (const e of entities) {
      const px = offset.x + e.x * scale;
      const py = offset.y + e.y * scale;
      const pw = e.w * scale;
      const ph = e.h * scale;
      if (px + pw < 0 || py + ph < 0 || px > cw || py > ch) continue;

      const st = KIND_STYLE[e.kind] || KIND_STYLE.other;
      const isHov = hovered === e;

      ctx.fillStyle = isHov ? 'rgba(229, 154, 36, 0.55)' : st.fill;
      ctx.fillRect(px + (drawBorders ? 0.8 : 0), py + (drawBorders ? 0.8 : 0), Math.max(1.5, pw - (drawBorders ? 1.6 : 0)), Math.max(1.5, ph - (drawBorders ? 1.6 : 0)));

      if (drawBorders) {
        ctx.strokeStyle = isHov ? '#fef08a' : st.stroke;
        ctx.lineWidth = isHov ? 2 : 1;
        ctx.strokeRect(px + 0.8, py + 0.8, Math.max(1.5, pw - 1.6), Math.max(1.5, ph - 1.6));
      }

      if (drawIcons && e.icon && (e.w >= 2 || e.h >= 2 || scale >= 26)) {
        let img = imgCacheRef.current.get(e.icon);
        if (!img) {
          img = new Image();
          img.src = e.icon;
          img.onload = () => draw();
          imgCacheRef.current.set(e.icon, img);
        }
        if (img.complete && img.naturalWidth > 0) {
          const pad = Math.min(pw, ph) * 0.12;
          ctx.drawImage(img, px + pad, py + pad, pw - pad * 2, ph - pad * 2);
          continue;
        }
      }

      const dir = e.dir ?? e.direction ?? 0;
      if (drawSymbols && (e.kind === 'belt' || e.kind === 'belt-in' || e.kind === 'belt-out' || e.kind === 'inserter' || e.kind === 'underground')) {
        const arrow = DIR_ARROW[dir];
        if (arrow) {
          ctx.fillStyle = e.kind === 'inserter' ? '#ede9fe' : '#fef3c7';
          ctx.font = `${Math.max(9, Math.min(14, Math.floor(Math.min(pw, ph) * 0.65)))}px monospace`;
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillText(arrow, px + pw / 2, py + ph / 2);
        }
      } else if (drawSymbols && e.kind === 'machine') {
        ctx.fillStyle = '#bae6fd';
        ctx.font = `${Math.max(8, Math.min(11, Math.floor(Math.min(pw, ph) * 0.24)))}px monospace`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText('ASM', px + pw / 2, py + ph / 2);
      } else if (drawSymbols && e.kind === 'beacon') {
        ctx.fillStyle = '#a5f3fc';
        ctx.font = `${Math.max(8, Math.min(11, Math.floor(Math.min(pw, ph) * 0.24)))}px monospace`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText('BCN', px + pw / 2, py + ph / 2);
      }
    }
  }, [entities, tiles, width, height, scale, offset, showGrid, showIcons, hovered]);

  React.useEffect(() => {
    draw();
  }, [draw]);

  return (
    <div className={`relative w-full rounded-md border border-[#232c3a] bg-[#0a0d12] overflow-hidden ${className}`} ref={wrapRef}>
      {/* Floating compact toolbar */}
      <div className="absolute top-2.5 right-2.5 z-10 flex items-center gap-1 rounded-md border border-[#2a3547] bg-[#12171f]/95 p-1">
        <Button variant="ghost" size="xs" onClick={() => setShowGrid((g) => !g)}>
          <Grid3X3 className={`w-3.5 h-3.5 ${showGrid ? 'text-amber-400' : 'text-[#6c7d94]'}`} />
        </Button>
        <Button variant="ghost" size="xs" onClick={() => setShowIcons((i) => !i)}>
          <ImageIcon className={`w-3.5 h-3.5 ${showIcons ? 'text-sky-400' : 'text-[#6c7d94]'}`} />
        </Button>
        <Button variant="ghost" size="xs" onClick={() => setScale((s) => Math.min(48, s * 1.25))}>
          <ZoomIn className="w-3.5 h-3.5" />
        </Button>
        <Button variant="ghost" size="xs" onClick={() => setScale((s) => Math.max(1.5, s / 1.25))}>
          <ZoomOut className="w-3.5 h-3.5" />
        </Button>
        <Button variant="ghost" size="xs" onClick={fitView}>
          <Maximize2 className="w-3.5 h-3.5" />
        </Button>
      </div>

      <canvas
        ref={canvasRef}
        className="w-full h-full cursor-grab active:cursor-grabbing block"
        onMouseDown={(e) => {
          dragRef.current = { active: true, sx: e.clientX, sy: e.clientY, ox: offset.x, oy: offset.y };
        }}
        onMouseUp={() => { dragRef.current.active = false; }}
        onMouseLeave={() => { dragRef.current.active = false; setHovered(null); }}
        onMouseMove={(e) => {
          const rect = e.currentTarget.getBoundingClientRect();
          const mx = e.clientX - rect.left;
          const my = e.clientY - rect.top;
          setMousePos({ x: mx, y: my });
          if (dragRef.current.active) {
            setOffset({
              x: dragRef.current.ox + (e.clientX - dragRef.current.sx),
              y: dragRef.current.oy + (e.clientY - dragRef.current.sy),
            });
            return;
          }
          const tx = (mx - offset.x) / scale;
          const ty = (my - offset.y) / scale;
          let found: CanvasPreviewEntity | null = null;
          for (let i = entities.length - 1; i >= 0; i--) {
            const ent = entities[i];
            if (tx >= ent.x && tx <= ent.x + ent.w && ty >= ent.y && ty <= ent.y + ent.h) {
              found = ent;
              break;
            }
          }
          setHovered(found);
        }}
        onWheel={(e) => {
          e.preventDefault();
          const rect = e.currentTarget.getBoundingClientRect();
          const mx = e.clientX - rect.left;
          const my = e.clientY - rect.top;
          const factor = e.deltaY < 0 ? 1.15 : 1 / 1.15;
          const nextScale = Math.max(1.5, Math.min(48, scale * factor));
          setOffset({
            x: mx - ((mx - offset.x) / scale) * nextScale,
            y: my - ((my - offset.y) / scale) * nextScale,
          });
          setScale(nextScale);
        }}
      />

      {hovered && (
        <div
          className="pointer-events-none absolute z-20 rounded-md border border-[#3a4a62] bg-[#12171f]/95 px-2.5 py-1.5 text-[11px] shadow-xl"
          style={{ left: Math.min(mousePos.x + 14, (wrapRef.current?.clientWidth || 600) - 210), top: Math.max(8, mousePos.y + 14) }}
        >
          <div className="font-semibold text-[#edf2f7] font-mono-tech">{hovered.name}</div>
          <div className="text-[#8c9bb0] font-mono-tech">
            {hovered.w}×{hovered.h}{hovered.recipe ? ` · ${hovered.recipe}` : ''}
          </div>
        </div>
      )}

      <div className="absolute bottom-2 left-2.5 text-[10px] font-mono-tech text-[#64748b] pointer-events-none">
        {width}×{height} · {entities.length} об. · {Math.round(scale)}px/тайл
      </div>
    </div>
  );
}
