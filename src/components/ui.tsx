import React from 'react';

export function Card({ children, className = '' }: { children: React.ReactNode; className?: string }) {
  return (
    <div className={`rounded-lg border border-[#232c3a] bg-[#12171f] ${className}`}>
      {children}
    </div>
  );
}

export function ModBadge({ mod }: { mod: string }) {
  const isVanilla = mod === 'base' || mod === 'vanilla';
  const cls = isVanilla
    ? 'bg-slate-500/12 text-slate-300 border-slate-600/40'
    : mod === 'Krastorio2'
      ? 'bg-emerald-500/12 text-emerald-300 border-emerald-500/35'
      : mod === 'FluidMustFlow'
        ? 'bg-sky-500/12 text-sky-300 border-sky-500/35'
        : 'bg-amber-500/12 text-amber-300 border-amber-500/35';
  return (
    <span className={`inline-flex items-center px-1.5 py-0.5 rounded text-[10px] font-mono-tech border leading-none ${cls}`}>
      {isVanilla ? 'vanilla' : mod}
    </span>
  );
}

export function TypeBadge({ type }: { type: string }) {
  const colors: Record<string, string> = {
    item: 'text-amber-300 bg-amber-500/10 border-amber-500/25',
    recipe: 'text-orange-300 bg-orange-500/10 border-orange-500/25',
    technology: 'text-violet-300 bg-violet-500/10 border-violet-500/25',
    building: 'text-emerald-300 bg-emerald-500/10 border-emerald-500/25',
    fluid: 'text-sky-300 bg-sky-500/10 border-sky-500/25',
    mod: 'text-slate-300 bg-slate-500/12 border-slate-500/30',
  };
  return (
    <span className={`inline-flex items-center px-1.5 py-0.5 rounded text-[10px] uppercase tracking-wider font-mono-tech border leading-none ${colors[type] || colors.item}`}>
      {type}
    </span>
  );
}

export function Button({
  children,
  onClick,
  variant = 'secondary',
  size = 'sm',
  disabled = false,
  className = '',
  type = 'button',
}: {
  children: React.ReactNode;
  onClick?: () => void;
  variant?: 'primary' | 'secondary' | 'ghost' | 'danger';
  size?: 'xs' | 'sm' | 'md';
  disabled?: boolean;
  className?: string;
  type?: 'button' | 'submit';
}) {
  const styles = {
    primary: 'bg-[#e59a24] hover:bg-[#f0ad42] text-[#0d1117] font-semibold border-transparent',
    secondary: 'bg-[#1a222d] hover:bg-[#232e3d] text-[#e6edf5] border-[#2c384a]',
    ghost: 'bg-transparent hover:bg-[#1a222d] text-[#9fb0c7] border-transparent',
    danger: 'bg-rose-500/15 hover:bg-rose-500/25 text-rose-300 border-rose-500/35',
  };
  const sizes = {
    xs: 'px-2 py-1 text-[11px] gap-1',
    sm: 'px-3 py-1.5 text-[12px] gap-1.5',
    md: 'px-4 py-2 text-[13px] gap-2',
  };
  return (
    <button
      type={type}
      disabled={disabled}
      onClick={onClick}
      className={`inline-flex items-center justify-center rounded-md border transition-colors cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed ${styles[variant]} ${sizes[size]} ${className}`}
    >
      {children}
    </button>
  );
}

export function SectionHeader({
  title,
  subtitle,
  actions,
}: {
  title: string;
  subtitle?: string;
  actions?: React.ReactNode;
}) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
      <div>
        <h1 className="text-[18px] font-semibold tracking-tight text-[#edf2f7]">{title}</h1>
        {subtitle && <p className="text-[12.5px] text-[#8c9bb0] mt-0.5">{subtitle}</p>}
      </div>
      {actions && <div className="flex items-center gap-2">{actions}</div>}
    </div>
  );
}

export function StatTile({
  label,
  value,
  hint,
  accent = 'amber',
}: {
  label: string;
  value: string | number;
  hint?: string;
  accent?: 'amber' | 'cyan' | 'emerald' | 'violet' | 'slate';
}) {
  const bar = {
    amber: 'bg-amber-400',
    cyan: 'bg-sky-400',
    emerald: 'bg-emerald-400',
    violet: 'bg-violet-400',
    slate: 'bg-slate-400',
  }[accent];
  return (
    <div className="rounded-lg border border-[#232c3a] bg-[#12171f] p-3.5 relative overflow-hidden">
      <div className={`absolute top-0 left-0 w-full h-[2px] ${bar} opacity-70`} />
      <div className="text-[11px] uppercase tracking-wider text-[#7f8fa6]">{label}</div>
      <div className="mt-1 text-[22px] font-semibold font-mono-tech text-[#f0f4f8] leading-tight">
        {value}
      </div>
      {hint && <div className="mt-1 text-[11px] text-[#66758a]">{hint}</div>}
    </div>
  );
}
