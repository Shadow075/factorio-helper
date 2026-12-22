import React from 'react';
import { ZoomIn, ZoomOut, Maximize2, AlertTriangle } from 'lucide-react';
import type { EntityType, Lang, ProductionGraph as GraphData } from '../types/knowledge';
import { pickName } from '../i18n';

interface PositionedNode {
  id: string;
  x: number;
  y: number;
  w: number;
  h: number;
  data: GraphData['nodes'][number];
}

export function ProductionGraph({
  graph,
  lang,
  highlightMod,
  onNodeClick,
}: {
  graph: GraphData;
  lang: Lang;
  highlightMod: string;
  onNodeClick: (type: EntityType, id: string) => void;
}) {
  const [zoom, setZoom] = React.useState(1);
  const [pan, setPan] = React.useState({ x: 30, y: 30 });
  const [dragging, setDragging] = React.useState(false);
  const dragStart = React.useRef({ x: 0, y: 0, px: 0, py: 0 });

  // Compute clean layered DAG layout grouped by depth
  const { layoutNodes, nodeMap, width, height } = React.useMemo(() => {
    const byDepth = new Map<number, GraphData['nodes']>();
    for (const n of graph.nodes) {
      const list = byDepth.get(n.depth) || [];
      list.push(n);
      byDepth.set(n.depth, list);
    }
    const maxDepth = Math.max(0, ...byDepth.keys());
    const colW = 240;
    const nodeW = 176;
    const nodeH = 52;
    const rowGap = 20;

    const nodes: PositionedNode[] = [];
    const map = new Map<string, PositionedNode>();
    let maxColH = 0;

    for (let d = 0; d <= maxDepth; d++) {
      const list = byDepth.get(d) || [];
      const colH = list.length * (nodeH + rowGap);
      if (colH > maxColH) maxColH = colH;
    }

    for (let d = 0; d <= maxDepth; d++) {
      const list = byDepth.get(d) || [];
      const colIdx = graph.direction === 'downstream' ? d : maxDepth - d;
      const totalH = list.length * (nodeH + rowGap) - rowGap;
      const startY = Math.max(40, (maxColH - totalH) / 2);

      list.forEach((n, idx) => {
        const pn: PositionedNode = {
          id: n.id,
          x: 40 + colIdx * colW,
          y: startY + idx * (nodeH + rowGap),
          w: nodeW,
          h: nodeH,
          data: n,
        };
        nodes.push(pn);
        map.set(n.id, pn);
      });
    }

    return {
      layoutNodes: nodes,
      nodeMap: map,
      width: (maxDepth + 1) * colW + 100,
      height: Math.max(380, maxColH + 100),
    };
  }, [graph]);

  const resetView = () => {
    setZoom(1);
    setPan({ x: 30, y: 30 });
  };

  return (
    <div className="relative h-[560px] w-full rounded-lg border border-[#232c3a] grid-canvas-bg overflow-hidden select-none">
      {/* Toolbar */}
      <div className="absolute top-3 right-3 z-10 flex items-center gap-1 rounded-md border border-[#2a3547] bg-[#12171f]/95 p-1">
        <button
          onClick={() => setZoom((z) => Math.min(2.2, Number((z + 0.15).toFixed(2))))}
          className="p-1.5 rounded hover:bg-[#1e2734] text-[#cbd5e1] cursor-pointer"
          title="Zoom in"
        >
          <ZoomIn className="w-3.5 h-3.5" />
        </button>
        <span className="px-1.5 text-[11px] font-mono-tech text-[#8c9bb0] min-w-[44px] text-center">
          {Math.round(zoom * 100)}%
        </span>
        <button
          onClick={() => setZoom((z) => Math.max(0.35, Number((z - 0.15).toFixed(2))))}
          className="p-1.5 rounded hover:bg-[#1e2734] text-[#cbd5e1] cursor-pointer"
          title="Zoom out"
        >
          <ZoomOut className="w-3.5 h-3.5" />
        </button>
        <button
          onClick={resetView}
          className="p-1.5 rounded hover:bg-[#1e2734] text-[#cbd5e1] cursor-pointer"
          title="Reset view"
        >
          <Maximize2 className="w-3.5 h-3.5" />
        </button>
      </div>

      {graph.cycles_detected.length > 0 && (
        <div className="absolute top-3 left-3 z-10 inline-flex items-center gap-1.5 px-2.5 py-1 rounded border border-amber-500/40 bg-amber-500/15 text-[11px] text-amber-200">
          <AlertTriangle className="w-3.5 h-3.5 text-amber-400" />
          Обнаружены циклы ({graph.cycles_detected.length}): построение безопасно остановлено
        </div>
      )}

      <svg
        className={`w-full h-full ${dragging ? 'cursor-grabbing' : 'cursor-grab'}`}
        onMouseDown={(e) => {
          setDragging(true);
          dragStart.current = { x: e.clientX, y: e.clientY, px: pan.x, py: pan.y };
        }}
        onMouseMove={(e) => {
          if (!dragging) return;
          setPan({
            x: dragStart.current.px + (e.clientX - dragStart.current.x),
            y: dragStart.current.py + (e.clientY - dragStart.current.y),
          });
        }}
        onMouseUp={() => setDragging(false)}
        onMouseLeave={() => setDragging(false)}
        onWheel={(e) => {
          e.preventDefault();
          const delta = e.deltaY < 0 ? 0.08 : -0.08;
          setZoom((z) => Math.max(0.35, Math.min(2.2, Number((z + delta).toFixed(2)))));
        }}
      >
        <defs>
          <marker id="arrow-amber" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse">
            <path d="M 0 1 L 10 5 L 0 9 z" fill="#e59a24" />
          </marker>
          <marker id="arrow-slate" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse">
            <path d="M 0 1 L 10 5 L 0 9 z" fill="#4f637e" />
          </marker>
        </defs>

        <g transform={`translate(${pan.x}, ${pan.y}) scale(${zoom})`}>
          {/* Edges */}
          {graph.edges.map((edge) => {
            const s = nodeMap.get(edge.source);
            const t = nodeMap.get(edge.target);
            if (!s || !t) return null;
            const x1 = s.x + s.w;
            const y1 = s.y + s.h / 2;
            const x2 = t.x;
            const y2 = t.y + t.h / 2;
            const mx = (x1 + x2) / 2;
            const path = `M ${x1} ${y1} C ${mx} ${y1}, ${mx} ${y2}, ${x2} ${y2}`;
            const isHighlighted = edge.is_cycle || t.id === graph.root_id || s.id === graph.root_id;
            return (
              <g key={edge.id}>
                <path
                  d={path}
                  fill="none"
                  stroke={edge.is_cycle ? '#f87171' : isHighlighted ? '#e59a24' : '#3a4c63'}
                  strokeWidth={isHighlighted ? 2 : 1.4}
                  strokeDasharray={edge.is_cycle ? '5 4' : undefined}
                  markerEnd={edge.is_cycle || isHighlighted ? 'url(#arrow-amber)' : 'url(#arrow-slate)'}
                  opacity={highlightMod && s.data.source_mod !== highlightMod && t.data.source_mod !== highlightMod ? 0.25 : 0.9}
                />
                <text
                  x={mx}
                  y={(y1 + y2) / 2 - 6}
                  textAnchor="middle"
                  className="text-[10px] font-mono-tech fill-[#8ea0b8]"
                >
                  {edge.label.length > 18 ? edge.label.slice(0, 18) + '…' : edge.label}
                </text>
              </g>
            );
          })}

          {/* Nodes */}
          {layoutNodes.map((n) => {
            const isRoot = n.id === graph.root_id;
            const isFluid = n.data.entity_type === 'fluid';
            const dimmed = highlightMod && n.data.source_mod !== highlightMod;
            const stroke = n.data.is_cycle
              ? '#f87171'
              : isRoot
                ? '#e59a24'
                : highlightMod && n.data.source_mod === highlightMod
                  ? '#34d399'
                  : isFluid
                    ? '#38bdf8'
                    : '#2d3b4f';

            return (
              <g
                key={n.id}
                transform={`translate(${n.x}, ${n.y})`}
                opacity={dimmed ? 0.3 : 1}
                className="cursor-pointer"
                onClick={(e) => {
                  e.stopPropagation();
                  onNodeClick(n.data.entity_type, n.id);
                }}
              >
                <rect
                  width={n.w}
                  height={n.h}
                  rx={7}
                  fill={isRoot ? '#1c1811' : '#131922'}
                  stroke={stroke}
                  strokeWidth={isRoot || (highlightMod && !dimmed) ? 2 : 1.2}
                />
                {n.data.icon ? (
                  <image href={n.data.icon} x={10} y={11} width={30} height={30} />
                ) : (
                  <rect x={10} y={11} width={30} height={30} rx={5} fill="#1d2633" stroke="#2d3a4d" />
                )}
                <text x={48} y={24} className="text-[11.5px] font-medium fill-[#ecf1f7]">
                  {pickName(n.data, lang).slice(0, 18)}
                </text>
                <text x={48} y={39} className="text-[9.5px] font-mono-tech fill-[#6e8099]">
                  {n.data.source_mod === 'base' ? 'vanilla' : n.data.source_mod}
                  {n.data.is_cycle ? ' · CYCLE' : ''}
                </text>
              </g>
            );
          })}
        </g>
      </svg>

      <div className="absolute bottom-2.5 left-3 text-[10.5px] font-mono-tech text-[#5e7087]">
        {graph.nodes.length} nodes · {graph.edges.length} edges · {Math.round(width)}×{Math.round(height)} canvas · Drag to pan · Scroll to zoom
      </div>
    </div>
  );
}
