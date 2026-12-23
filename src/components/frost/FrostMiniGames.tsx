import React, { useEffect, useRef, useState, useCallback } from 'react';
import { ArrowLeft, Volume2, VolumeX, RotateCcw, Play } from 'lucide-react';
import { formatFrostXp, FrostMiniGameId, playFrostSound } from '../../lib/frostPass';

export interface MiniGameComponentProps {
  onBack: () => void;
  onFinish: (score: number, earnedXp: number) => void;
  bestScore: number;
}

type GamePhase = 'READY' | 'PLAYING' | 'GAME_OVER';

interface ShellProps {
  title: string;
  subtitle: string;
  phase: GamePhase;
  score: number;
  hudExtra?: string;
  bestScore: number;
  earnedXp: number;
  muted: boolean;
  onToggleMute: () => void;
  onBack: () => void;
  onStart: () => void;
  children: React.ReactNode;
}

function FrostGameShell({
  title,
  subtitle,
  phase,
  score,
  hudExtra,
  bestScore,
  earnedXp,
  muted,
  onToggleMute,
  onBack,
  onStart,
  children,
}: ShellProps) {
  return (
    <div
      className="fixed inset-0 z-[90] flex flex-col select-none overflow-hidden"
      style={{
        background:
          'linear-gradient(160deg, #f4faff 0%, #e1f2fe 48%, #c9e6fb 100%)',
      }}
    >
      {/* Clean top HUD bar */}
      <header className="relative z-20 flex items-center justify-between px-4 sm:px-6 h-16 border-b border-sky-200/80 bg-white/60 backdrop-blur-md shrink-0 gap-3">
        <button
          type="button"
          onClick={onBack}
          aria-label="Kembali ke daftar mini game"
          className="h-10 px-3 rounded-xl bg-white/80 hover:bg-white border border-sky-200 text-[#0b2545] text-sm font-semibold inline-flex items-center gap-1.5 transition-colors cursor-pointer shrink-0 focus-visible:outline-2 focus-visible:outline-[#0f5c94]"
        >
          <ArrowLeft size={18} />
          <span className="hidden sm:inline">Kembali</span>
        </button>

        <div className="flex items-center gap-3 text-[#0b2545] min-w-0">
          <span className="font-bold text-base sm:text-lg tracking-tight truncate">
            {title}
          </span>
          <span aria-hidden="true" className="text-sky-400 hidden sm:inline">·</span>
          <span className="font-mono text-sm font-bold text-[#0f5c94] tabular-nums whitespace-nowrap">
            {formatFrostXp(score)} pts
          </span>
          {hudExtra && (
            <>
              <span aria-hidden="true" className="text-sky-400">·</span>
              <span className="font-mono text-xs sm:text-sm font-semibold text-[#255378] tabular-nums whitespace-nowrap">
                {hudExtra}
              </span>
            </>
          )}
        </div>

        <button
          type="button"
          onClick={onToggleMute}
          aria-label={muted ? 'Aktifkan suara' : 'Matikan suara'}
          className="w-10 h-10 rounded-xl bg-white/80 hover:bg-white border border-sky-200 text-[#0b2545] flex items-center justify-center transition-colors cursor-pointer shrink-0 focus-visible:outline-2 focus-visible:outline-[#0f5c94]"
        >
          {muted ? <VolumeX size={18} /> : <Volume2 size={18} />}
        </button>
      </header>

      {/* Play area */}
      <div className="relative flex-1 w-full overflow-hidden">
        {children}

        {phase === 'READY' && (
          <div className="absolute inset-0 z-10 flex items-center justify-center p-4 bg-[#eaf5ff]/60 backdrop-blur-sm">
            <div className="w-full max-w-sm rounded-3xl bg-white/85 backdrop-blur-xl border border-sky-200/90 p-7 text-center shadow-[0_18px_48px_rgba(15,92,148,0.14)]">
              <h2 className="text-2xl font-bold text-[#0b2545] tracking-tight">
                {title}
              </h2>
              <p className="text-sm text-[#255378] mt-2 leading-relaxed">
                {subtitle}
              </p>
              {bestScore > 0 && (
                <p className="text-xs font-mono text-[#0f5c94] mt-3 tabular-nums">
                  Rekor terbaik: {formatFrostXp(bestScore)} pts
                </p>
              )}
              <button
                type="button"
                onClick={onStart}
                className="mt-6 w-full h-12 rounded-2xl bg-[#0f5c94] hover:bg-[#0c4a78] active:scale-[0.98] text-white font-semibold text-sm inline-flex items-center justify-center gap-2 transition-all cursor-pointer shadow-sm focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#0f5c94]"
              >
                <Play size={17} fill="currentColor" />
                <span>Mulai Main</span>
              </button>
            </div>
          </div>
        )}

        {phase === 'GAME_OVER' && (
          <div className="absolute inset-0 z-10 flex items-center justify-center p-4 bg-[#eaf5ff]/68 backdrop-blur-sm">
            <div className="w-full max-w-sm rounded-3xl bg-white/90 backdrop-blur-xl border border-sky-200/90 p-7 text-center shadow-[0_18px_48px_rgba(15,92,148,0.16)]">
              <p className="text-xs font-semibold text-[#255378]">Permainan selesai</p>
              <h2 className="text-3xl font-bold text-[#0b2545] tracking-tight mt-1 font-mono tabular-nums">
                {formatFrostXp(score)} pts
              </h2>
              <div className="mt-4 py-3 px-4 rounded-2xl bg-[#e8f5ff] border border-sky-200/80 flex items-center justify-between text-sm">
                <span className="text-[#255378] font-medium">XP Frost Pass</span>
                <span className="font-mono font-bold text-[#0f5c94] tabular-nums">
                  +{formatFrostXp(earnedXp)} XP
                </span>
              </div>
              <p className="text-xs text-[#255378] mt-3 tabular-nums">
                Rekor terbaik: {formatFrostXp(Math.max(bestScore, score))} pts
              </p>
              <div className="mt-6 flex items-center gap-2.5">
                <button
                  type="button"
                  onClick={onBack}
                  className="flex-1 h-11 rounded-2xl bg-white hover:bg-sky-50 border border-sky-200 text-[#0b2545] font-semibold text-sm transition-colors cursor-pointer"
                >
                  Menu Game
                </button>
                <button
                  type="button"
                  onClick={onStart}
                  className="flex-1 h-11 rounded-2xl bg-[#0f5c94] hover:bg-[#0c4a78] active:scale-[0.98] text-white font-semibold text-sm inline-flex items-center justify-center gap-1.5 transition-all cursor-pointer shadow-sm"
                >
                  <RotateCcw size={16} />
                  <span>Play Again</span>
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

/* =========================================================================
   ISOLATED FULLSCREEN HTML MINI GAME RUNNER (Snow ball & Go ski)
   ========================================================================= */
interface HtmlGameRunnerProps extends MiniGameComponentProps {
  src: string;
  title: string;
  expectedGameId: FrostMiniGameId;
  exitPosition?: 'top-left' | 'top-center';
}

function HtmlIframeMiniGame({
  src,
  title,
  expectedGameId,
  exitPosition = 'top-left',
  onBack,
  onFinish,
}: HtmlGameRunnerProps) {
  const iframeRef = useRef<HTMLIFrameElement>(null);

  useEffect(() => {
    const handleMessage = (event: MessageEvent) => {
      if (event.source !== iframeRef.current?.contentWindow) return;
      const data = event.data;
      if (!data || data.type !== 'FROST_GAME_RESULT') return;
      if (data.gameId !== expectedGameId) return;

      const rawScore = Number(data.score);
      const rawXp = Number(data.xp);
      const score = Number.isFinite(rawScore) ? Math.max(0, Math.min(100000, Math.round(rawScore))) : 0;
      const xp = Number.isFinite(rawXp) ? Math.max(0, Math.min(2000, Math.round(rawXp))) : 0;
      if (xp > 0 || score > 0) {
        onFinish(score, xp);
      }
    };

    window.addEventListener('message', handleMessage);
    return () => window.removeEventListener('message', handleMessage);
  }, [expectedGameId, onFinish]);

  const exitPosClass =
    exitPosition === 'top-center'
      ? 'top-2.5 left-1/2 -translate-x-1/2'
      : 'top-3 left-3';

  return (
    <div className="fixed inset-0 z-[95] bg-[#6f93bd] overflow-hidden select-none">
      <iframe
        ref={iframeRef}
        src={src}
        title={title}
        allow="fullscreen; autoplay"
        allowFullScreen
        className="w-full h-full border-0 block"
      />
      <button
        type="button"
        onClick={onBack}
        aria-label={`Keluar dari ${title}`}
        className={`fixed ${exitPosClass} z-[100] h-9 px-3 rounded-full bg-white/85 hover:bg-white active:scale-[0.97] text-[#0b2545] border border-white shadow-md backdrop-blur-sm text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer transition-all`}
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
    />
  );
}

/* =========================================================================
   3. SNOW TOWER (Precision Ice Block Stacking)
   ========================================================================= */
interface IceBlock {
  x: number;
  y: number;
  w: number;
  hue: string;
}

interface FallingSlice {
  x: number;
  y: number;
  w: number;
  vy: number;
  vx: number;
  hue: string;
}

export function SnowTowerGame({ onBack, onFinish, bestScore }: MiniGameComponentProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [phase, setPhase] = useState<GamePhase>('READY');
  const [score, setScore] = useState(0);
  const [streak, setStreak] = useState(0);
  const [earnedXp, setEarnedXp] = useState(0);
  const [muted, setMuted] = useState(false);

  const stateRef = useRef({
    phase: 'READY' as GamePhase,
    blocks: [] as IceBlock[],
    falling: [] as FallingSlice[],
    moving: { x: 0, w: 180, dir: 1, speed: 195 },
    cameraY: 0,
    score: 0,
    streak: 0,
    muted: false,
    lastTs: 0,
    width: 600,
    height: 600,
  });

  useEffect(() => {
    stateRef.current.muted = muted;
  }, [muted]);

  const finishGame = useCallback(() => {
    const s = stateRef.current;
    if (s.phase === 'GAME_OVER') return;
    s.phase = 'GAME_OVER';
    const xp = Math.max(25, Math.round(s.score * 16 + s.streak * 10 + 30));
    setEarnedXp(xp);
    setScore(s.score);
    setPhase('GAME_OVER');
    playFrostSound('gameover', s.muted);
    onFinish(s.score, xp);
  }, [onFinish]);

  const startGame = useCallback(() => {
    const s = stateRef.current;
    const baseW = Math.min(240, Math.max(150, s.width * 0.42));
    s.phase = 'PLAYING';
    s.blocks = [{ x: (s.width - baseW) / 2, y: 0, w: baseW, hue: '#3b8ec4' }];
    s.falling = [];
    s.moving = { x: 20, w: baseW, dir: 1, speed: 200 };
    s.cameraY = 0;
    s.score = 0;
    s.streak = 0;
    s.lastTs = performance.now();
    setScore(0);
    setStreak(0);
    setEarnedXp(0);
    setPhase('PLAYING');
  }, []);

  const dropBlock = useCallback(() => {
    const s = stateRef.current;
    if (s.phase !== 'PLAYING') return;
    const top = s.blocks[s.blocks.length - 1];
    const m = s.moving;

    const overlapStart = Math.max(top.x, m.x);
    const overlapEnd = Math.min(top.x + top.w, m.x + m.w);
    const overlapW = overlapEnd - overlapStart;

    if (overlapW <= 4) {
      s.falling.push({ x: m.x, y: s.blocks.length * 32, w: m.w, vy: 20, vx: m.dir * 60, hue: '#7cc4ee' });
      finishGame();
      return;
    }

    const diff = Math.abs(m.x - top.x);
    let nextX = overlapStart;
    let nextW = overlapW;
    if (diff <= 8) {
      // Perfect alignment!
      nextX = top.x;
      nextW = top.w;
      s.streak += 1;
      setStreak(s.streak);
      playFrostSound('perfect', s.muted);
    } else {
      s.streak = 0;
      setStreak(0);
      playFrostSound('hit', s.muted);
      const cutW = m.w - overlapW;
      const cutX = m.x < top.x ? m.x : overlapEnd;
      s.falling.push({
        x: cutX,
        y: s.blocks.length * 32,
        w: cutW,
        vy: 0,
        vx: m.x < top.x ? -55 : 55,
        hue: '#a8dcf9',
      });
    }

    const palette = ['#2a7fb8', '#3c95cf', '#56ade3', '#6fc0ef', '#8dd1f5'];
    s.blocks.push({
      x: nextX,
      y: s.blocks.length * 32,
      w: nextW,
      hue: palette[s.blocks.length % palette.length],
    });
    s.score += 1;
    setScore(s.score);

    const nextDir = s.blocks.length % 2 === 0 ? 1 : -1;
    s.moving = {
      x: nextDir === 1 ? 16 : s.width - nextW - 16,
      w: nextW,
      dir: nextDir,
      speed: Math.min(440, 200 + s.score * 10),
    };
  }, [finishGame]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.code === 'Space' || e.key === 'Enter') {
        e.preventDefault();
        if (stateRef.current.phase === 'PLAYING') dropBlock();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [dropBlock]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let rafId = 0;
    const resize = () => {
      const rect = canvas.getBoundingClientRect();
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = Math.max(1, Math.floor(rect.width * dpr));
      canvas.height = Math.max(1, Math.floor(rect.height * dpr));
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      stateRef.current.width = rect.width;
      stateRef.current.height = rect.height;
    };
    resize();
    window.addEventListener('resize', resize);

    const loop = (ts: number) => {
      const s = stateRef.current;
      const w = s.width;
      const h = s.height;
      const dt = s.lastTs ? Math.min(0.05, (ts - s.lastTs) / 1000) : 0.016;
      s.lastTs = ts;

      const sky = ctx.createLinearGradient(0, 0, 0, h);
      sky.addColorStop(0, '#eaf6ff');
      sky.addColorStop(0.55, '#d1eafb');
      sky.addColorStop(1, '#f8fcff');
      ctx.fillStyle = sky;
      ctx.fillRect(0, 0, w, h);

      const blockH = 32;
      const groundY = h - 90;
      const targetCam = Math.max(0, (s.blocks.length - 6) * blockH);
      s.cameraY += (targetCam - s.cameraY) * Math.min(1, dt * 8);

      // Draw stacked ice blocks
      s.blocks.forEach((b) => {
        const sy = groundY - b.y + s.cameraY;
        ctx.fillStyle = b.hue;
        ctx.fillRect(b.x, sy - blockH, b.w, blockH);
        // Snowy top highlight
        ctx.fillStyle = 'rgba(255,255,255,0.72)';
        ctx.fillRect(b.x, sy - blockH, b.w, 6);
        ctx.strokeStyle = 'rgba(255,255,255,0.55)';
        ctx.lineWidth = 1.5;
        ctx.strokeRect(b.x, sy - blockH, b.w, blockH);
      });

      // Moving block
      if (s.phase === 'PLAYING') {
        const m = s.moving;
        m.x += m.dir * m.speed * dt;
        if (m.x <= 8) {
          m.x = 8;
          m.dir = 1;
        } else if (m.x + m.w >= w - 8) {
          m.x = w - m.w - 8;
          m.dir = -1;
        }
        const my = groundY - s.blocks.length * blockH + s.cameraY;
        ctx.fillStyle = '#0f5c94';
        ctx.fillRect(m.x, my - blockH, m.w, blockH);
        ctx.fillStyle = 'rgba(255,255,255,0.85)';
        ctx.fillRect(m.x, my - blockH, m.w, 6);
      }

      // Falling trimmed slices
      s.falling = s.falling.filter((f) => {
        f.vy += 680 * dt;
        f.y -= f.vy * dt;
        f.x += f.vx * dt;
        const fy = groundY - f.y + s.cameraY;
        if (fy > h + 80) return false;
        ctx.save();
        ctx.globalAlpha = 0.78;
        ctx.fillStyle = f.hue;
        ctx.fillRect(f.x, fy - blockH, f.w, blockH);
        ctx.restore();
        return true;
      });

      rafId = requestAnimationFrame(loop);
    };
    rafId = requestAnimationFrame(loop);

    return () => {
      cancelAnimationFrame(rafId);
      window.removeEventListener('resize', resize);
    };
  }, []);

  return (
    <FrostGameShell
      title="Snow tower"
      subtitle="Ketuk layar atau tekan Spasi tepat waktu untuk menumpuk balok es setinggi mungkin."
      phase={phase}
      score={score}
      hudExtra={streak >= 1 ? `Perfect x${streak}` : `Lantai: ${score}`}
      bestScore={bestScore}
      earnedXp={earnedXp}
      muted={muted}
      onToggleMute={() => setMuted((m) => !m)}
      onBack={onBack}
      onStart={startGame}
    >
      <canvas
        ref={canvasRef}
        onPointerDown={() => dropBlock()}
        className="w-full h-full block touch-none cursor-pointer"
      />
    </FrostGameShell>
  );
}

/* =========================================================================
   4. FROST DASH (Blue Fox Glacier Runner)
   ========================================================================= */
interface DashItem {
  x: number;
  h: number;
  w: number;
  kind: 'spike' | 'shard';
  yOffset?: number;
}

export function FrostDashGame({ onBack, onFinish, bestScore }: MiniGameComponentProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [phase, setPhase] = useState<GamePhase>('READY');
  const [score, setScore] = useState(0);
  const [shards, setShards] = useState(0);
  const [earnedXp, setEarnedXp] = useState(0);
  const [muted, setMuted] = useState(false);

  const stateRef = useRef({
    phase: 'READY' as GamePhase,
    playerY: 0, // height above ground
    vy: 0,
    jumps: 0,
    speed: 320,
    distance: 0,
    shards: 0,
    score: 0,
    spawnTimer: 0.7,
    items: [] as DashItem[],
    muted: false,
    lastTs: 0,
    width: 720,
  });

  useEffect(() => {
    stateRef.current.muted = muted;
  }, [muted]);

  const finishGame = useCallback(() => {
    const s = stateRef.current;
    if (s.phase === 'GAME_OVER') return;
    s.phase = 'GAME_OVER';
    const xp = Math.max(25, Math.round(s.score * 0.65 + s.shards * 10 + 30));
    setEarnedXp(xp);
    setScore(s.score);
    setPhase('GAME_OVER');
    playFrostSound('gameover', s.muted);
    onFinish(s.score, xp);
  }, [onFinish]);

  const startGame = useCallback(() => {
    const s = stateRef.current;
    s.phase = 'PLAYING';
    s.playerY = 0;
    s.vy = 0;
    s.jumps = 0;
    s.speed = 320;
    s.distance = 0;
    s.shards = 0;
    s.score = 0;
    s.spawnTimer = 0.75;
    s.items = [];
    s.lastTs = performance.now();
    setScore(0);
    setShards(0);
    setEarnedXp(0);
    setPhase('PLAYING');
  }, []);

  const jump = useCallback(() => {
    const s = stateRef.current;
    if (s.phase !== 'PLAYING') return;
    if (s.jumps < 2) {
      s.vy = s.jumps === 0 ? 590 : 510;
      s.jumps += 1;
      playFrostSound('jump', s.muted);
    }
  }, []);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.code === 'Space' || e.key === 'ArrowUp' || e.key === 'w' || e.key === 'W') {
        e.preventDefault();
        jump();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [jump]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let rafId = 0;
    const resize = () => {
      const rect = canvas.getBoundingClientRect();
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = Math.max(1, Math.floor(rect.width * dpr));
      canvas.height = Math.max(1, Math.floor(rect.height * dpr));
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      stateRef.current.width = rect.width;
    };
    resize();
    window.addEventListener('resize', resize);

    const loop = (ts: number) => {
      const rect = canvas.getBoundingClientRect();
      const w = rect.width;
      const h = rect.height;
      const groundY = h * 0.78;
      const foxX = Math.min(130, w * 0.22);
      const s = stateRef.current;
      const dt = s.lastTs ? Math.min(0.05, (ts - s.lastTs) / 1000) : 0.016;
      s.lastTs = ts;

      // Sky
      const sky = ctx.createLinearGradient(0, 0, 0, h);
      sky.addColorStop(0, '#f3faff');
      sky.addColorStop(0.6, '#d3ebfc');
      sky.addColorStop(1, '#eaf6ff');
      ctx.fillStyle = sky;
      ctx.fillRect(0, 0, w, h);

      // Parallax ridge
      ctx.fillStyle = 'rgba(130, 185, 224, 0.34)';
      const hillShift = (s.distance * 0.2) % 320;
      ctx.beginPath();
      ctx.moveTo(0, groundY);
      for (let x = -320; x <= w + 320; x += 160) {
        ctx.lineTo(x - hillShift + 80, groundY - 125);
        ctx.lineTo(x - hillShift + 160, groundY);
      }
      ctx.lineTo(w, groundY);
      ctx.closePath();
      ctx.fill();

      // Ground
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, groundY, w, h - groundY);
      ctx.fillStyle = '#73b4da';
      ctx.fillRect(0, groundY, w, 4);

      if (s.phase === 'PLAYING') {
        s.speed = Math.min(580, s.speed + dt * 10);
        s.distance += s.speed * dt;
        const nextScore = Math.floor(s.distance / 25) + s.shards * 20;
        if (nextScore !== s.score) {
          s.score = nextScore;
          setScore(s.score);
        }

        // Physics
        s.vy -= 1650 * dt;
        s.playerY += s.vy * dt;
        if (s.playerY <= 0) {
          s.playerY = 0;
          s.vy = 0;
          s.jumps = 0;
        }

        s.spawnTimer -= dt;
        if (s.spawnTimer <= 0) {
          const isShard = Math.random() < 0.38;
          if (isShard) {
            s.items.push({
              x: w + 30,
              w: 18,
              h: 22,
              kind: 'shard',
              yOffset: Math.random() < 0.5 ? 78 : 130,
            });
          } else {
            s.items.push({
              x: w + 30,
              w: 28 + Math.random() * 14,
              h: 36 + Math.random() * 20,
              kind: 'spike',
            });
          }
          s.spawnTimer = Math.max(0.55, 1.15 - (s.speed - 320) * 0.0018);
        }
      }

      // Draw agile blue fox
      const fy = groundY - s.playerY;
      ctx.save();
      ctx.translate(foxX, fy - 18);
      // Tail
      ctx.fillStyle = '#38a3dc';
      ctx.beginPath();
      ctx.ellipse(-22, 0, 14, 7, -0.25, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.arc(-32, -3, 5, 0, Math.PI * 2);
      ctx.fill();
      // Body
      ctx.fillStyle = '#0f5c94';
      ctx.beginPath();
      ctx.roundRect(-14, -10, 32, 20, 10);
      ctx.fill();
      // Head
      ctx.fillStyle = '#1b76b8';
      ctx.beginPath();
      ctx.arc(18, -10, 11, 0, Math.PI * 2);
      ctx.fill();
      // Ear
      ctx.beginPath();
      ctx.moveTo(12, -18);
      ctx.lineTo(16, -30);
      ctx.lineTo(22, -18);
      ctx.closePath();
      ctx.fill();
      // Eye
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.arc(22, -11, 2.5, 0, Math.PI * 2);
      ctx.fill();
      // Legs
      ctx.fillStyle = '#0b2545';
      const stride = s.playerY > 2 ? 4 : Math.sin(s.distance * 0.05) * 6;
      ctx.fillRect(-10 + stride, 8, 5, 10);
      ctx.fillRect(8 - stride, 8, 5, 10);
      ctx.restore();

      // Update & draw obstacles/shards
      s.items = s.items.filter((it) => {
        if (s.phase === 'PLAYING') {
          it.x -= s.speed * dt;
        }
        if (it.x < -50) return false;

        if (it.kind === 'spike') {
          ctx.fillStyle = '#5eb0e5';
          ctx.strokeStyle = '#0f5c94';
          ctx.lineWidth = 2;
          ctx.beginPath();
          ctx.moveTo(it.x, groundY);
          ctx.lineTo(it.x + it.w / 2, groundY - it.h);
          ctx.lineTo(it.x + it.w, groundY);
          ctx.closePath();
          ctx.fill();
          ctx.stroke();

          if (s.phase === 'PLAYING') {
            const hitX = foxX + 16 > it.x + 6 && foxX - 10 < it.x + it.w - 6;
            const hitY = s.playerY < it.h - 10;
            if (hitX && hitY) {
              finishGame();
              return false;
            }
          }
        } else {
          const sy = groundY - (it.yOffset || 80);
          ctx.fillStyle = '#0284c7';
          ctx.strokeStyle = '#ffffff';
          ctx.lineWidth = 2;
          ctx.beginPath();
          ctx.moveTo(it.x, sy - 14);
          ctx.lineTo(it.x + 11, sy);
          ctx.lineTo(it.x, sy + 14);
          ctx.lineTo(it.x - 11, sy);
          ctx.closePath();
          ctx.fill();
          ctx.stroke();

          if (s.phase === 'PLAYING') {
            const dist = Math.hypot(it.x - foxX, sy - (fy - 18));
            if (dist < 30) {
              s.shards += 1;
              s.score += 20;
              setShards(s.shards);
              setScore(s.score);
              playFrostSound('coin', s.muted);
              return false;
            }
          }
        }
        return true;
      });

      rafId = requestAnimationFrame(loop);
    };
    rafId = requestAnimationFrame(loop);

    return () => {
      cancelAnimationFrame(rafId);
      window.removeEventListener('resize', resize);
    };
  }, [finishGame]);

  return (
    <FrostGameShell
      title="Frost dash"
      subtitle="Ketuk layar atau tekan Spasi untuk melompat (bisa double jump) melewati duri es dan kumpulkan kristal."
      phase={phase}
      score={score}
      hudExtra={`Kristal: ${shards}`}
      bestScore={bestScore}
      earnedXp={earnedXp}
      muted={muted}
      onToggleMute={() => setMuted((m) => !m)}
      onBack={onBack}
      onStart={startGame}
    >
      <canvas
        ref={canvasRef}
        onPointerDown={() => jump()}
        className="w-full h-full block touch-none cursor-pointer"
      />
    </FrostGameShell>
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
