import { useEffect, useRef } from 'react';
import { ArrowLeft } from 'lucide-react';
import { FrostMiniGameId } from '../../lib/frostPass';

export interface MiniGameComponentProps {
  onBack: () => void;
  onFinish: (score: number, won: boolean) => void;
  bestScore: number;
}

interface HtmlGameRunnerProps extends MiniGameComponentProps {
  src: string;
  title: string;
  expectedGameId: FrostMiniGameId;
  exitPosition?: 'top-left' | 'top-center' | 'top-right';
  bgColor?: string;
}

function HtmlIframeMiniGame({
  src,
  title,
  expectedGameId,
  exitPosition = 'top-left',
  bgColor = '#6f93bd',
  onBack,
  onFinish,
}: HtmlGameRunnerProps) {
  const iframeRef = useRef<HTMLIFrameElement>(null);
  const hasReportedRef = useRef(false);

  useEffect(() => {
    hasReportedRef.current = false;
  }, [src, expectedGameId]);

  useEffect(() => {
    const handleMessage = (event: MessageEvent) => {
      if (event.source !== iframeRef.current?.contentWindow) return;
      if (hasReportedRef.current) return;
      const data = event.data;
      if (!data || data.type !== 'FROST_GAME_RESULT') return;
      if (data.gameId !== expectedGameId) return;

      const rawScore = Number(data.score);
      const score = Number.isFinite(rawScore)
        ? Math.max(0, Math.min(100000, Math.round(rawScore)))
        : 0;
      const won = Boolean(data.won);
      hasReportedRef.current = true;
      onFinish(score, won);
    };

    window.addEventListener('message', handleMessage);
    return () => window.removeEventListener('message', handleMessage);
  }, [expectedGameId, onFinish]);

  const exitPosClass =
    exitPosition === 'top-center'
      ? 'top-2.5 left-1/2 -translate-x-1/2'
      : exitPosition === 'top-right'
        ? 'top-3 right-3'
        : 'top-3 left-3';

  return (
    <div
      className="fixed inset-0 z-[95] overflow-hidden select-none"
      style={{ backgroundColor: bgColor }}
    >
      <iframe
        ref={iframeRef}
        src={src}
        title={title}
        allow="fullscreen; autoplay"
        allowFullScreen
        className="w-full h-full border-0 block"
      />
      {/* Avoid backdrop-blur over live WebGL canvases to eliminate Android frame drops */}
      <button
        type="button"
        onClick={onBack}
        aria-label={`Keluar dari ${title}`}
        className={`fixed ${exitPosClass} z-[100] h-9 px-3 rounded-full bg-white/95 active:scale-[0.97] text-[#0b2545] border border-sky-200/80 shadow-sm text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer`}
      >
        <ArrowLeft size={15} strokeWidth={2.4} />
        <span>Kembali</span>
      </button>
    </div>
  );
}

export function SnowBallGame(props: MiniGameComponentProps) {
  return (
    <HtmlIframeMiniGame
      {...props}
      src="/games/snowball.html"
      title="Snow ball"
      expectedGameId="snowball"
      exitPosition="top-left"
      bgColor="#6f93bd"
    />
  );
}

export function GoSkiGame(props: MiniGameComponentProps) {
  return (
    <HtmlIframeMiniGame
      {...props}
      src="/games/goski.html"
      title="Go ski"
      expectedGameId="goski"
      exitPosition="top-center"
      bgColor="#9fb8d3"
    />
  );
}

export function SnowTowerGame(props: MiniGameComponentProps) {
  return (
    <HtmlIframeMiniGame
      {...props}
      src="/games/snowtower.html"
      title="Snow tower"
      expectedGameId="snowtower"
      exitPosition="top-right"
      bgColor="#7093bc"
    />
  );
}

export function FrostDashGame(props: MiniGameComponentProps) {
  return (
    <HtmlIframeMiniGame
      {...props}
      src="/games/frostdash.html"
      title="Frost dash"
      expectedGameId="frostdash"
      exitPosition="top-left"
      bgColor="#8ca9cb"
    />
  );
}

export function getMiniGameComponent(gameId: FrostMiniGameId) {
  switch (gameId) {
    case 'snowball':
      return SnowBallGame;
    case 'goski':
      return GoSkiGame;
    case 'snowtower':
      return SnowTowerGame;
    case 'frostdash':
      return FrostDashGame;
  }
}
