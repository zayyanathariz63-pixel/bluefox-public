import { useEffect, useId, useState } from 'react';
import { motion } from 'motion/react';

export function useIsWinterStyle(): boolean {
  const [isWinter, setIsWinter] = useState<boolean>(() => {
    if (typeof document === 'undefined') return false;
    return document.documentElement.getAttribute('data-app-style') === 'winter_2026_bluefox';
  });

  useEffect(() => {
    const sync = () => {
      setIsWinter(document.documentElement.getAttribute('data-app-style') === 'winter_2026_bluefox');
    };
    sync();
    window.addEventListener('tmpa_app_style_changed', sync);
    window.addEventListener('storage', sync);
    return () => {
      window.removeEventListener('tmpa_app_style_changed', sync);
      window.removeEventListener('storage', sync);
    };
  }, []);

  return isWinter;
}

export function splitWinterToastText(message: string, secondary?: string): [string, string] {
  if (typeof secondary === 'string') {
    return [message.trim(), secondary.trim()];
  }
  const text = (message || '').trim();
  if (!text) return ['', ''];

  // Preserve exact two-line format for model switch notices
  const idModelMatch = text.match(/^(Beralih ke model)\s+(.+)$/i);
  if (idModelMatch) {
    return [idModelMatch[1], idModelMatch[2]];
  }
  const enModelMatch = text.match(/^(Switched to)\s+(.+)$/i);
  if (enModelMatch) {
    return [enModelMatch[1], enModelMatch[2]];
  }

  // Respect explicit line break if provided
  const newlineIdx = text.indexOf('\n');
  if (newlineIdx !== -1) {
    return [text.slice(0, newlineIdx).trim(), text.slice(newlineIdx + 1).trim()];
  }

  // Short text fits comfortably on one centered line or upper line
  if (text.length <= 20) {
    return [text, ''];
  }

  // Split near the middle on a word boundary for balanced two-line display
  const words = text.split(/\s+/);
  if (words.length <= 1) {
    return [text, ''];
  }
  const target = Math.ceil(text.length / 2);
  let line1 = '';
  let bestIdx = 1;
  let bestDiff = Infinity;

  for (let i = 0; i < words.length - 1; i++) {
    line1 = line1 ? `${line1} ${words[i]}` : words[i];
    const diff = Math.abs(line1.length - target);
    if (diff < bestDiff) {
      bestDiff = diff;
      bestIdx = i + 1;
    }
  }

  return [words.slice(0, bestIdx).join(' '), words.slice(bestIdx).join(' ')];
}

function pickFontSize(line: string): number {
  const len = line.length;
  if (len <= 18) return 38;
  if (len <= 24) return 31;
  if (len <= 32) return 25;
  return 21;
}

interface WinterToastProps {
  message: string;
  secondary?: string;
  position?: 'top' | 'bottom';
  onClick?: () => void;
}

export function WinterToast({
  message,
  secondary,
  position = 'top',
  onClick,
}: WinterToastProps) {
  const uid = useId().replace(/:/g, '');
  const gradId = `${uid}-b`;
  const filterId = `${uid}-f`;
  const [line1, line2] = splitWinterToastText(message, secondary);
  const hasTwoLines = line2.length > 0;
  const maxLen = Math.max(line1.length, line2.length);
  const fontSize = pickFontSize(maxLen > 0 ? 'x'.repeat(maxLen) : '');

  const posClass =
    position === 'bottom'
      ? 'fixed bottom-6 left-1/2 -translate-x-1/2 z-[120]'
      : 'fixed top-5 left-1/2 -translate-x-1/2 z-[120]';

  const initialY = position === 'bottom' ? 14 : -14;

  return (
    <motion.div
      initial={{ opacity: 0, y: initialY, scale: 0.96 }}
      animate={{ opacity: 1, y: 0, scale: 1 }}
      exit={{ opacity: 0, y: initialY, scale: 0.96 }}
      transition={{ duration: 0.25, ease: 'easeOut' }}
      className={`${posClass} w-[min(92vw,340px)] select-none ${onClick ? 'cursor-pointer' : 'pointer-events-none'}`}
      onClick={onClick}
    >
      <svg
        role="status"
        aria-live="polite"
        viewBox="0 0 547 184"
        xmlns="http://www.w3.org/2000/svg"
        className="block w-full h-auto"
      >
        <defs>
          <linearGradient id={gradId} x2="1" y2="1">
            <stop stopColor="#fff" />
            <stop offset="1" stopColor="#cfeaff" />
          </linearGradient>
          <filter id={filterId} x="-30%" y="-30%" width="160%" height="160%">
            <feDropShadow stdDeviation="6" floodColor="#4dbdff" floodOpacity=".7" />
          </filter>
        </defs>

        <rect
          x="6"
          y="12"
          width="532"
          height="150"
          rx="48"
          fill={`url(#${gradId})`}
          stroke="#8fcdf5"
          strokeWidth="3"
          filter={`url(#${filterId})`}
        />

        {/* Icicles */}
        <path
          fill="#d3efff"
          stroke="#85c0ea"
          d="M55 161H490L478 165 471 179 464 165 340 165 333 178 326 165 190 166 182 180 174 165 80 165 73 177 66 165Z"
        />

        {/* Snow cap */}
        <path
          fill="#fff"
          stroke="#a9d5f2"
          strokeWidth="2"
          d="M20 32Q28 6 75 10Q140-2 210 13Q290 22 360 6Q430-2 480 11Q520 12 526 36Q505 22 485 26Q475 48 463 26Q390 18 320 27Q305 44 290 26Q200 18 120 27Q105 46 92 27Q48 20 20 32Z"
        />

        {/* Glowing checkmark circle */}
        <circle
          cx="70"
          cy="86"
          r="30"
          fill="#e4f5ff"
          stroke="#fff"
          strokeWidth="3"
          filter={`url(#${filterId})`}
        />
        <path
          d="m56 85 10 10 20-21"
          fill="none"
          stroke="#0e9f8a"
          strokeWidth="4.5"
          strokeLinecap="round"
          strokeLinejoin="round"
        />

        {hasTwoLines ? (
          <>
            <text
              x="121"
              y="78"
              fill="#0b3558"
              stroke="#fff"
              strokeWidth="7"
              strokeLinejoin="round"
              style={{
                paintOrder: 'stroke',
                font: `500 ${fontSize}px 'Plus Jakarta Sans', sans-serif`,
              }}
            >
              {line1}
            </text>
            <text
              x="121"
              y="130"
              fill="#0b3558"
              stroke="#fff"
              strokeWidth="7"
              strokeLinejoin="round"
              style={{
                paintOrder: 'stroke',
                font: `500 ${fontSize}px 'Plus Jakarta Sans', sans-serif`,
              }}
            >
              {line2}
            </text>
          </>
        ) : (
          <text
            x="121"
            y="100"
            fill="#0b3558"
            stroke="#fff"
            strokeWidth="7"
            strokeLinejoin="round"
            style={{
              paintOrder: 'stroke',
              font: `500 ${fontSize}px 'Plus Jakarta Sans', sans-serif`,
            }}
          >
            {line1}
          </text>
        )}
      </svg>
    </motion.div>
  );
}
