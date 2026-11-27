import { useId } from 'react';

/**
 * SILAN — Variation 3: angular geometric "spider-Tamil" mark.
 * A Pulli (dot) on a thread, radiating four angular limbs inside an abyssal
 * tile, stroked in one brushed titanium gradient — no warm hues.
 * Same geometry as client/public/favicon.svg.
 */
export default function BrandEmblem({ className = 'size-9' }) {
  const rawId = useId().replace(/[^a-zA-Z0-9_-]/g, '');
  const bgId = `v3Bg-${rawId}`;
  const threadId = `v3Thread-${rawId}`;

  return (
    <span className={`relative inline-flex shrink-0 items-center justify-center ${className}`}>
      <svg
        viewBox="0 0 128 128"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        className="relative size-full"
        aria-hidden="true"
      >
        <defs>
          <linearGradient id={bgId} x1="12" y1="8" x2="116" y2="120" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#11212D" />
            <stop offset="100%" stopColor="#06141B" />
          </linearGradient>
          <linearGradient id={threadId} x1="28" y1="26" x2="100" y2="102" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#CCD0CF" />
            <stop offset="50%" stopColor="#9BA8AB" />
            <stop offset="100%" stopColor="#4A5C6A" />
          </linearGradient>
        </defs>

        <rect
          x="4"
          y="4"
          width="120"
          height="120"
          rx="34"
          fill={`url(#${bgId})`}
          stroke="#CCD0CF" strokeOpacity="0.12"
          strokeWidth="2"
        />
        <circle
          cx="64"
          cy="67"
          r="38"
          stroke={`url(#${threadId})`}
          strokeOpacity="0.2"
          strokeWidth="2"
          strokeDasharray="4 6"
        />
        <circle cx="64" cy="27" r="5.5" fill="#CCD0CF" />
        <path d="M64 33V48" stroke={`url(#${threadId})`} strokeWidth="3.5" strokeLinecap="round" />
        <path
          d="M51 57L38 45V33"
          stroke={`url(#${threadId})`}
          strokeWidth="4.5"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        <path
          d="M77 57L90 45V33"
          stroke={`url(#${threadId})`}
          strokeWidth="4.5"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        <path d="M47 67H27" stroke={`url(#${threadId})`} strokeWidth="4.5" strokeLinecap="round" />
        <path d="M81 67H101" stroke={`url(#${threadId})`} strokeWidth="4.5" strokeLinecap="round" />
        <path
          d="M51 77L38 89V101"
          stroke={`url(#${threadId})`}
          strokeWidth="4.5"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        <path
          d="M77 77L90 89V101"
          stroke={`url(#${threadId})`}
          strokeWidth="4.5"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        <circle cx="64" cy="67" r="15" fill="#06141B" stroke={`url(#${threadId})`} strokeWidth="5" />
        <circle cx="64" cy="67" r="4.5" fill="#CCD0CF" />
      </svg>
    </span>
  );
}
