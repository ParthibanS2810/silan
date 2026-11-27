import { useEffect, useState } from 'react';
import BrandEmblem from './BrandEmblem.jsx';

/**
 * SILAN boot / suspense overlay: the spider mark hangs from a silk thread over
 * concentric web rings. Fades out over 450ms once data has landed.
 */
export default function SpiderLoader({ show, label = 'Weaving your workspace…' }) {
  const [mounted, setMounted] = useState(show);
  const [fading, setFading] = useState(false);

  useEffect(() => {
    if (show) {
      setMounted(true);
      setFading(false);
      return undefined;
    }
    setFading(true);
    const timer = setTimeout(() => setMounted(false), 460);
    return () => clearTimeout(timer);
  }, [show]);

  if (!mounted) return null;

  return (
    <div
      role="status"
      aria-live="polite"
      aria-busy={show}
      className={`fixed inset-0 z-[70] flex flex-col items-center justify-center bg-canvas transition-opacity duration-[450ms] ease-out ${
        fading ? 'pointer-events-none opacity-0' : 'opacity-100'
      }`}
    >
      <div className="relative flex h-44 w-44 flex-col items-center justify-end">
        {/* silk thread */}
        <span
          aria-hidden="true"
          className="absolute top-0 h-16 w-px bg-gradient-to-b from-line-strong to-ink/60"
        />
        {/* web rings */}
        <span aria-hidden="true" className="web-ring absolute top-8 size-24 rounded-full border border-line" />
        <span
          aria-hidden="true"
          className="web-ring absolute top-8 size-24 rounded-full border border-line"
          style={{ animationDelay: '0.9s' }}
        />
        <BrandEmblem className="relative size-14" />
      </div>

      <p className="mt-6 font-display text-[15px] font-semibold tracking-[-0.025em] text-ink">SILAN</p>
      <p className="mt-1 text-[11px] text-muted">{label}</p>
    </div>
  );
}
