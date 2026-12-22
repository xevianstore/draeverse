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
      className={`${variant === 'gold' ? 'rpg-panel-gold' : 'rpg-panel'} rounded-3xl ${className}`}
    >
      {children}
    </div>
  );
}

export function RpgDivider({ label }: { label?: string }) {
  if (!label) {
    return <hr className="border-t border-[#E5F1EA] my-2" />;
  }
  return (
    <div className="flex items-center gap-3 my-2" aria-hidden="true">
      <div className="flex-1 h-px bg-[#E1EFE7]" />
      <span className="text-[11px] font-semibold text-[#5F776D] tracking-wide shrink-0">
        {label}
      </span>
      <div className="flex-1 h-px bg-[#E1EFE7]" />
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
  const palettes: Record<CrestKind, { bg: string; iconBg: string; iconColor: string; icon: typeof Crown }> = {
    emerald: {
      bg: 'from-[#E2F5EB] via-[#CEECDC] to-[#B7E2CC]',
      iconBg: 'bg-[#0F3D2E] text-white',
      iconColor: 'text-[#0F3D2E]',
      icon: Shield,
    },
    gold: {
      bg: 'from-[#EAF6EE] via-[#D6EFE0] to-[#BEE6CE]',
      iconBg: 'bg-[#22B976] text-white',
      iconColor: 'text-[#0F3D2E]',
      icon: Crown,
    },
    botanical: {
      bg: 'from-[#E4F7EE] via-[#CFEFDE] to-[#B0E4CA]',
      iconBg: 'bg-[#17684B] text-white',
      iconColor: 'text-[#0F3D2E]',
      icon: Sparkles,
    },
    music: {
      bg: 'from-[#E6F4F0] via-[#CEEAE3] to-[#B5DFD4]',
      iconBg: 'bg-[#0F3D2E] text-white',
      iconColor: 'text-[#0F3D2E]',
      icon: Music,
    },
    celestial: {
      bg: 'from-[#E5F2F1] via-[#CEE5E3] to-[#B9DAD6]',
      iconBg: 'bg-[#18524A] text-white',
      iconColor: 'text-[#0F3D2E]',
      icon: Star,
    },
    live: {
      bg: 'from-[#0F3D2E] via-[#155440] to-[#209B6A]',
      iconBg: 'bg-white/20 text-white backdrop-blur-sm',
      iconColor: 'text-white',
      icon: Radio,
    },
    short: {
      bg: 'from-[#0E392B] via-[#176147] to-[#27C27E]',
      iconBg: 'bg-white/20 text-white backdrop-blur-sm',
      iconColor: 'text-white',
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
      {/* Clean decorative soft circles */}
      <div
        className={`pointer-events-none absolute -top-10 -right-10 w-32 h-32 rounded-full ${
          isDarkBg ? 'bg-white/10' : 'bg-white/50'
        }`}
      />
      <div
        className={`pointer-events-none absolute -bottom-10 -left-10 w-28 h-28 rounded-full ${
          isDarkBg ? 'bg-[#3FE09A]/20' : 'bg-[#22B976]/15'
        }`}
      />

      <div
        className={`relative z-10 flex items-center justify-center rounded-2xl shadow-sm ${p.iconBg} ${
          compact ? 'w-11 h-11' : 'w-14 h-14 mb-3'
        }`}
      >
        <Icon className={compact ? 'w-5 h-5' : 'w-6 h-6'} />
      </div>

      {!compact && title && (
        <p
          className={`relative z-10 text-center text-sm sm:text-[15px] font-bold line-clamp-2 max-w-[92%] leading-snug ${
            isDarkBg ? 'text-white' : 'text-[#0E241C]'
          }`}
        >
          {title}
        </p>
      )}
      {!compact && subtitle && (
        <p
          className={`relative z-10 text-[11px] font-medium mt-1 text-center line-clamp-1 ${
            isDarkBg ? 'text-white/80' : 'text-[#4B685C]'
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
          <circle cx="32" cy="32" r={r} stroke="#E1EFE7" strokeWidth="5.5" fill="none" />
          <circle
            cx="32"
            cy="32"
            r={r}
            stroke="#22B976"
            strokeWidth="5.5"
            fill="none"
            strokeLinecap="round"
            strokeDasharray={circ}
            strokeDashoffset={dash}
          />
        </svg>
        <span className="absolute font-mono tabular-nums text-xs font-bold text-[#0F3D2E]">
          {clamped}%
        </span>
      </div>
      <div className="min-w-0">
        <p className="text-sm font-bold text-[#0E241C] truncate flex items-center gap-1.5">
          <Flame className="w-4 h-4 text-[#22B976] shrink-0" />
          {label}
        </p>
        <p className="text-xs text-[#5F776D] leading-snug mt-0.5">{sublabel}</p>
      </div>
    </div>
  );
}

export function RpgAmbientFx() {
  return null;
}
