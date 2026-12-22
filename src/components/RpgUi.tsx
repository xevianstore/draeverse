import { ReactNode } from 'react';
import { Crown, Film, Flame, Music, Radio, Shield, Sparkles, Star } from 'lucide-react';

export function RpgCornerBrackets({ variant = 'emerald' }: { variant?: 'emerald' | 'gold' }) {
  const stroke = variant === 'gold' ? '#D8B66E' : '#67E8B8';
  return (
    <>
      <svg className="pointer-events-none absolute top-0 left-0 w-4 h-4 z-10" viewBox="0 0 18 18" fill="none" aria-hidden="true">
        <path d="M1 12V1H12" stroke={stroke} strokeWidth="1.5" strokeOpacity="0.8" />
        <path d="M4 4L6 2L8 4L6 6L4 4Z" fill={stroke} fillOpacity="0.7" />
      </svg>
      <svg className="pointer-events-none absolute top-0 right-0 w-4 h-4 z-10" viewBox="0 0 18 18" fill="none" aria-hidden="true">
        <path d="M17 12V1H6" stroke={stroke} strokeWidth="1.5" strokeOpacity="0.8" />
        <path d="M10 4L12 2L14 4L12 6L10 4Z" fill={stroke} fillOpacity="0.7" />
      </svg>
      <svg className="pointer-events-none absolute bottom-0 left-0 w-4 h-4 z-10" viewBox="0 0 18 18" fill="none" aria-hidden="true">
        <path d="M1 6V17H12" stroke={stroke} strokeWidth="1.5" strokeOpacity="0.8" />
        <path d="M4 14L6 12L8 14L6 16L4 14Z" fill={stroke} fillOpacity="0.7" />
      </svg>
      <svg className="pointer-events-none absolute bottom-0 right-0 w-4 h-4 z-10" viewBox="0 0 18 18" fill="none" aria-hidden="true">
        <path d="M17 6V17H6" stroke={stroke} strokeWidth="1.5" strokeOpacity="0.8" />
        <path d="M10 14L12 12L14 14L12 16L10 14Z" fill={stroke} fillOpacity="0.7" />
      </svg>
    </>
  );
}

export function RpgPanel({
  children,
  className = '',
  variant = 'emerald',
  corners = true,
}: {
  children: ReactNode;
  className?: string;
  variant?: 'emerald' | 'gold';
  corners?: boolean;
}) {
  return (
    <div
      className={`${variant === 'gold' ? 'rpg-panel-gold' : 'rpg-panel'} rounded-xl ${className}`}
    >
      {corners && <RpgCornerBrackets variant={variant} />}
      {children}
    </div>
  );
}

