import { useId } from 'react';
import { formatFrostXp } from '../../lib/frostPass';

interface FrostPassSettingsCardProps {
  level: number;
  totalXp: number;
  onClick: () => void;
}

const SNOW_FLAKES = [
  { x: 533, size: 29, toX: 25, dur: '7s', begin: '-8s' },
  { x: 69, size: 31, toX: 25, dur: '8s', begin: '-3s' },
  { x: 116, size: 32, toX: 25, dur: '6s', begin: '-1s' },
  { x: 771, size: 25, toX: 25, dur: '6s', begin: '-6s' },
  { x: 218, size: 27, toX: 25, dur: '6s', begin: '0s' },
  { x: 453, size: 24, toX: 25, dur: '7s', begin: '-2s' },
  { x: 807, size: 20, toX: 25, dur: '5s', begin: '-2s' },
  { x: 921, size: 20, toX: 25, dur: '6s', begin: '0s' },
  { x: 20, size: 21, toX: 25, dur: '6s', begin: '-2s' },
  { x: 350, size: 22, toX: 25, dur: '7s', begin: '-3s' },
  { x: 429, size: 20, toX: 25, dur: '10s', begin: '-3s' },
  { x: 794, size: 22, toX: 25, dur: '5s', begin: '-5s' },
  { x: 859, size: 20, toX: 25, dur: '6s', begin: '-4s' },
  { x: 143, size: 23, toX: 25, dur: '7s', begin: '-9s' },
  { x: 16, size: 27, toX: 25, dur: '10s', begin: '-5s' },
  { x: 145, size: 22, toX: 25, dur: '7s', begin: '-4s' },
  { x: 994, size: 29, toX: 25, dur: '7s', begin: '-2s' },
  { x: 995, size: 25, toX: 25, dur: '10s', begin: '-2s' },
];

export function FrostPassSettingsCard({
  level,
  totalXp,
  onClick,
}: FrostPassSettingsCardProps) {
  const uid = useId().replace(/:/g, '');
  const bgGradId = `${uid}-w`;
  const cardGradId = `${uid}-c`;
  const glowFilterId = `${uid}-f`;
  const shadowFilterId = `${uid}-s`;
  const armId = `${uid}-a`;

  const statusText = `Lv. ${level} · ${formatFrostXp(totalXp)} XP`;

  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={`Buka Frost Pass (${statusText})`}
      className="w-full block p-0 border-0 bg-transparent rounded-2xl overflow-hidden cursor-pointer mb-2 active:scale-[0.99] transition-transform duration-100 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#105c92]"
    >
      <svg
        viewBox="0 0 1080 301"
        xmlns="http://www.w3.org/2000/svg"
        className="block w-full h-auto"
        role="img"
        aria-hidden="true"
      >
        <defs>
          <linearGradient id={bgGradId} x2="1" y2="1">
            <stop stopColor="#fff" />
            <stop offset="1" stopColor="#e3f3ff" />
          </linearGradient>
          <filter id={glowFilterId} x="-40%" y="-40%" width="180%" height="180%">
            <feDropShadow stdDeviation="7" floodColor="#4dbdff" floodOpacity=".8" />
          </filter>
          <linearGradient id={cardGradId}>
            <stop stopColor="#f8fcff" />
            <stop offset=".5" stopColor="#e8f5fe" />
            <stop offset="1" stopColor="#d9eefd" />
          </linearGradient>
          <filter id={shadowFilterId} x="-10%" y="-20%" width="120%" height="150%">
            <feDropShadow dy="3" stdDeviation="3" floodColor="#1d5a80" floodOpacity=".12" />
          </filter>
        </defs>

        {/* Winter backdrop & snow drifts */}
        <path fill={`url(#${bgGradId})`} d="M0 0H1080V301H0z" />
        <path fill="#e2f2fd" d="M0 270Q180 225 400 272T760 265T1080 250V301H0Z" />
        <path fill="#fff" d="M0 288Q220 260 450 290T1080 278V301H0Z" />

        {/* Main Frost Pass card */}
        <rect
          x="46"
          y="59"
          width="973"
          height="193"
          rx="45"
          fill={`url(#${cardGradId})`}
          stroke="#c4e4f6"
          strokeWidth="2.5"
          filter={`url(#${shadowFilterId})`}
        />

        {/* Glowing snowflake icon box */}
        <rect
          x="93"
          y="100"
          width="111"
          height="110"
          rx="33"
          fill="#e4f5ff"
          stroke="#fff"
          strokeWidth="4"
          filter={`url(#${glowFilterId})`}
        />
        <g
          transform="translate(149 155)"
          stroke="#105c92"
          strokeWidth="5"
          strokeLinecap="round"
          fill="none"
        >
          <g id={armId}>
            <path d="M7 0H23M15 0l7-8M15 0l7 8" />
          </g>
          <use href={`#${armId}`} transform="rotate(60)" />
          <use href={`#${armId}`} transform="rotate(120)" />
          <use href={`#${armId}`} transform="rotate(180)" />
          <use href={`#${armId}`} transform="rotate(240)" />
          <use href={`#${armId}`} transform="rotate(300)" />
          <path d="M7 0 3.5 6h-7L-7 0l3.5-6h7z" />
        </g>

        {/* Stroked Frost Pass title */}
        <text
          x="244"
          y="172"
          textLength="210"
          fill="#fff"
          stroke="#174a73"
          strokeWidth="9"
          strokeLinejoin="round"
          style={{
            paintOrder: 'stroke',
            font: "700 46px 'Plus Jakarta Sans', sans-serif",
            letterSpacing: '-1px',
          }}
        >
          Frost Pass
        </text>

        {/* Dynamic Level & XP readout */}
        <text
          x="904"
          y="167"
          textAnchor="end"
          fill="#27516f"
          style={{
            font: "700 36px 'JetBrains Mono', monospace",
          }}
        >
          {statusText}
        </text>

        {/* Chevron arrow */}
        <path
          d="m939 141 14 14-14 15"
          fill="none"
          stroke="#105c92"
          strokeWidth="5.5"
          strokeLinecap="round"
          strokeLinejoin="round"
        />

        {/* Icicles beneath card */}
        <path
          fill="#d3efff"
          stroke="#85c0ea"
          strokeWidth="1.5"
          d="M95 250H970L955 254 946 279 937 254 820 255 812 270 804 255 640 254 630 287 620 254 450 255 442 268 434 255 290 254 280 282 270 254 160 255 152 271 144 254Z"
        />

        {/* Snow cap on top edge */}
        <path
          fill="#fff"
          stroke="#b9dcf5"
          strokeWidth="2"
          d="M58 82Q62 52 105 52Q180 32 290 52Q370 64 460 48Q560 36 660 55Q740 65 830 48Q920 36 975 55Q1010 58 1012 84Q985 66 955 70Q942 100 925 70Q820 60 750 72Q725 93 700 71Q560 62 430 73Q405 106 380 72Q270 60 180 72Q160 96 140 72Q90 62 58 82Z"
        />

        {/* Animated falling snowflakes */}
        <g pointerEvents="none" aria-hidden="true">
          {SNOW_FLAKES.map((flake, idx) => (
            <text
              key={idx}
              x={flake.x}
              y="0"
              fontSize={flake.size}
              fill="#8cc8f0"
              opacity=".8"
            >
              ❄
              <animateTransform
                attributeName="transform"
                type="translate"
                from="0 -30"
                to={`${flake.toX} 340`}
                dur={flake.dur}
                begin={flake.begin}
                repeatCount="indefinite"
              />
            </text>
          ))}
        </g>
      </svg>
    </button>
  );
}
