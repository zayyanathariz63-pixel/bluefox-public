import { useMemo } from 'react';

interface GlyphFlake {
  id: number;
  left: number;
  fontSize: number;
  opacity: number;
  duration: number;
  delay: number;
}

interface WinterOverlaySnowProps {
  showDrift?: boolean;
  count?: number;
}

export function WinterOverlaySnow({ showDrift = true, count = 24 }: WinterOverlaySnowProps) {
  const flakes = useMemo<GlyphFlake[]>(() => {
    return Array.from({ length: count }, (_, i) => ({
      id: i,
      left: (i * 100) / count + ((i * 37) % 10) * 0.3,
      fontSize: 10 + (i % 5) * 3.5,
      opacity: 0.45 + ((i * 19) % 10) * 0.045,
      duration: 6 + ((i * 23) % 8),
      delay: -((i * 13) % 12),
    }));
  }, [count]);

  return (
    <div
      className="pointer-events-none select-none absolute inset-0 overflow-hidden z-0"
      aria-hidden="true"
    >
      {showDrift && (
        <svg
          className="winter-overlay-drift"
          viewBox="0 0 1080 260"
          preserveAspectRatio="none"
        >
          <path
            fill="#d9efff"
            d="M0 150Q260 60 540 130T1080 90V260H0Z"
          />
          <path
            fill="#eef7ff"
            d="M0 190Q290 120 620 175T1080 140V260H0Z"
          />
          <path
            fill="#ffffff"
            opacity="0.9"
            d="M0 225Q320 175 680 215T1080 190V260H0Z"
          />
        </svg>
      )}
      {flakes.map((f) => (
        <span
          key={f.id}
          className="winter-flake-glyph"
          style={{
            left: `${f.left % 100}%`,
            fontSize: `${f.fontSize}px`,
            opacity: f.opacity,
            animationDuration: `${f.duration}s`,
            animationDelay: `${f.delay}s`,
          }}
        >
          ❄
        </span>
      ))}
    </div>
  );
}
