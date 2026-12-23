import { useState } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { ArrowLeft, Play } from 'lucide-react';
import {
  formatFrostXp,
  FrostMiniGameId,
  FrostPassState,
  getFrostLevelProgress,
  playFrostSound,
  recordFrostMiniGameResult,
} from '../../lib/frostPass';
import { getMiniGameComponent } from './FrostMiniGames';

import snowballArt from '../../assets/images/frost_game_snowball_1798017556391.jpg';
import goskiArt from '../../assets/images/frost_game_goski_1798017556607.jpg';
import snowtowerArt from '../../assets/images/frost_game_snowtower_1798017557074.jpg';
import frostdashArt from '../../assets/images/frost_game_frostdash_1798017557300.jpg';

interface MiniGameCardInfo {
  id: FrostMiniGameId;
  title: string;
  description: string;
  image: string;
}

const MINI_GAMES: MiniGameCardInfo[] = [
  {
    id: 'snowball',
    title: 'Snow ball',
    description: 'Lempar bola salju ke snowman & target es dalam 30 detik.',
    image: snowballArt,
  },
  {
    id: 'goski',
    title: 'Go ski',
    description: 'Meluncur menghindari pohon pinus dan kumpulkan bintang es.',
    image: goskiArt,
  },
  {
    id: 'snowtower',
    title: 'Snow tower',
    description: 'Tumpuk balok es presisi setinggi mungkin tanpa jatuh.',
    image: snowtowerArt,
  },
  {
    id: 'frostdash',
    title: 'Frost dash',
    description: 'Lari & double jump melewati duri gletser bersama Bluefox.',
    image: frostdashArt,
  },
];

interface FrostMiniGameHubProps {
  isOpen: boolean;
  onClose: () => void;
  frostState: FrostPassState;
  onStateChange: (next: FrostPassState) => void;
  onNotify?: (message: string) => void;
}

export function FrostMiniGameHub({
  isOpen,
  onClose,
  frostState,
  onStateChange,
  onNotify,
}: FrostMiniGameHubProps) {
  const [activeGameId, setActiveGameId] = useState<FrostMiniGameId | null>(null);
  const progress = getFrostLevelProgress(frostState.totalXp);

  const handleFinishGame = (gameId: FrostMiniGameId, score: number, earnedXp: number) => {
    const result = recordFrostMiniGameResult(gameId, score, earnedXp);
    onStateChange(result.state);
    if (result.leveledUp) {
      playFrostSound('levelup', false);
      onNotify?.(`Naik ke Level ${result.newLevel}! (+${formatFrostXp(result.xpAwarded)} XP)`);
    } else {
      onNotify?.(`+${formatFrostXp(result.xpAwarded)} XP ditambahkan ke Frost Pass!`);
    }
  };

  const ActiveGameComponent = activeGameId ? getMiniGameComponent(activeGameId) : null;

  return (
    <>
      <AnimatePresence>
        {isOpen && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.18 }}
            className="fixed inset-0 z-[80] flex flex-col overflow-y-auto select-none"
            style={{
              background:
                'linear-gradient(155deg, rgba(248, 252, 255, 0.98) 0%, rgba(226, 243, 255, 0.96) 50%, rgba(204, 232, 252, 0.95) 100%)',
              backdropFilter: 'blur(18px)',
            }}
            role="dialog"
            aria-modal="true"
            aria-label="Frost Pass Mini Game"
          >
            {/* Clean header */}
            <header className="sticky top-0 z-10 flex items-center justify-between gap-4 px-5 sm:px-8 h-16 border-b border-sky-200/80 bg-white/60 backdrop-blur-md shrink-0">
              <div className="flex items-center gap-3 min-w-0">
                <button
                  type="button"
                  onClick={onClose}
                  aria-label="Kembali ke Frost Pass"
                  className="w-10 h-10 rounded-full bg-white/80 hover:bg-white border border-sky-200 text-[#0b2545] flex items-center justify-center transition-colors cursor-pointer shrink-0 focus-visible:outline-2 focus-visible:outline-[#0f5c94]"
                >
                  <ArrowLeft size={20} strokeWidth={2.2} />
                </button>
                <h1 className="text-lg sm:text-xl font-bold text-[#0b2545] tracking-tight whitespace-nowrap truncate">
                  Mini Game
                </h1>
              </div>

              <div className="flex items-center gap-2 text-xs sm:text-sm text-[#255378] font-medium whitespace-nowrap shrink-0 tabular-nums">
                <span className="font-semibold text-[#0b2545]">Level {progress.level}</span>
                <span aria-hidden="true">·</span>
                <span className="font-mono font-semibold text-[#0f5c94]">
                  {formatFrostXp(progress.totalXp)} XP
                </span>
              </div>
            </header>

            {/* Main 4-card full-screen grid */}
            <main className="flex-1 w-full max-w-6xl mx-auto px-5 sm:px-8 py-8 sm:py-12 flex flex-col justify-center">
              <div className="mb-8">
                <h2 className="text-2xl sm:text-3xl font-bold text-[#0b2545] tracking-tight text-balance">
                  Pilih permainan musim dingin
                </h2>
                <p className="text-sm sm:text-base text-[#255378] mt-1.5">
                  Mainkan mini game untuk mengumpulkan XP dan naik level di Frost Pass.
                </p>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
                {MINI_GAMES.map((game) => {
                  const best = frostState.bestScores[game.id] || 0;
                  return (
                    <article
                      key={game.id}
                      className="flex flex-col rounded-3xl overflow-hidden bg-white/70 backdrop-blur-md border border-sky-200/85 shadow-[0_10px_30px_rgba(15,92,148,0.08)] transition-transform duration-200 hover:-translate-y-0.5"
                    >
                      <div className="relative aspect-[4/3] w-full bg-[#e3f2fd] overflow-hidden">
                        <img
                          src={game.image}
                          alt={game.title}
                          referrerPolicy="no-referrer"
                          className="w-full h-full object-cover"
                        />
                      </div>

                      <div className="flex flex-col flex-1 p-5">
                        <h3 className="text-lg font-bold text-[#0b2545] tracking-tight">
                          {game.title}
                        </h3>
                        <p className="text-xs sm:text-sm text-[#255378] mt-1.5 leading-relaxed flex-1">
                          {game.description}
                        </p>
                        <p className="text-xs text-[#255378]/85 mt-3 font-mono tabular-nums">
                          {best > 0 ? `Rekor: ${formatFrostXp(best)} pts` : 'Belum dimainkan'}
                        </p>
                        <button
                          type="button"
                          onClick={() => setActiveGameId(game.id)}
                          className="mt-4 w-full h-11 rounded-2xl bg-[#0f5c94] hover:bg-[#0c4a78] active:scale-[0.98] text-white text-sm font-semibold inline-flex items-center justify-center gap-2 transition-all cursor-pointer shadow-xs focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#0f5c94]"
                        >
                          <Play size={15} fill="currentColor" />
                          <span>Play</span>
                        </button>
                      </div>
                    </article>
                  );
                })}
              </div>
            </main>
          </motion.div>
        )}
      </AnimatePresence>

      {ActiveGameComponent && activeGameId && (
        <ActiveGameComponent
          bestScore={frostState.bestScores[activeGameId] || 0}
          onBack={() => setActiveGameId(null)}
          onFinish={(score, earnedXp) => handleFinishGame(activeGameId, score, earnedXp)}
        />
      )}
    </>
  );
}
