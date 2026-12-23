import { useState, useCallback, useEffect } from 'react';
import { ArrowLeft, Clock, FastForward, Play } from 'lucide-react';
import {
  formatFrostCooldown,
  formatFrostXp,
  FROST_GAME_REWARD_META,
  FrostMiniGameId,
  FrostPassState,
  getFrostGameCooldownRemaining,
  getFrostLevelProgress,
  playFrostSound,
  recordFrostMiniGameResult,
  skipAllFrostGameCooldowns,
  skipFrostGameCooldown,
  startFrostMiniGame,
} from '../../lib/frostPass';
import { unlockAppStyle } from '../../lib/styleManager';
import { getMiniGameComponent } from './FrostMiniGames';

interface MiniGameCardInfo {
  id: FrostMiniGameId;
  title: string;
  description: string;
}

const MINI_GAMES: MiniGameCardInfo[] = [
  {
    id: 'snowball',
    title: 'Snow ball',
    description: 'Lempar bola salju ke snowman melewati 5 wave di hutan pinus.',
  },
  {
    id: 'goski',
    title: 'Go ski',
    description: 'Meluncur turun gunung 2 KM menghindari pohon, batu, dan kayu.',
  },
  {
    id: 'snowtower',
    title: 'Snow tower',
    description: 'Tumpuk balok salju hingga 200 m (maksimal 300 m) tanpa meleset.',
  },
  {
    id: 'frostdash',
    title: 'Frost dash',
    description: 'Lari 3 jalur sepanjang 3 km dan hindari dinding es serta gua es.',
  },
];

const FROST_FLAKES = [
  { left: '5%', size: 11, dur: '14s', delay: '-3s' },
  { left: '16%', size: 15, dur: '11s', delay: '-8s' },
  { left: '28%', size: 9, dur: '15s', delay: '-5s' },
  { left: '40%', size: 16, dur: '13s', delay: '-10s' },
  { left: '52%', size: 12, dur: '10s', delay: '-2s' },
  { left: '63%', size: 15, dur: '14s', delay: '-12s' },
  { left: '74%', size: 10, dur: '12s', delay: '-6s' },
  { left: '84%', size: 16, dur: '13s', delay: '-4s' },
  { left: '94%', size: 12, dur: '9s', delay: '-7s' },
];

function enterLandscapeFullscreen() {
  try {
    const el = document.documentElement as HTMLElement & {
      webkitRequestFullscreen?: () => Promise<void> | void;
    };
    if (!document.fullscreenElement) {
      if (el.requestFullscreen) {
        Promise.resolve(el.requestFullscreen({ navigationUI: 'hide' } as FullscreenOptions)).catch(() => {});
      } else if (el.webkitRequestFullscreen) {
        el.webkitRequestFullscreen();
      }
    }
  } catch {
    // Browser may decline fullscreen in embedded previews
  }
  try {
    const orientation = screen.orientation as ScreenOrientation & {
      lock?: (mode: string) => Promise<void>;
    };
    if (orientation?.lock) {
      Promise.resolve(orientation.lock('landscape')).catch(() => {});
    }
  } catch {
    // Orientation lock is only supported on supported mobile browsers
  }
}

function exitLandscapeFullscreen() {
  try {
    const orientation = screen.orientation as ScreenOrientation & {
      unlock?: () => void;
    };
    orientation?.unlock?.();
  } catch {
    // Ignore unsupported unlock
  }
  try {
    const doc = document as Document & {
      webkitFullscreenElement?: Element | null;
      webkitExitFullscreen?: () => Promise<void> | void;
    };
    if (doc.fullscreenElement && doc.exitFullscreen) {
      doc.exitFullscreen().catch(() => {});
    } else if (doc.webkitFullscreenElement && doc.webkitExitFullscreen) {
      doc.webkitExitFullscreen();
    }
  } catch {
    // Ignore fullscreen exit errors
  }
}

interface FrostMiniGameHubProps {
  isOpen: boolean;
  onClose: () => void;
  frostState: FrostPassState;
  isAdmin: boolean;
  onStateChange: (next: FrostPassState) => void;
  onNotify?: (message: string) => void;
}

