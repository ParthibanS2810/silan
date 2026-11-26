import { useId } from 'react';

/**
 * SILAN's mark: two interlocking rounded capsules — a paperclip crossed with an
 * orbit — stroked in a terracotta → amber → amethyst gradient. Drawn as one
 * crisp SVG at any size, no bitmap.
 */
export default function BrandEmblem({ className = 'size-9', glow = true }) {
  const rawId = useId().replace(/[^a-zA-Z0-9_-]/g, '');
  const gradientId = `silan-emblem-${rawId}`;

  return (
    <span className={`relative inline-flex shrink-0 items-center justify-center ${className}`}>
      {glow ? (
        <span
          aria-hidden="true"
          className="absolute inset-0 rounded-full bg-[radial-gradient(circle_at_32%_22%,rgba(224,122,95,0.38),transparent_62%),radial-gradient(circle_at_74%_82%,rgba(139,92,246,0.32),transparent_60%)] blur-md"
        />
      ) : null}

      <svg viewBox="0 0 32 32" fill="none" className="relative size-full" aria-hidden="true">
        <defs>
          <linearGradient
            id={gradientId}
            x1="5"
            y1="3"
            x2="27"
            y2="29"
            gradientUnits="userSpaceOnUse"
          >
            <stop stopColor="#F0A184" />
            <stop offset="0.42" stopColor="#E07A5F" />
            <stop offset="0.7" stopColor="#F59E0B" />
            <stop offset="1" stopColor="#8B5CF6" />
          </linearGradient>
        </defs>

        <rect
          x="9.4"
          y="3.4"
          width="13.2"
          height="25.2"
          rx="6.6"
          transform="rotate(-26 16 16)"
          stroke={`url(#${gradientId})`}
          strokeWidth="2.1"
          strokeLinejoin="round"
        />
        <rect
          x="9.4"
          y="3.4"
          width="13.2"
          height="25.2"
          rx="6.6"
          transform="rotate(26 16 16)"
          stroke={`url(#${gradientId})`}
          strokeWidth="2.1"
          strokeLinejoin="round"
          opacity="0.85"
        />
        <circle cx="16" cy="16" r="2.1" fill={`url(#${gradientId})`} />
      </svg>
    </span>
  );
}
