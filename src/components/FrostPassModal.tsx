import { useState, useEffect } from 'react';
import { createPortal } from 'react-dom';
import { motion, AnimatePresence } from 'motion/react';
import { ArrowLeft, Check, Gamepad2, Lock, RotateCcw, Snowflake, X } from 'lucide-react';
import {
  formatFrostXp,
  FROST_LEVEL_STEPS,
  FROST_MAX_LEVEL,
  FROST_PASS_EVENT,
  FROST_TOTAL_XP,
  FrostPassState,
  getFrostLevelProgress,
  getFrostPassState,
  resetFrostPassProgress,
} from '../lib/frostPass';
import { FrostMiniGameHub } from './frost/FrostMiniGameHub';

interface FrostPassModalProps {
  isOpen: boolean;
  onClose: () => void;
  isAdmin: boolean;
  canAccess?: boolean;
  onNotify?: (message: string) => void;
}

export function FrostPassModal({
  isOpen,
  onClose,
  isAdmin,
  canAccess,
  onNotify,
}: FrostPassModalProps) {
  const hasPassAccess = canAccess ?? isAdmin;
  const [frostState, setFrostState] = useState<FrostPassState>(() => getFrostPassState());
  const [isMiniGameOpen, setIsMiniGameOpen] = useState(false);
  const [isResetConfirmOpen, setIsResetConfirmOpen] = useState(false);
  const [inlineNotice, setInlineNotice] = useState<string | null>(null);

  useEffect(() => {
    const syncState = () => {
      setFrostState(getFrostPassState());
    };
    window.addEventListener(FROST_PASS_EVENT, syncState);
    window.addEventListener('storage', syncState);
    return () => {
      window.removeEventListener(FROST_PASS_EVENT, syncState);
      window.removeEventListener('storage', syncState);
    };
  }, []);

  useEffect(() => {
    if (!isOpen) {
      setIsMiniGameOpen(false);
      setIsResetConfirmOpen(false);
    }
  }, [isOpen]);

  if (!hasPassAccess) return null;

  const progress = getFrostLevelProgress(frostState.totalXp);

  const triggerNotice = (msg: string) => {
    setInlineNotice(msg);
    onNotify?.(msg);
    setTimeout(() => {
      setInlineNotice((prev) => (prev === msg ? null : prev));
    }, 2600);
  };

  const handleConfirmReset = () => {
    if (!isAdmin) return;
    const next = resetFrostPassProgress();
    setFrostState(next);
    setIsResetConfirmOpen(false);
    triggerNotice('Progres Frost Pass berhasil direset ke Level 1.');
  };

  // Build 10 level nodes
  const levels = Array.from({ length: FROST_MAX_LEVEL }, (_, i) => {
    const num = i + 1;
    const stepFromHere = FROST_LEVEL_STEPS.find((s) => s.fromLevel === num) || null;
    const stepToReach = FROST_LEVEL_STEPS.find((s) => s.toLevel === num) || null;
    const reached = num <= progress.level;
    const isCurrent = num === progress.level;
    const isUnlocked = reached;

    return {
      num,
      reached,
      isCurrent,
      isUnlocked,
      stepFromHere,
      stepToReach,
    };
  });

  return (
    <>
      <AnimatePresence>
        {isOpen && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.2 }}
            className="fixed inset-0 z-[70] flex flex-col overflow-y-auto select-none"
            style={{
              background:
                'linear-gradient(155deg, rgba(247, 251, 255, 0.96) 0%, rgba(224, 241, 255, 0.92) 48%, rgba(203, 232, 252, 0.88) 100%)',
              backdropFilter: 'blur(20px)',
            }}
            role="dialog"
            aria-modal="true"
            aria-label="Frost Pass"
          >
            {/* Subtle pale icy highlights */}
            <div
              className="fixed inset-0 pointer-events-none"
              style={{
                background:
                  'radial-gradient(circle at 82% 14%, rgba(255,255,255,0.75), transparent 46%), radial-gradient(circle at 14% 88%, rgba(165,216,250,0.42), transparent 52%)',
              }}
            />

            {/* Top Navigation Bar */}
            <header className="relative z-10 flex items-center justify-between gap-3 px-4 sm:px-7 pt-4 pb-3 border-b border-sky-200/70 bg-white/45 backdrop-blur-md shrink-0">
              <div className="flex items-center gap-3 min-w-0">
                <button
                  type="button"
                  onClick={onClose}
                  aria-label="Kembali ke Settings"
                  className="w-10 h-10 rounded-full bg-white/75 hover:bg-white border border-sky-200/90 text-[#0b2545] flex items-center justify-center transition-colors cursor-pointer shrink-0 focus-visible:outline-2 focus-visible:outline-[#0f5c94]"
                >
                  <ArrowLeft size={20} strokeWidth={2.2} />
                </button>
                <div className="flex items-center gap-2 min-w-0">
                  <Snowflake size={20} className="text-[#0f5c94] shrink-0" strokeWidth={2.2} />
                  <h1 className="text-lg sm:text-xl font-bold text-[#0b2545] tracking-tight whitespace-nowrap truncate">
                    Frost Pass
                  </h1>
                </div>
              </div>

              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => setIsMiniGameOpen(true)}
                  className="h-10 px-4 rounded-xl bg-[#0f5c94] hover:bg-[#0c4a78] active:scale-[0.98] text-white text-xs sm:text-sm font-semibold inline-flex items-center gap-2 transition-all cursor-pointer shadow-xs whitespace-nowrap focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#0f5c94]"
                >
                  <Gamepad2 size={16} strokeWidth={2.2} />
                  <span>Mini Game</span>
                </button>

                {isAdmin && (
                  <button
                    type="button"
                    onClick={() => setIsResetConfirmOpen(true)}
                    aria-label="Reset progres Frost Pass"
                    className="h-10 px-3 rounded-xl bg-white/75 hover:bg-white border border-sky-200/90 text-[#255378] hover:text-[#0b2545] text-xs font-semibold inline-flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap"
                  >
                    <RotateCcw size={14} strokeWidth={2.2} />
                    <span className="hidden sm:inline">Reset</span>
                  </button>
                )}
              </div>
            </header>

            {/* Main Frosted Content */}
            <main className="relative z-10 flex-1 w-full max-w-5xl mx-auto px-5 sm:px-8 py-6 sm:py-10 flex flex-col gap-8">
              {/* Hero Progress Card (translucent white-blue frosted glass) */}
              <section
                className="rounded-3xl p-6 sm:p-8 border border-white/90 shadow-[0_14px_40px_rgba(15,92,148,0.09)]"
                style={{
                  background:
                    'linear-gradient(145deg, rgba(255,255,255,0.78) 0%, rgba(224,242,254,0.58) 100%)',
                  backdropFilter: 'blur(16px)',
                }}
              >
                <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
                  <div>
                    <p className="text-xs font-semibold text-[#255378]">
                      Progres saat ini · 10 Level
                    </p>
                    <h2 className="text-3xl sm:text-4xl font-bold text-[#0b2545] tracking-tight mt-1 tabular-nums">
                      Level {progress.level}
                      <span className="text-xl sm:text-2xl font-medium text-[#255378]/75">
                        {' '}
                        / {FROST_MAX_LEVEL}
                      </span>
                    </h2>
                  </div>

                  <div className="text-left sm:text-right font-mono tabular-nums">
                    <p className="text-lg sm:text-xl font-bold text-[#0f5c94]">
                      {formatFrostXp(progress.totalXp)} XP
                    </p>
                    <p className="text-xs text-[#255378] mt-0.5">
                      {progress.isMaxLevel
                        ? 'Level maksimal tercapai'
                        : `Kurang ${formatFrostXp(progress.remainingToNext)} XP ke Level ${progress.level + 1}`}
                    </p>
                  </div>
                </div>

                {/* Progress Bar */}
                <div className="mt-6">
                  <div className="flex items-center justify-between text-xs font-medium text-[#255378] mb-2 font-mono tabular-nums">
                    <span>
                      {progress.isMaxLevel
                        ? 'Level 10 selesai'
                        : `Level ${progress.level} ke ${progress.level + 1}`}
                    </span>
                    <span>
                      {formatFrostXp(progress.currentLevelXp)} /{' '}
                      {formatFrostXp(progress.nextLevelXpRequired)} XP
                    </span>
                  </div>
                  <div className="h-3.5 w-full rounded-full bg-white/80 border border-sky-200/80 overflow-hidden">
                    <div
                      className="h-full rounded-full transition-all duration-300"
                      style={{
                        width: `${progress.progressPercent}%`,
                        background:
                          'linear-gradient(90deg, #56ade3 0%, #0f5c94 100%)',
                      }}
                    />
                  </div>
                </div>

                <div className="mt-4 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-[#255378] tabular-nums">
                  <span>Total ke Level 10: {formatFrostXp(FROST_TOTAL_XP)} XP</span>
                  <span aria-hidden="true">·</span>
                  <span>Mini game dimainkan: {frostState.gamesPlayed}</span>
                </div>
              </section>

              {/* 10-Level Horizontal Scrollable Track */}
              <section>
                <div className="flex items-baseline justify-between gap-2 mb-3">
                  <h3 className="text-base sm:text-lg font-bold text-[#0b2545] tracking-tight">
                    Jalur Level 1 – 10
                  </h3>
                  <span className="text-xs text-[#255378]">
                    Geser ke samping untuk melihat semua level
                  </span>
                </div>

                <div
                  className="overflow-x-auto no-scrollbar rounded-3xl border border-white/85 px-4 sm:px-6 py-7"
                  style={{
                    background: 'rgba(255, 255, 255, 0.56)',
                    backdropFilter: 'blur(14px)',
                  }}
                >
                  <div className="flex items-start min-w-max">
                    {levels.map((lvl, idx) => {
                      const segmentDone = lvl.num < progress.level;
                      const segmentFill =
                        lvl.num === progress.level && !progress.isMaxLevel
                          ? progress.progressPercent
                          : 0;

                      return (
                        <div key={lvl.num} className="flex items-start">
                          <div className="flex flex-col items-center w-[98px] sm:w-[112px] shrink-0">
                            <div className="relative flex items-center justify-center w-[68px] h-[68px]">
                              <div
                                className={`w-[68px] h-[68px] rounded-full flex items-center justify-center font-mono text-2xl font-bold transition-transform duration-200 ${
                                  lvl.isCurrent
                                    ? 'bg-[#0f5c94] text-white ring-4 ring-[#7cc4ee]/65 shadow-[0_10px_24px_rgba(15,92,148,0.28)]'
                                    : lvl.reached
                                      ? 'bg-[#e3f3ff] text-[#0f5c94] border-2 border-[#0f5c94]/70'
                                      : 'bg-white/70 text-[#60829d] border border-sky-200/90'
                                }`}
                              >
                                {lvl.isUnlocked ? lvl.num : <Lock size={20} strokeWidth={2.2} />}
                              </div>

                              {lvl.num < progress.level && (
                                <span
                                  aria-hidden="true"
                                  className="absolute -top-0.5 -right-0.5 w-6 h-6 rounded-full bg-[#0f5c94] border-2 border-white text-white flex items-center justify-center shadow-xs"
                                >
                                  <Check size={12} strokeWidth={3} />
                                </span>
                              )}
                            </div>

                            <span
                              className={`mt-2.5 text-sm font-bold ${
                                lvl.isUnlocked ? 'text-[#0b2545]' : 'text-[#5b7e99]'
                              }`}
                            >
                              Level {lvl.num}
                            </span>
                            <span className="mt-0.5 text-[11px] font-mono text-[#255378] tabular-nums text-center">
                              {lvl.stepToReach
                                ? `${formatFrostXp(lvl.stepToReach.xpRequired)} XP`
                                : 'Mulai'}
                            </span>
                          </div>

                          {idx < levels.length - 1 && (
                            <div
                              aria-hidden="true"
                              className="flex items-center h-[68px] w-[52px] sm:w-[64px] -mx-2 shrink-0"
                            >
                              <div className="relative w-full h-1.5 rounded-full bg-sky-200/70 overflow-hidden">
                                {segmentDone ? (
                                  <div className="h-full w-full bg-[#0f5c94]" />
                                ) : segmentFill > 0 ? (
                                  <div
                                    className="h-full bg-[#0f5c94] transition-all duration-300"
                                    style={{ width: `${segmentFill}%` }}
                                  />
                                ) : null}
                              </div>
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </div>
              </section>

              {/* Exact XP Requirements Breakdown */}
              <section>
                <h3 className="text-base sm:text-lg font-bold text-[#0b2545] tracking-tight mb-3">
                  Daftar kebutuhan XP
                </h3>
                <div
                  className="rounded-3xl border border-white/85 overflow-hidden divide-y divide-sky-200/60"
                  style={{
                    background: 'rgba(255, 255, 255, 0.62)',
                    backdropFilter: 'blur(14px)',
                  }}
                >
                  {FROST_LEVEL_STEPS.map((step) => {
                    const done = frostState.totalXp >= step.cumulativeEnd;
                    const active =
                      !done &&
                      frostState.totalXp >= step.cumulativeStart &&
                      progress.level === step.fromLevel;
                    const stepXpCurrent = done
                      ? step.xpRequired
                      : active
                        ? frostState.totalXp - step.cumulativeStart
                        : 0;

                    return (
                      <div
                        key={step.fromLevel}
                        className={`flex items-center justify-between gap-4 px-5 py-3.5 text-sm ${
                          active ? 'bg-[#e6f4ff]/75' : ''
                        }`}
                      >
                        <div className="flex items-center gap-3 min-w-0">
                          <span
                            className={`font-semibold ${
                              done || active ? 'text-[#0b2545]' : 'text-[#4e728e]'
                            }`}
                          >
                            {step.label}
                          </span>
                          {done && (
                            <span className="text-xs font-medium text-[#0f5c94]">
                              Selesai
                            </span>
                          )}
                          {active && (
                            <span className="text-xs font-medium text-[#0f5c94]">
                              Aktif
                            </span>
                          )}
                        </div>

                        <div className="font-mono text-xs sm:text-sm font-semibold text-[#0f5c94] tabular-nums whitespace-nowrap">
                          {active
                            ? `${formatFrostXp(stepXpCurrent)} / ${formatFrostXp(step.xpRequired)} XP`
                            : `${formatFrostXp(step.xpRequired)} XP`}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </section>

              {/* Inline notice */}
              <div className="h-8 flex items-center justify-center">
                {inlineNotice && (
                  <p className="text-xs font-semibold text-[#0b2545] bg-white/85 border border-sky-200 px-4 py-1.5 rounded-full shadow-xs">
                    {inlineNotice}
                  </p>
                )}
              </div>
            </main>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Full-screen Mini Game Hub */}
      <FrostMiniGameHub
        isOpen={isMiniGameOpen}
        onClose={() => setIsMiniGameOpen(false)}
        frostState={frostState}
        onStateChange={(next) => setFrostState(next)}
        onNotify={triggerNotice}
      />

      {/* Admin-only Reset confirmation popup */}
      {typeof document !== 'undefined' &&
        createPortal(
          <AnimatePresence>
            {isResetConfirmOpen && isAdmin && (
              <motion.div
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                transition={{ duration: 0.16 }}
                onClick={() => setIsResetConfirmOpen(false)}
                className="fixed inset-0 z-[9999] bg-slate-950/45 backdrop-blur-sm flex items-center justify-center p-4"
                role="dialog"
                aria-modal="true"
                aria-label="Konfirmasi reset Frost Pass"
              >
                <motion.div
                  initial={{ y: 12, opacity: 0, scale: 0.96 }}
                  animate={{ y: 0, opacity: 1, scale: 1 }}
                  exit={{ y: 8, opacity: 0, scale: 0.96 }}
                  transition={{ duration: 0.16 }}
                  onClick={(e) => e.stopPropagation()}
                  className="w-full max-w-sm rounded-3xl bg-white/95 border border-sky-200 p-6 shadow-2xl text-[#0b2545]"
                >
                  <div className="flex items-start justify-between gap-3">
                    <h3 className="text-lg font-bold tracking-tight">
                      Reset Frost Pass?
                    </h3>
                    <button
                      type="button"
                      onClick={() => setIsResetConfirmOpen(false)}
                      aria-label="Tutup dialog"
                      className="w-8 h-8 rounded-full bg-sky-50 hover:bg-sky-100 text-[#0b2545] flex items-center justify-center cursor-pointer"
                    >
                      <X size={16} />
                    </button>
                  </div>
                  <p className="text-sm text-[#255378] mt-2 leading-relaxed">
                    Semua XP dan rekor mini game Frost Pass akan dikembalikan ke Level 1 (0 XP).
                  </p>
                  <div className="mt-5 flex items-center gap-2.5">
                    <button
                      type="button"
                      onClick={() => setIsResetConfirmOpen(false)}
                      className="flex-1 h-10 rounded-xl bg-sky-50 hover:bg-sky-100 text-[#0b2545] text-sm font-semibold cursor-pointer"
                    >
                      Batal
                    </button>
                    <button
                      type="button"
                      onClick={handleConfirmReset}
                      className="flex-1 h-10 rounded-xl bg-[#0f5c94] hover:bg-[#0c4a78] text-white text-sm font-semibold cursor-pointer"
                    >
                      Reset
                    </button>
                  </div>
                </motion.div>
              </motion.div>
            )}
          </AnimatePresence>,
          document.body
        )}
    </>
  );
}
