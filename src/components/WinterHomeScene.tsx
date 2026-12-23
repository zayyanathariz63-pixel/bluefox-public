import { useMemo } from 'react';

interface Flake {
  id: number;
  size: number;
  left: number;
  opacity: number;
  duration: number;
  delay: number;
}

export function WinterHomeScene() {
  const flakes = useMemo<Flake[]>(() => {
    return Array.from({ length: 60 }, (_, i) => ({
      id: i,
      size: 2 + Math.random() * 5,
      left: Math.random() * 100,
      opacity: 0.5 + Math.random() / 2,
      duration: 6 + Math.random() * 9,
      delay: -(Math.random() * 15),
    }));
  }, []);

  return (
    <>
      {/* Winter sky, snowy pine forest & hills backdrop */}
      <svg
        className="winter-home-scene pointer-events-none select-none"
        viewBox="0 0 1080 2140"
        preserveAspectRatio="xMidYMax slice"
        aria-hidden="true"
      >
        <defs>
          <linearGradient id="winterSkyGrad" x2="0" y2="1">
            <stop stopColor="#6f92bd" />
            <stop offset="0.7" stopColor="#bdd0e5" />
          </linearGradient>
          <symbol id="winterPineTree" viewBox="-240 0 480 680" overflow="visible">
            <path fill="#4a372c" d="M-24 590h48v90h-48z" />
            <path
              fill="#1f4a46"
              d="M0 0L128 213 90 205 176 390 111 382 238 603H-238L-111 382-176 390-90 205-128 213Z"
            />
            <path
              fill="#fff"
              d="M0 0L88 147 43 127 0 162-37 124-89 148ZM-68 201L0 235 68 201 136 324 76 302 31 340-20 298-76 331-119 292ZM-111 382L-43 425 17 391 111 382 184 510 119 489 65 544 0 496-60 535-110 496H-164Z"
            />
          </symbol>
        </defs>

        <path fill="url(#winterSkyGrad)" d="M0 0h1080v2140H0z" />

        {/* Distant faded pine trees */}
        <use href="#winterPineTree" x="-90" y="1150" width="300" height="425" opacity="0.45" />
        <use href="#winterPineTree" x="125" y="1235" width="250" height="354.17" opacity="0.45" />
        <use href="#winterPineTree" x="280" y="1180" width="280" height="396.67" opacity="0.45" />
        <use href="#winterPineTree" x="475" y="1270" width="230" height="325.83" opacity="0.45" />
        <use href="#winterPineTree" x="605" y="1200" width="270" height="382.5" opacity="0.45" />
        <use href="#winterPineTree" x="780" y="1250" width="240" height="340" opacity="0.45" />
        <use href="#winterPineTree" x="885" y="1140" width="310" height="439.17" opacity="0.45" />

        {/* Mid snowy hills */}
        <path fill="#c4d7ec" d="M0 1560Q300 1520 620 1610T1080 1650V2140H0Z" />
        <path fill="#e3edf8" d="M0 1680Q330 1640 650 1760T1080 1770V2140H0Z" />

        {/* Foreground pine trees */}
        <use href="#winterPineTree" x="130" y="1420" width="250" height="354.17" opacity="1" />
        <use href="#winterPineTree" x="-140" y="1270" width="400" height="566.67" opacity="1" />
        <use href="#winterPineTree" x="730" y="1450" width="240" height="340" opacity="1" />
        <use href="#winterPineTree" x="820" y="1250" width="420" height="595" opacity="1" />

        {/* Foreground snow hill */}
        <path fill="#f8fbff" d="M0 1860Q280 1800 600 1890T1080 1880V2140H0Z" />
      </svg>

      {/* Falling snowflakes overlay */}
      <div className="winter-snow-layer pointer-events-none select-none" aria-hidden="true">
        {flakes.map((f) => (
          <span
            key={f.id}
            className="winter-flake"
            style={{
              width: `${f.size}px`,
              height: `${f.size}px`,
              left: `${f.left}%`,
              opacity: f.opacity,
              animationDuration: `${f.duration}s`,
              animationDelay: `${f.delay}s`,
            }}
          />
        ))}
      </div>
    </>
  );
}
