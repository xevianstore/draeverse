import { ReactNode } from 'react';
import { Crown, Film, Flame, Music, Radio, Shield, Sparkles, Star } from 'lucide-react';

export function RpgCornerBrackets(_props: { variant?: 'emerald' | 'gold' }) {
  return null;
}

export function RpgPanel({
  children,
  className = '',
  variant = 'emerald',
}: {
  children: ReactNode;
  className?: string;
  variant?: 'emerald' | 'gold';
  corners?: boolean;
}) {
  return (
    <div
      className={`${variant === 'gold' ? 'rpg-panel-gold' : 'rpg-panel'} rounded-[24px] ${className}`}
    >
      {children}
    </div>
  );
}

export function RpgDivider({ label }: { label?: string }) {
  if (!label) {
    return <hr className="border-t border-black/8 my-2" />;
  }
  return (
    <div className="flex items-center gap-3 my-2" aria-hidden="true">
      <div className="flex-1 h-[0.5px] bg-black/8" />
      <span className="text-[12px] font-medium text-[#58665F] shrink-0">
        {label}
      </span>
      <div className="flex-1 h-[0.5px] bg-black/8" />
    </div>
  );
}

export type CrestKind = 'emerald' | 'gold' | 'botanical' | 'music' | 'celestial' | 'live' | 'short';

export function RpgArtCard({
  kind = 'emerald',
  title,
  subtitle,
  className = '',
  compact = false,
}: {
  kind?: CrestKind;
  title?: string;
  subtitle?: string;
  className?: string;
  compact?: boolean;
}) {
  const palettes: Record<
    CrestKind,
    { bg: string; iconBg: string; icon: typeof Crown }
  > = {
    emerald: {
      bg: 'from-[#E4F3EC] to-[#C8E7D8]',
      iconBg: 'bg-[#0F3D2E] text-white',
      icon: Shield,
    },
    gold: {
      bg: 'from-[#E9F6EF] to-[#CCEBD9]',
      iconBg: 'bg-[#18A96A] text-white',
      icon: Crown,
    },
    botanical: {
      bg: 'from-[#E4F4ED] to-[#C6E7D7]',
      iconBg: 'bg-[#156348] text-white',
      icon: Sparkles,
    },
    music: {
      bg: 'from-[#E6F1EF] to-[#C9E1DD]',
      iconBg: 'bg-[#0F3D2E] text-white',
      icon: Music,
    },
    celestial: {
      bg: 'from-[#E6EFF0] to-[#CBDCDD]',
      iconBg: 'bg-[#175149] text-white',
      icon: Star,
    },
    live: {
      bg: 'from-[#10261E] via-[#123D2F] to-[#1A6B4F]',
      iconBg: 'bg-white/20 text-white backdrop-blur-md',
      icon: Radio,
    },
    short: {
      bg: 'from-[#10261E] via-[#144736] to-[#1E8D60]',
      iconBg: 'bg-white/20 text-white backdrop-blur-md',
      icon: Film,
    },
  };

  const p = palettes[kind];
  const Icon = p.icon;
  const isDarkBg = kind === 'live' || kind === 'short';

  return (
    <div
      className={`relative overflow-hidden bg-gradient-to-br ${p.bg} flex flex-col items-center justify-center p-4 select-none ${className}`}
    >
      <div
        className={`relative z-10 flex items-center justify-center rounded-[14px] shadow-sm ${p.iconBg} ${
          compact ? 'w-11 h-11' : 'w-13 h-13 mb-2.5'
        }`}
      >
        <Icon className={compact ? 'w-5 h-5' : 'w-6 h-6'} />
      </div>

      {!compact && title && (
        <p
          className={`relative z-10 text-center text-[14px] font-semibold line-clamp-2 max-w-[92%] leading-snug tracking-tight ${
            isDarkBg ? 'text-white' : 'text-[#111815]'
          }`}
        >
          {title}
        </p>
      )}
      {!compact && subtitle && (
        <p
          className={`relative z-10 text-[12px] font-medium mt-0.5 text-center line-clamp-1 ${
            isDarkBg ? 'text-white/75' : 'text-[#55605B]'
          }`}
        >
          {subtitle}
        </p>
      )}
    </div>
  );
}

export function RpgProgressRing({
  percent,
  label,
  sublabel,
}: {
  percent: number;
  label: string;
  sublabel: string;
}) {
  const clamped = Math.max(0, Math.min(100, percent));
  const r = 26;
  const circ = 2 * Math.PI * r;
  const dash = circ - (clamped / 100) * circ;

  return (
    <div className="flex items-center gap-3.5">
      <div className="relative w-16 h-16 shrink-0 flex items-center justify-center">
        <svg className="w-16 h-16 -rotate-90" viewBox="0 0 64 64" aria-hidden="true">
          <circle cx="32" cy="32" r={r} stroke="rgba(118,118,128,0.14)" strokeWidth="5.5" fill="none" />
          <circle
            cx="32"
            cy="32"
            r={r}
            stroke="#18A96A"
            strokeWidth="5.5"
            fill="none"
            strokeLinecap="round"
            strokeDasharray={circ}
            strokeDashoffset={dash}
          />
        </svg>
        <span className="absolute font-mono tabular-nums text-xs font-semibold text-[#111815]">
          {clamped}%
        </span>
      </div>
      <div className="min-w-0">
        <p className="text-sm font-semibold text-[#111815] truncate flex items-center gap-1.5">
          <Flame className="w-4 h-4 text-[#18A96A] shrink-0" />
          {label}
        </p>
        <p className="text-xs text-[#636B67] leading-snug mt-0.5">{sublabel}</p>
      </div>
    </div>
  );
}

export function RpgAmbientFx() {
  return null;
}
