import { useState } from 'react';
import { DRAEVERSE_LOGO } from '../lib/assets';

export function BrandCrest({
  className = 'w-8 h-8',
  rounded = 'rounded-lg',
}: {
  className?: string;
  rounded?: string;
}) {
  return (
    <img
      src={DRAEVERSE_LOGO}
      alt="DRAEVERSE logo"
      className={`${className} ${rounded} object-cover object-center shrink-0 ring-1 ring-[#67E8B8]/35`}
    />
  );
}

export function SafeImage({
  src,
  alt,
  className = '',
  fallbackTitle,
}: {
  src?: string | null;
  alt: string;
  className?: string;
  fallbackTitle?: string;
}) {
  const [failed, setFailed] = useState(false);

  // Never render legacy AI-generated image paths
  const isLegacyAiPath = Boolean(src && src.startsWith('/src/assets/images/'));
  const initials = (fallbackTitle || alt || 'DV')
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((w) => w[0]?.toUpperCase() || '')
    .join('');

  if (!src || failed || isLegacyAiPath) {
    return (
      <div
        className={`relative overflow-hidden flex flex-col items-center justify-center bg-gradient-to-br from-[#103025] via-[#081913] to-[#040A08] text-[#67E8B8] border border-[#34705B]/45 ${className}`}
        role="img"
        aria-label={alt}
      >
        <svg
          className="pointer-events-none absolute inset-0 w-full h-full opacity-20"
          viewBox="0 0 100 100"
          preserveAspectRatio="xMidYMid slice"
          aria-hidden="true"
        >
          <polygon points="50,8 92,50 50,92 8,50" stroke="#D8B66E" strokeWidth="1" fill="none" />
          <circle cx="50" cy="50" r="28" stroke="#67E8B8" strokeWidth="0.8" fill="none" />
        </svg>
        <span className="relative z-10 font-display text-sm sm:text-base font-bold tracking-wider text-[#F2F7F5]">
          {initials || 'D'}
        </span>
      </div>
    );
  }

  return (
    <img
      src={src}
      alt={alt}
      referrerPolicy="no-referrer"
      onError={() => setFailed(true)}
      className={className}
    />
  );
}