export function FrostMiniGameHub({
  isOpen,
  onClose,
  frostState,
  isAdmin,
  onStateChange,
  onNotify,
}: FrostMiniGameHubProps) {
  const [activeGameId, setActiveGameId] = useState<FrostMiniGameId | null>(null);
  const [now, setNow] = useState<number>(() => Date.now());

  // Tick cooldowns only while the hub is visible and no game is running (zero overhead during WebGL play)
  useEffect(() => {
    if (!isOpen || activeGameId) return;
    setNow(Date.now());
    const id = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, [isOpen, activeGameId]);

  const handlePlayGame = useCallback(
    (gameId: FrostMiniGameId) => {
      const remaining = getFrostGameCooldownRemaining(gameId, frostState, Date.now());
      if (remaining > 0) {
        onNotify?.(`Game masih jeda. Tunggu ${formatFrostCooldown(remaining)} lagi.`);
        return;
      }
      const next = startFrostMiniGame(gameId);
      onStateChange(next);
      setNow(Date.now());
      enterLandscapeFullscreen();
      setActiveGameId(gameId);
    },
    [frostState, onNotify, onStateChange]
  );

  const handleSkipTimer = useCallback(
    (gameId: FrostMiniGameId, title: string) => {
      if (!isAdmin) return;
      const next = skipFrostGameCooldown(gameId);
      onStateChange(next);
      setNow(Date.now());
      onNotify?.(`Timer ${title} berhasil di-skip.`);
    },
    [isAdmin, onNotify, onStateChange]
  );

  const handleSkipAllTimers = useCallback(() => {
    if (!isAdmin) return;
    const next = skipAllFrostGameCooldowns();
    onStateChange(next);
    setNow(Date.now());
    onNotify?.('Semua timer mini game berhasil di-skip.');
  }, [isAdmin, onNotify, onStateChange]);

  const handleExitGame = useCallback(() => {
    exitLandscapeFullscreen();
    setActiveGameId(null);
    setNow(Date.now());
  }, []);

  const handleFinishGame = useCallback(
    (gameId: FrostMiniGameId, score: number, won: boolean) => {
      const result = recordFrostMiniGameResult(gameId, score, won);
      onStateChange(result.state);

      if (result.unlockedWinterNow) {
        unlockAppStyle('winter_2026_bluefox');
        playFrostSound('levelup', false);
        onNotify?.('Level 10 selesai! Style winter 2026 bluefox terbuka.');
        return;
      }

      if (result.xpAwarded <= 0) {
        onNotify?.('Belum mencapai target — 0 XP didapat.');
        return;
      }

      if (result.leveledUp) {
        playFrostSound('levelup', false);
        onNotify?.(`Naik ke Level ${result.newLevel}! (+${formatFrostXp(result.xpAwarded)} XP)`);
      } else {
        onNotify?.(`+${formatFrostXp(result.xpAwarded)} XP ditambahkan ke Frost Pass!`);
      }
    },
    [onNotify, onStateChange]
  );

  if (!isOpen) return null;

  const progress = getFrostLevelProgress(frostState.totalXp);
  const ActiveGameComponent = activeGameId ? getMiniGameComponent(activeGameId) : null;
  const hasAnyCooldown = MINI_GAMES.some(
    (game) => getFrostGameCooldownRemaining(game.id, frostState, now) > 0
  );

  return (
    <>
      <div
        className="frost-screen-bg fixed inset-0 z-[80] flex flex-col overflow-y-auto overscroll-contain select-none"
        role="dialog"
        aria-modal="true"
        aria-label="Frost Pass Mini Game"
      >
        {/* Lightweight snow drift & GPU-composited flakes */}
        <div className="frost-drift" aria-hidden="true" />
        {FROST_FLAKES.map((f, idx) => (
          <span
            key={idx}
            aria-hidden="true"
            className="frost-flake"
            style={{
              left: f.left,
              fontSize: `${f.size}px`,
              animationDuration: f.dur,
              animationDelay: f.delay,
            }}
          >
            ❄
          </span>
        ))}

        <div className="relative z-10 w-full max-w-[472px] sm:max-w-3xl lg:max-w-6xl mx-auto flex flex-col min-h-dvh">
          {/* Icicle-trimmed Header */}
          <header className="frost-header sticky top-0 z-20 flex items-center gap-3 h-[72px] px-5 sm:px-8 shrink-0">
            <button
              type="button"
              onClick={onClose}
              aria-label="Kembali ke Frost Pass"
              className="frost-icon-btn w-11 h-11 rounded-full grid place-items-center cursor-pointer shrink-0 transition-transform duration-100 focus-visible:outline-2 focus-visible:outline-[#105c92]"
            >
              <ArrowLeft size={20} strokeWidth={2.4} />
            </button>

            <h1 className="frost-heading flex-1 text-[21px] sm:text-2xl font-bold tracking-tight whitespace-nowrap truncate">
              Mini Game
            </h1>

            <span className="text-[14px] sm:text-[15px] font-semibold text-[#0a2540] whitespace-nowrap shrink-0 tabular-nums">
              Level {progress.level}&nbsp;·
              <b className="font-mono font-bold text-[#12598c] ml-1.5">
                {formatFrostXp(progress.totalXp)} XP
              </b>
            </span>
          </header>

          {/* Main 4-card grid */}
          <main className="relative z-10 flex-1 px-5 sm:px-8 pt-6 pb-16">
            <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3 mb-8">
              <div>
                <h2 className="frost-heading text-[26px] sm:text-[32px] font-bold leading-tight tracking-tight text-balance">
                  Pilih permainan musim dingin
                </h2>
                <p className="text-[15px] sm:text-[17px] leading-snug text-[#2d5b7e] mt-2">
                  Mainkan mini game untuk mengumpulkan XP dan buka style winter 2026 bluefox di Level 10.
                </p>
              </div>

              {isAdmin && hasAnyCooldown && (
                <button
                  type="button"
                  onClick={handleSkipAllTimers}
                  className="frost-icon-btn h-10 px-4 rounded-xl text-xs font-semibold inline-flex items-center justify-center gap-1.5 shrink-0 cursor-pointer transition-transform duration-100 focus-visible:outline-2 focus-visible:outline-[#105c92]"
                >
                  <FastForward size={14} strokeWidth={2.3} />
                  <span>Skip semua timer</span>
                </button>
              )}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-6 sm:gap-5">
              {MINI_GAMES.map((game) => {
                const best = frostState.bestScores[game.id] || 0;
                const meta = FROST_GAME_REWARD_META[game.id];
                const cooldownMs = getFrostGameCooldownRemaining(game.id, frostState, now);
                const isCoolingDown = cooldownMs > 0;

                return (
                  <article
                    key={game.id}
                    className="frost-card flex flex-col rounded-[28px]"
                  >
                    <div className="aspect-[4/3] w-full rounded-t-[26px] bg-[#e3f3fe] border-b border-[#c9e6f8] grid place-items-center">
                      <span className="text-[15px] font-medium text-[#4d7898] tracking-tight select-none">
                        no image
                      </span>
                    </div>

                    <div className="flex flex-col flex-1 px-5 pt-6 pb-6">
                      <h3 className="frost-heading-sm text-[21px] font-bold leading-snug tracking-tight">
                        {game.title}
                      </h3>
                      <p className="text-[14px] leading-relaxed text-[#1f496b] mt-2 mb-3 flex-1">
                        {game.description}
                      </p>
                      <div className="space-y-1 font-mono text-[12px] font-medium tabular-nums">
                        <p className="text-[#105c92] font-semibold">
                          Hadiah: {meta.xpLabel}
                        </p>
                        <p className="text-[#4d7390]">
                          {meta.cooldownLabel}
                          {best > 0
                            ? ` · Rekor ${formatFrostXp(best)}${game.id === 'snowtower' ? ' m' : ''}`
                            : ''}
                        </p>
                      </div>
                      <button
                        type="button"
                        disabled={isCoolingDown}
                        onClick={() => handlePlayGame(game.id)}
                        className={
                          isCoolingDown
                            ? 'mt-4 w-full h-[50px] rounded-[18px] text-[15px] font-semibold font-mono tabular-nums inline-flex items-center justify-center gap-2 bg-[#e6f3fc] text-[#4d7390] border border-[#c9e6f8] cursor-not-allowed'
                            : 'frost-cta-btn mt-4 w-full h-[50px] rounded-[18px] text-[16px] font-semibold inline-flex items-center justify-center gap-2.5 cursor-pointer transition-transform duration-100 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#105c92]'
                        }
                      >
                        {isCoolingDown ? (
                          <>
                            <Clock size={15} strokeWidth={2.2} />
                            <span>Tunggu {formatFrostCooldown(cooldownMs)}</span>
                          </>
                        ) : (
                          <>
                            <Play size={15} fill="currentColor" strokeWidth={2} />
                            <span>Play</span>
                          </>
                        )}
                      </button>

                      {isAdmin && isCoolingDown && (
                        <button
                          type="button"
                          onClick={() => handleSkipTimer(game.id, game.title)}
                          className="mt-2 w-full h-[38px] rounded-[14px] text-xs font-semibold text-[#105c92] bg-[#f4faff] hover:bg-[#e8f4fd] border border-[#b7dcf4] inline-flex items-center justify-center gap-1.5 cursor-pointer transition-transform duration-100 focus-visible:outline-2 focus-visible:outline-[#105c92]"
                        >
                          <FastForward size={13} strokeWidth={2.3} />
                          <span>Skip timer</span>
                        </button>
                      )}
                    </div>
                  </article>
                );
              })}
            </div>
          </main>
        </div>
      </div>

      {ActiveGameComponent && activeGameId && (
        <ActiveGameComponent
          bestScore={frostState.bestScores[activeGameId] || 0}
          onBack={handleExitGame}
          onFinish={(score, won) => handleFinishGame(activeGameId, score, won)}
        />
      )}
    </>
  );
}
