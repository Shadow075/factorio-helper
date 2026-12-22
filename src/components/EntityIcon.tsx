import React from 'react';
import { Package, FlaskConical, Cpu, Factory, Droplets, Puzzle } from 'lucide-react';
import type { EntityType } from '../types/knowledge';

const TYPE_STYLE: Record<string, { bg: string; color: string; Icon: React.ComponentType<{ className?: string }> }> = {
  item: { bg: 'bg-amber-500/10 border-amber-500/25', color: 'text-amber-400', Icon: Package },
  recipe: { bg: 'bg-orange-500/10 border-orange-500/25', color: 'text-orange-400', Icon: FlaskConical },
  technology: { bg: 'bg-violet-500/10 border-violet-500/25', color: 'text-violet-400', Icon: Cpu },
  building: { bg: 'bg-emerald-500/10 border-emerald-500/25', color: 'text-emerald-400', Icon: Factory },
  fluid: { bg: 'bg-sky-500/10 border-sky-500/25', color: 'text-sky-400', Icon: Droplets },
  mod: { bg: 'bg-slate-500/15 border-slate-500/30', color: 'text-slate-300', Icon: Puzzle },
};

export function EntityIcon({
  icon,
  type = 'item',
  size = 28,
  alt = '',
  className = '',
}: {
  icon?: string | null;
  type?: EntityType | string;
  size?: number;
  alt?: string;
  className?: string;
}) {
  const [failed, setFailed] = React.useState(false);
  const style = TYPE_STYLE[type] || TYPE_STYLE.item;
  const Icon = style.Icon;

  if (icon && !failed && icon.startsWith('/')) {
    return (
      <div
        className={`shrink-0 flex items-center justify-center rounded border border-[#263142] bg-[#0e131b] p-0.5 ${className}`}
        style={{ width: size, height: size }}
      >
        <img
          src={icon}
          alt={alt}
          className="w-full h-full object-contain rendering-pixelated"
          onError={() => setFailed(true)}
          loading="lazy"
        />
      </div>
    );
  }

  return (
    <div
      className={`shrink-0 flex items-center justify-center rounded border ${style.bg} ${style.color} ${className}`}
      style={{ width: size, height: size }}
    >
      <Icon className="w-[56%] h-[56%]" />
    </div>
  );
}
