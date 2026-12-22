import React from 'react';
import {
  X, ZoomIn, ZoomOut, Maximize2, Grid3X3, Image as ImageIcon, Copy, Check, BookOpen,
} from 'lucide-react';
import { api } from '../api/client';
import { EntityIcon } from './EntityIcon';
import { Button } from './ui';

interface PreviewEntity {
  name: string;
  kind: string;
  x: number;
  y: number;
  w: number;
  h: number;
  cx: number;
  cy: number;
  dir: number;
  recipe: string | null;
  icon: string | null;
}

interface PreviewData {
  library_id: string;
  library_title: string;
  label: string;
  description: string;
  factorio_version: string;
  is_book: boolean;
  book_index: number;
  book_entries: Array<{ index: number; label: string; entity_count: number }>;
  width: number;
  height: number;
  entity_count: number;
  tile_count: number;
  top_entities: Array<{ name: string; count: number; icon: string | null }>;
  entities: PreviewEntity[];
  tiles: Array<{ name: string; x: number; y: number }>;
}

const KIND_STYLE: Record<string, { fill: string; stroke: string; label: string }> = {
  belt: { fill: 'rgba(245, 197, 66, 0.35)', stroke: '#e5b836', label: 'Ленты' },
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

export function BlueprintPreviewModal({
  libraryId,
  profileId,
  onClose,
}: {
  libraryId: string | null;
  profileId: string;
  onClose: () => void;
}) {
  const [data, setData] = React.useState<PreviewData | null>(null);
  const [bookIdx, setBookIdx] = React.useState(0);
  const [loading, setLoading] = React.useState(false);
  const [error, setError] = React.useState('');
  const [copied, setCopied] = React.useState(false);
  const [showGrid, setShowGrid] = React.useState(true);
  const [showIcons, setShowIcons] = React.useState(true);
  const [hovered, setHovered] = React.useState<PreviewEntity | null>(null);
  const [mousePos, setMousePos] = React.useState({ x: 0, y: 0 });

  // Camera state (tile -> pixels)
  const [scale, setScale] = React.useState(18);
  const [offset, setOffset] = React.useState({ x: 24, y: 24 });
  const dragRef = React.useRef<{ active: boolean; sx: number; sy: number; ox: number; oy: number }>({
    active: false, sx: 0, sy: 0, ox: 0, oy: 0,
  });
  const canvasRef = React.useRef<HTMLCanvasElement>(null);
  const wrapRef = React.useRef<HTMLDivElement>(null);
  const imgCacheRef = React.useRef<Map<string, HTMLImageElement>>(new Map());

  React.useEffect(() => {
    setBookIdx(0);
  }, [libraryId]);

  React.useEffect(() => {
    if (!libraryId) return;
    let cancelled = false;
    setLoading(true);
    setError('');
    api
      .blueprintLibraryPreview(libraryId, bookIdx, profileId)
      .then((res) => {
        if (!cancelled) {
          setData(res);
          // Preload icons
          for (const te of res.top_entities || []) {
            if (te.icon && !imgCacheRef.current.has(te.icon)) {
              const img = new Image();
              img.src = te.icon;
              img.onload = () => draw();
              imgCacheRef.current.set(te.icon, img);
            }
          }
        }
      })
      .catch((e) => {
        if (!cancelled) setError(e.message);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [libraryId, bookIdx, profileId]);

  const fitView = React.useCallback((preview?: PreviewData | null) => {
    const p = preview ?? data;
    const wrap = wrapRef.current;
    if (!p || !wrap) return;
    const cw = wrap.clientWidth;
    const ch = wrap.clientHeight;
    const pad = 40;
    const fitScale = Math.max(2, Math.min(44, Math.min((cw - pad * 2) / p.width, (ch - pad * 2) / p.height)));
    setScale(fitScale);
    setOffset({
      x: (cw - p.width * fitScale) / 2,
      y: (ch - p.height * fitScale) / 2,
    });
  }, [data]);

  React.useEffect(() => {
    if (data) {
      setTimeout(() => fitView(data), 30);
    }
  }, [data, fitView]);

  const draw = React.useCallback(() => {
    const canvas = canvasRef.current;
    const wrap = wrapRef.current;
    if (!canvas || !wrap || !data) return;

    const dpr = window.devicePixelRatio || 1;
    const cw = wrap.clientWidth;
    const ch = wrap.clientHeight;
    if (canvas.width !== Math.round(cw * dpr) || canvas.height !== Math.round(ch * dpr)) {
      canvas.width = Math.round(cw * dpr);
      canvas.height = Math.round(ch * dpr);
    }
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.fillStyle = '#0a0d12';
    ctx.fillRect(0, 0, cw, ch);

    // Subtle tile grid when zoomed in enough
    if (showGrid && scale >= 6) {
      ctx.strokeStyle = 'rgba(42, 53, 71, 0.45)';
      ctx.lineWidth = 1;
      const startX = Math.floor(offset.x % scale);
      const startY = Math.floor(offset.y % scale);
      ctx.beginPath();
      for (let x = startX; x < cw; x += scale) {
        ctx.moveTo(x + 0.5, 0);
        ctx.lineTo(x + 0.5, ch);
      }
      for (let y = startY; y < ch; y += scale) {
        ctx.moveTo(0, y + 0.5);
        ctx.lineTo(cw, y + 0.5);
      }
      ctx.stroke();
    }

    // Blueprint bounding box backdrop
    ctx.fillStyle = 'rgba(18, 24, 34, 0.65)';
    ctx.strokeStyle = 'rgba(229, 154, 36, 0.32)';
    ctx.lineWidth = 1;
    ctx.fillRect(offset.x, offset.y, data.width * scale, data.height * scale);
    ctx.strokeRect(offset.x, offset.y, data.width * scale, data.height * scale);

    // Tiles layer
    if (data.tiles.length > 0) {
      for (const t of data.tiles) {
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
    }

    // Entities layer
    const drawBorders = scale >= 5;
    const drawSymbols = scale >= 12;
    const drawEntityIcons = showIcons && scale >= 18;

    for (const e of data.entities) {
      const px = offset.x + e.x * scale;
      const py = offset.y + e.y * scale;
      const pw = e.w * scale;
      const ph = e.h * scale;
      if (px + pw < 0 || py + ph < 0 || px > cw || py > ch) continue;

      const st = KIND_STYLE[e.kind] || KIND_STYLE.other;
      const isHovered = hovered === e;

      ctx.fillStyle = isHovered ? 'rgba(229, 154, 36, 0.55)' : st.fill;
      ctx.fillRect(px + (drawBorders ? 0.8 : 0), py + (drawBorders ? 0.8 : 0), Math.max(1.5, pw - (drawBorders ? 1.6 : 0)), Math.max(1.5, ph - (drawBorders ? 1.6 : 0)));

      if (drawBorders) {
        ctx.strokeStyle = isHovered ? '#fef08a' : st.stroke;
        ctx.lineWidth = isHovered ? 2 : 1;
        ctx.strokeRect(px + 0.8, py + 0.8, Math.max(1.5, pw - 1.6), Math.max(1.5, ph - 1.6));
      }

      // Draw crisp icon when zoomed in on larger entities
      if (drawEntityIcons && e.icon && (e.w >= 2 || e.h >= 2 || scale >= 26)) {
        const img = imgCacheRef.current.get(e.icon);
        if (img && img.complete && img.naturalWidth > 0) {
          const pad = Math.min(pw, ph) * 0.12;
          ctx.drawImage(img, px + pad, py + pad, pw - pad * 2, ph - pad * 2);
          continue;
        }
      }

      // Directional glyphs for belts / inserters / splitters
      if (drawSymbols && (e.kind === 'belt' || e.kind === 'inserter' || e.kind === 'underground')) {
        const arrow = DIR_ARROW[e.dir];
        if (arrow) {
          ctx.fillStyle = e.kind === 'inserter' ? '#ede9fe' : '#fef3c7';
          ctx.font = `${Math.max(9, Math.min(14, Math.floor(Math.min(pw, ph) * 0.65)))}px monospace`;
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillText(arrow, px + pw / 2, py + ph / 2);
        }
      }
    }
  }, [data, scale, offset, showGrid, showIcons, hovered]);

  React.useEffect(() => {
    draw();
  }, [draw]);

  const handleMouseMove = (e: React.MouseEvent<HTMLCanvasElement>) => {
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
    if (!data) return;
    const tx = (mx - offset.x) / scale;
    const ty = (my - offset.y) / scale;
    // Hit test reverse order (top entities first)
    let found: PreviewEntity | null = null;
    for (let i = data.entities.length - 1; i >= 0; i--) {
      const ent = data.entities[i];
      if (tx >= ent.x && tx <= ent.x + ent.w && ty >= ent.y && ty <= ent.y + ent.h) {
        found = ent;
        break;
      }
    }
    setHovered(found);
  };

  const handleCopy = async () => {
    if (!libraryId) return;
    const full = await api.blueprintLibraryItem(libraryId);
    await navigator.clipboard.writeText(full.blueprint_string);
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  };

  if (!libraryId) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-[2px] p-4" onClick={onClose}>
      <div
        className="w-full max-w-[1260px] h-[88vh] rounded-xl border border-[#324054] bg-[#0f131a] shadow-2xl flex flex-col overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="px-4 py-3 border-b border-[#232c3a] flex items-center justify-between gap-3">
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <span className="text-[14.5px] font-semibold text-[#edf2f7] truncate">
                {data?.label || data?.library_title || 'Предпросмотр чертежа'}
              </span>
              {data && (
                <span className="px-1.5 py-0.5 rounded bg-[#18202c] border border-[#2a3547] text-[10.5px] font-mono-tech text-emerald-300">
                  v{data.factorio_version} · {data.width}×{data.height} · {data.entity_count} об.
                </span>
              )}
            </div>
            {data?.description && (
              <div className="text-[11px] text-[#7c8ca3] truncate mt-0.5">{data.description}</div>
            )}
          </div>
          <div className="flex items-center gap-1.5 shrink-0">
            <Button variant="secondary" size="xs" onClick={() => setShowGrid((g) => !g)}>
              <Grid3X3 className={`w-3.5 h-3.5 ${showGrid ? 'text-amber-400' : 'text-[#6c7d94]'}`} />
              Сетка
            </Button>
            <Button variant="secondary" size="xs" onClick={() => setShowIcons((i) => !i)}>
              <ImageIcon className={`w-3.5 h-3.5 ${showIcons ? 'text-sky-400' : 'text-[#6c7d94]'}`} />
              Иконки
            </Button>
            <Button variant="secondary" size="xs" onClick={() => setScale((s) => Math.min(48, s * 1.25))}>
              <ZoomIn className="w-3.5 h-3.5" />
            </Button>
            <Button variant="secondary" size="xs" onClick={() => setScale((s) => Math.max(1.5, s / 1.25))}>
              <ZoomOut className="w-3.5 h-3.5" />
            </Button>
            <Button variant="secondary" size="xs" onClick={() => fitView()}>
              <Maximize2 className="w-3.5 h-3.5" />
            </Button>
            <Button variant="primary" size="xs" onClick={handleCopy}>
              {copied ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
              {copied ? 'Ок' : 'Копировать'}
            </Button>
            <button onClick={onClose} className="p-1.5 rounded hover:bg-[#1e2734] text-[#8c9bb0] cursor-pointer">
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Body */}
        <div className="flex-1 flex min-h-0 overflow-hidden">
          {/* Book Entry Sidebar */}
          {data?.is_book && (
            <div className="w-[230px] shrink-0 border-r border-[#232c3a] bg-[#0c1016] overflow-y-auto p-2 space-y-1">
              <div className="px-2 py-1 text-[10px] uppercase tracking-wider text-[#6d7e95] flex items-center gap-1.5">
                <BookOpen className="w-3.5 h-3.5 text-amber-400" />
                В книге ({data.book_entries.length})
              </div>
              {data.book_entries.map((entry) => (
                <button
                  key={entry.index}
                  onClick={() => setBookIdx(entry.index)}
                  className={`w-full text-left px-2.5 py-1.5 rounded text-[11.5px] transition-colors cursor-pointer ${
                    entry.index === bookIdx
                      ? 'bg-[#e59a24]/15 text-[#f5b951] border border-[#e59a24]/35'
                      : 'text-[#9aa9be] hover:bg-[#18202c] border border-transparent'
                  }`}
                >
                  <div className="truncate font-medium">{entry.label}</div>
                  <div className="text-[10px] font-mono-tech text-[#64748b]">{entry.entity_count} об.</div>
                </button>
              ))}
            </div>
          )}

          {/* Interactive Canvas */}
          <div ref={wrapRef} className="flex-1 relative overflow-hidden bg-[#0a0d12]">
            {loading && (
              <div className="absolute inset-0 flex items-center justify-center text-[13px] font-mono-tech text-[#8c9bb0] z-10">
                Отрисовка чертежа...
              </div>
            )}
            {error && (
              <div className="absolute inset-0 flex items-center justify-center text-[13px] text-rose-300 z-10">
                {error}
              </div>
            )}
            <canvas
              ref={canvasRef}
              className="w-full h-full cursor-grab active:cursor-grabbing block"
              onMouseDown={(e) => {
                dragRef.current = { active: true, sx: e.clientX, sy: e.clientY, ox: offset.x, oy: offset.y };
              }}
              onMouseUp={() => {
                dragRef.current.active = false;
              }}
              onMouseLeave={() => {
                dragRef.current.active = false;
                setHovered(null);
              }}
              onMouseMove={handleMouseMove}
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

            {/* Hover Tooltip */}
            {hovered && (
              <div
                className="pointer-events-none absolute z-20 rounded-md border border-[#3a4a62] bg-[#12171f]/95 px-2.5 py-1.5 text-[11px] shadow-xl"
                style={{ left: Math.min(mousePos.x + 14, (wrapRef.current?.clientWidth || 600) - 210), top: Math.max(8, mousePos.y + 14) }}
              >
                <div className="font-semibold text-[#edf2f7] font-mono-tech">{hovered.name}</div>
                <div className="text-[#8c9bb0] font-mono-tech">
                  {hovered.w}×{hovered.h} · ({hovered.cx}, {hovered.cy})
                  {hovered.recipe ? ` · ${hovered.recipe}` : ''}
                </div>
              </div>
            )}
          </div>
        </div>

        {/* Footer: Top Entity Breakdown + Legend */}
        {data && (
          <div className="px-4 py-2.5 border-t border-[#232c3a] bg-[#0c1016] flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-1.5">
              {data.top_entities.slice(0, 8).map((te) => (
                <span key={te.name} className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded bg-[#141a23] border border-[#232c3a] text-[10.5px] font-mono-tech text-[#cbd5e1]">
                  <EntityIcon icon={te.icon} type="item" size={16} alt={te.name} />
                  {te.name}×{te.count}
                </span>
              ))}
            </div>
            <div className="text-[10.5px] font-mono-tech text-[#64748b]">
              Колесо — масштаб · Перетаскивание — панорамирование · {Math.round(scale * 10) / 10}px/тайл
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