export function RpgDivider({ label }: { label?: string }) {
  return (
    <div className="flex items-center gap-3 my-2" aria-hidden="true">
      <div className="flex-1 h-px bg-gradient-to-r from-transparent via-[#D8B66E]/45 to-[#34705B]/70" />
      <div className="flex items-center gap-2 shrink-0">
        <span className="w-1.5 h-1.5 rotate-45 bg-[#D8B66E]/75" />
        {label && (
          <span className="font-display text-[11px] font-semibold tracking-[0.22em] text-[#D8B66E] uppercase">
            {label}
          </span>
        )}
        <span className="w-1.5 h-1.5 rotate-45 bg-[#D8B66E]/75" />
      </div>
      <div className="flex-1 h-px bg-gradient-to-l from-transparent via-[#D8B66E]/45 to-[#34705B]/70" />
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
  const palettes: Record<CrestKind, { bg: string; ring: string; glow: string; icon: typeof Crown }> = {
    emerald: {
      bg: 'from-[#0D2E23] via-[#071812] to-[#040B09]',
      ring: '#67E8B8',
      glow: 'rgba(103,232,184,0.22)',
      icon: Shield,
    },
    gold: {
      bg: 'from-[#2A2213] via-[#121610] to-[#050A08]',
      ring: '#D8B66E',
      glow: 'rgba(216,182,110,0.22)',
      icon: Crown,
    },
    botanical: {
      bg: 'from-[#0B3025] via-[#091D16] to-[#040A08]',
      ring: '#45D3A0',
      glow: 'rgba(69,211,160,0.2)',
      icon: Sparkles,
    },
    music: {
      bg: 'from-[#102E28] via-[#0B1B18] to-[#040A08]',
      ring: '#67E8B8',
      glow: 'rgba(103,232,184,0.18)',
      icon: Music,
    },
    celestial: {
      bg: 'from-[#12262C] via-[#0A1916] to-[#040908]',
      ring: '#D8B66E',
      glow: 'rgba(216,182,110,0.2)',
      icon: Star,
    },
    live: {
      bg: 'from-[#2A1418] via-[#111C18] to-[#050A08]',
      ring: '#67E8B8',
      glow: 'rgba(229,72,77,0.2)',
      icon: Radio,
    },
    short: {
      bg: 'from-[#0E2E24] via-[#0A1A15] to-[#040908]',
      ring: '#67E8B8',
      glow: 'rgba(56,198,147,0.24)',
      icon: Film,
    },
  };

  const p = palettes[kind];
  const Icon = p.icon;

  return (
    <div
      className={`relative overflow-hidden bg-gradient-to-br ${p.bg} flex flex-col items-center justify-center p-4 select-none ${className}`}
    >
      {/* Subtle geometric rune rings — pure SVG, zero AI photo */}
      <svg
        className="pointer-events-none absolute inset-0 w-full h-full opacity-[0.22]"
        viewBox="0 0 240 240"
        preserveAspectRatio="xMidYMid slice"
        aria-hidden="true"
      >
        <circle cx="120" cy="120" r="88" stroke={p.ring} strokeWidth="0.8" fill="none" strokeDasharray="4 6" />
        <circle cx="120" cy="120" r="64" stroke={p.ring} strokeWidth="0.8" fill="none" />
        <polygon points="120,24 204,120 120,216 36,120" stroke="#D8B66E" strokeWidth="0.7" fill="none" />
        <polygon points="120,48 180,120 120,192 60,120" stroke={p.ring} strokeWidth="0.6" fill="none" />
      </svg>

      {/* Center ambient glow */}
      <div
        className="pointer-events-none absolute w-32 h-32 rounded-full blur-2xl"
        style={{ background: p.glow }}
      />

      {/* Medallion Crest */}
      <div
        className={`relative z-10 flex items-center justify-center rounded-full border ${
          compact ? 'w-11 h-11' : 'w-14 h-14 mb-2.5'
        }`}
        style={{
          borderColor: `${p.ring}88`,
          background: 'radial-gradient(circle, rgba(16,38,30,0.95) 0%, rgba(4,10,8,0.95) 100%)',
          boxShadow: `0 0 20px ${p.glow}`,
        }}
      >
        <Icon className={compact ? 'w-5 h-5' : 'w-6 h-6'} style={{ color: p.ring }} />
      </div>

      {!compact && title && (
        <p className="relative z-10 font-display text-center text-sm sm:text-base font-semibold text-[#F2F7F5] line-clamp-2 max-w-[90%]">
          {title}
        </p>
      )}
      {!compact && subtitle && (
        <p className="relative z-10 text-[11px] text-[#D8B66E] mt-0.5 text-center tracking-wider uppercase line-clamp-1">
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
  const r = 28;
  const circ = 2 * Math.PI * r;
  const dash = circ - (clamped / 100) * circ;

  return (
    <div className="flex items-center gap-3.5">
      <div className="relative w-16 h-16 shrink-0 flex items-center justify-center">
        <svg className="w-16 h-16 -rotate-90" viewBox="0 0 68 68" aria-hidden="true">
          <circle cx="34" cy="34" r={r} stroke="rgba(52,112,91,0.35)" strokeWidth="5" fill="rgba(4,10,8,0.7)" />
          <circle
            cx="34"
            cy="34"
            r={r}
            stroke="url(#rpgGoldGrad)"
            strokeWidth="5"
            fill="none"
            strokeLinecap="round"
            strokeDasharray={circ}
            strokeDashoffset={dash}
          />
          <defs>
            <linearGradient id="rpgGoldGrad" x1="0" y1="0" x2="1" y2="1">
              <stop offset="0%" stopColor="#67E8B8" />
              <stop offset="100%" stopColor="#D8B66E" />
            </linearGradient>
          </defs>
        </svg>
        <span className="absolute font-mono tabular-nums text-xs font-semibold text-[#F2F7F5]">
          {clamped}%
        </span>
      </div>
      <div className="min-w-0">
        <p className="font-display text-sm font-semibold text-[#D8B66E] truncate flex items-center gap-1.5">
          <Flame className="w-3.5 h-3.5 shrink-0" />
          {label}
        </p>
        <p className="text-[11px] text-[#98AFA7] leading-snug mt-0.5">{sublabel}</p>
      </div>
    </div>
  );
}

const MOTES = [
  { left: '8%', top: '76%', drift: '18px', dur: '12s', delay: '0s', size: 3 },
  { left: '21%', top: '84%', drift: '-14px', dur: '15s', delay: '2s', size: 2 },
  { left: '34%', top: '72%', drift: '12px', dur: '11s', delay: '4s', size: 3 },
  { left: '49%', top: '88%', drift: '-16px', dur: '14s', delay: '1s', size: 2 },
  { left: '63%', top: '78%', drift: '20px', dur: '13s', delay: '3s', size: 3 },
  { left: '78%', top: '86%', drift: '-12px', dur: '16s', delay: '5s', size: 2 },
  { left: '91%', top: '74%', drift: '-18px', dur: '12s', delay: '1.5s', size: 3 },
  { left: '14%', top: '42%', drift: '16px', dur: '17s', delay: '3.5s', size: 2 },
  { left: '84%', top: '38%', drift: '-14px', dur: '14s', delay: '0.5s', size: 2 },
];

export function RpgAmbientFx() {
  return (
    <div className="pointer-events-none fixed inset-0 z-0 overflow-hidden" aria-hidden="true">
      {/* Subtle emerald mist matching the uploaded DRAEVERSE logo */}
      <div
        className="fx-mist-a absolute -top-32 -left-24 w-[520px] h-[520px] rounded-full blur-[120px]"
        style={{ background: 'radial-gradient(circle, rgba(24,138,98,0.28) 0%, rgba(4,10,8,0) 70%)' }}
      />
      <div
        className="fx-mist-b absolute top-1/3 -right-24 w-[560px] h-[560px] rounded-full blur-[130px]"
        style={{ background: 'radial-gradient(circle, rgba(18,108,78,0.24) 0%, rgba(4,10,8,0) 70%)' }}
      />
      <div
        className="absolute bottom-0 left-1/4 w-[620px] h-[280px] rounded-full blur-[110px]"
        style={{ background: 'radial-gradient(circle, rgba(216,182,110,0.08) 0%, rgba(4,10,8,0) 70%)' }}
      />

      {/* Delicate floating emerald/gold rune motes */}
      {MOTES.map((m, idx) => (
        <span
          key={idx}
          className="fx-mote absolute rounded-full"
          style={{
            left: m.left,
            top: m.top,
            width: m.size,
            height: m.size,
            backgroundColor: idx % 3 === 0 ? '#D8B66E' : '#67E8B8',
            boxShadow: idx % 3 === 0 ? '0 0 8px #D8B66E' : '0 0 8px #67E8B8',
            '--mote-drift': m.drift,
            '--mote-dur': m.dur,
            '--mote-delay': m.delay,
          } as React.CSSProperties}
        />
      ))}
    </div>
  );
}
