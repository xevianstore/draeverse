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
      className={`${className} ${rounded} object-cover object-center shrink-0 ring-1 ring-[#0F3D2E]/10`}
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
        className={`relative overflow-hidden flex flex-col items-center justify-center bg-gradient-to-br from-[#E6F4EC] via-[#D6EFE2] to-[#C2E6D4] text-[#0F3D2E] border border-[#CDE6D8] ${className}`}
        role="img"
        aria-label={alt}
      >
        <div
          className="pointer-events-none absolute -top-6 -right-6 w-20 h-20 rounded-full bg-white/40"
          aria-hidden="true"
        />
        <div
          className="pointer-events-none absolute -bottom-8 -left-6 w-24 h-24 rounded-full bg-[#22B976]/15"
          aria-hidden="true"
        />
        <span className="relative z-10 text-sm sm:text-base font-bold tracking-tight text-[#0F3D2E]">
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
