import { useState, useEffect } from 'react';
import { createPortal } from 'react-dom';
import { ArrowLeft, Check, Gamepad2, Lock, RotateCcw, Snowflake, Sparkles, X } from 'lucide-react';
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
import { AppStyle, getAppStyle, setAppStyle } from '../lib/styleManager';
import { FrostMiniGameHub } from './frost/FrostMiniGameHub';

const FROST_FLAKES = [
  { left: '4%', size: 11, dur: '14s', delay: '-2s' },
  { left: '14%', size: 14, dur: '11s', delay: '-7s' },
  { left: '24%', size: 9, dur: '15s', delay: '-4s' },
  { left: '34%', size: 16, dur: '13s', delay: '-9s' },
  { left: '46%', size: 12, dur: '10s', delay: '-1s' },
  { left: '57%', size: 15, dur: '14s', delay: '-11s' },
  { left: '66%', size: 10, dur: '12s', delay: '-6s' },
  { left: '75%', size: 16, dur: '13s', delay: '-3s' },
  { left: '84%', size: 11, dur: '9s', delay: '-8s' },
  { left: '93%', size: 14, dur: '12s', delay: '-5s' },
];

interface FrostPassModalProps {
  isOpen: boolean;
  onClose: () => void;
  isAdmin: boolean;
  canAccess?: boolean;
  initialView?: 'pass' | 'mini-game';
  onViewChange?: (view: 'pass' | 'mini-game') => void;
  onNotify?: (message: string) => void;
}

export function FrostPassModal({
  isOpen,
  onClose,
  isAdmin,
  canAccess,
  initialView = 'pass',
  onViewChange,
  onNotify,
}: FrostPassModalProps) {
  const hasPassAccess = canAccess ?? isAdmin;
  const [frostState, setFrostState] = useState<FrostPassState>(() => getFrostPassState());
  const [isMiniGameOpen, setIsMiniGameOpen] = useState(() => isOpen && initialView === 'mini-game');
  const [isResetConfirmOpen, setIsResetConfirmOpen] = useState(false);
  const [inlineNotice, setInlineNotice] = useState<string | null>(null);
  const [activeStyle, setActiveStyle] = useState<AppStyle>(() => getAppStyle());

  useEffect(() => {
    const syncState = () => {
      setFrostState(getFrostPassState());
    };
    const syncStyle = () => {
      setActiveStyle(getAppStyle());
    };
    window.addEventListener(FROST_PASS_EVENT, syncState);
    window.addEventListener('storage', syncState);
    window.addEventListener('tmpa_app_style_changed', syncStyle);
    return () => {
      window.removeEventListener(FROST_PASS_EVENT, syncState);
      window.removeEventListener('storage', syncState);
      window.removeEventListener('tmpa_app_style_changed', syncStyle);
    };
  }, []);

  useEffect(() => {
    if (!isOpen) {
      setIsMiniGameOpen(false);
      setIsResetConfirmOpen(false);
    } else {
      setIsMiniGameOpen(initialView === 'mini-game');
    }
  }, [isOpen, initialView]);

  if (!hasPassAccess || !isOpen) return null;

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

  const levels = Array.from({ length: FROST_MAX_LEVEL }, (_, i) => {
    const num = i + 1;
    const stepToReach = FROST_LEVEL_STEPS.find((s) => s.toLevel === num) || null;
    const reached = num <= progress.level;
    const isCurrent = num === progress.level;
    const isDone = num < progress.level;

    return {
      num,
      reached,
      isCurrent,
      isDone,
      stepToReach,
    };
  });

  return (
    <>
      <div
        className="frost-screen-bg fixed inset-0 z-[70] flex flex-col overflow-y-auto overscroll-contain select-none"
        role="dialog"
        aria-modal="true"
        aria-label="Frost Pass"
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

        <div className="relative z-10 w-full max-w-[440px] sm:max-w-[680px] lg:max-w-4xl mx-auto flex flex-col min-h-dvh">
          {/* Icicle-trimmed Header */}
          <header className="frost-header sticky top-0 z-20 flex items-center gap-2 h-16 px-4 sm:px-6 shrink-0">
            <button
              type="button"
              onClick={onClose}
              aria-label="Kembali"
              className="frost-icon-btn w-[38px] h-[38px] rounded-[13px] grid place-items-center cursor-pointer shrink-0 transition-transform duration-100 focus-visible:outline-2 focus-visible:outline-[#105c92]"
            >
              <ArrowLeft size={18} strokeWidth={2.2} />
            </button>

            <h1 className="frost-heading flex-1 flex items-center gap-2 text-[17px] sm:text-xl font-bold tracking-tight whitespace-nowrap min-w-0">
              <span className="frost-snow-badge w-6 h-6 inline-flex items-center justify-center shrink-0">
                <Snowflake size={15} className="text-[#105c92]" strokeWidth={2.2} />
              </span>
              <span className="truncate">Frost Pass</span>
            </h1>

            <button
              type="button"
              onClick={() => {
                setIsMiniGameOpen(true);
                onViewChange?.('mini-game');
              }}
              className="frost-cta-btn h-[38px] px-3.5 rounded-[13px] text-xs sm:text-[13px] font-semibold inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0 transition-transform duration-100 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#105c92]"
            >
              <Gamepad2 size={16} strokeWidth={2.2} />
              <span>Mini Game</span>
            </button>

            {isAdmin && (
              <button
                type="button"
                onClick={() => setIsResetConfirmOpen(true)}
                aria-label="Reset progres Frost Pass"
                className="frost-icon-btn w-[38px] h-[38px] rounded-[13px] grid place-items-center cursor-pointer shrink-0 transition-transform duration-100 focus-visible:outline-2 focus-visible:outline-[#105c92]"
              >
                <RotateCcw size={16} strokeWidth={2.2} />
              </button>
            )}
          </header>

          {/* Main Content */}
          <main className="relative z-10 flex-1 px-5 pt-7 pb-14">
            {/* Snow-capped Progress Card */}
            <section className="frost-card rounded-[28px] px-6 py-6 sm:px-8 sm:py-7">
              <p className="text-[12px] font-semibold text-[#0a2540]">
                Progres saat ini · {FROST_MAX_LEVEL} Level
              </p>

              <p className="frost-heading text-[30px] sm:text-[34px] font-bold leading-tight tracking-tight mt-1 mb-5 tabular-nums">
                Level {progress.level}
                <small className="text-[19px] sm:text-[22px] font-medium ml-1">
                  /{FROST_MAX_LEVEL}
                </small>
              </p>

              <p className="font-mono text-[16px] sm:text-[18px] font-bold text-[#105c92] mb-1 tabular-nums">
                {formatFrostXp(progress.totalXp)} XP
              </p>
              <p className="font-mono text-[11px] sm:text-xs font-medium text-[#3d6783] leading-relaxed tabular-nums">
                {progress.isMaxLevel
                  ? 'Level maksimal tercapai'
                  : `Kurang ${formatFrostXp(progress.remainingToNext)} XP ke Level ${progress.level + 1}`}
              </p>

              <div className="flex items-center justify-between gap-2 font-mono text-[11px] sm:text-xs font-medium text-[#1f496b] mt-5 mb-2 tabular-nums">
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

              <div className="frost-bar h-[13px] w-full rounded-full bg-white border border-[#d5ebf9] overflow-hidden">
                <div
                  className="h-full rounded-full transition-all duration-300"
                  style={{
                    width: `${progress.progressPercent}%`,
                    background: 'linear-gradient(90deg, #105c92, #4aa3d8)',
                  }}
                />
              </div>

              <p className="text-[12px] text-[#2d5b7e] leading-relaxed mt-5 tabular-nums">
                Total ke Level {FROST_MAX_LEVEL}: {formatFrostXp(FROST_TOTAL_XP)} XP &nbsp;·
                <br className="sm:hidden" />
                <span className="hidden sm:inline">&nbsp;</span>
                Mini game dimainkan: {frostState.gamesPlayed}
              </p>
            </section>

            {/* Section Title */}
            <div className="flex items-center gap-3 mt-7 mb-5">
              <h2 className="frost-heading text-[15px] sm:text-lg font-bold leading-snug shrink-0">
                Jalur Level 1 – {FROST_MAX_LEVEL}
              </h2>
              <p className="text-[11px] sm:text-xs text-[#2d5b7e] leading-snug">
                Geser ke samping untuk melihat semua level
              </p>
            </div>

            {/* Snow-capped 10-Level Scrollable Track */}
            <div className="relative pt-1">
              <div className="frost-card rounded-[28px]">
                <div className="flex overflow-x-auto no-scrollbar px-2 py-7">
                  {levels.map((lvl, idx) => {
                    const connectorStyle = lvl.isDone
                      ? { background: '#105c92' }
                      : lvl.isCurrent && !progress.isMaxLevel
                        ? {
                            background: `linear-gradient(90deg, #105c92 ${progress.progressPercent}%, #c3e4fa ${progress.progressPercent}%)`,
                          }
                        : { background: '#c3e4fa' };

                    return (
                      <div
                        key={lvl.num}
                        className="relative flex-none w-[124px] sm:w-[132px] text-center"
                      >
                        {idx < levels.length - 1 && (
                          <span
                            aria-hidden="true"
                            className="absolute top-[29px] left-[calc(50%+36px)] w-[52px] sm:w-[60px] h-[6px] rounded-full"
                            style={connectorStyle}
                          />
                        )}

                        <div
                          className={`relative mx-auto mb-3 w-[65px] h-[65px] rounded-full grid place-items-center text-[22px] font-bold font-mono tabular-nums ${
                            lvl.isCurrent
                              ? 'frost-node-dot-now'
                              : lvl.isDone
                                ? 'frost-node-dot bg-[#f8fcff] border-[1.5px] border-[#105c92] text-[#105c92]'
                                : 'frost-node-dot bg-[#f8fcff] border-[1.5px] border-[#cfe8f8] text-[#52809f]'
                          }`}
                        >
                          {lvl.reached ? lvl.num : <Lock size={19} strokeWidth={2.2} />}

                          {lvl.isDone && (
                            <span
                              aria-hidden="true"
                              className="frost-node-dot absolute -right-0.5 -top-0.5 w-[21px] h-[21px] rounded-full bg-[#105c92] text-white grid place-items-center"
                            >
                              <Check size={12} strokeWidth={3} />
                            </span>
                          )}
                        </div>

                        <b
                          className={`block text-[13px] ${
                            lvl.reached ? 'text-[#0a2540]' : 'text-[#52809f]'
                          }`}
                        >
                          Level {lvl.num}
                        </b>
                        <span className="font-mono text-[11px] font-medium text-[#3d6783] tabular-nums">
                          {lvl.stepToReach
                            ? `${formatFrostXp(lvl.stepToReach.xpRequired)} XP`
                            : 'Mulai'}
                        </span>
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>

            {/* Level 10 Final Reward Card */}
            <section className="frost-card rounded-[28px] px-6 py-5 mt-6 flex flex-col sm:flex-row sm:items-center gap-4">
              <div
                className="w-12 h-12 rounded-2xl border border-[#73b4da] grid place-items-center shrink-0"
                style={{
                  background: progress.isMaxLevel
                    ? 'linear-gradient(135deg, #105c92, #4aa3d8)'
                    : '#e8f4fd',
                }}
              >
                {progress.isMaxLevel ? (
                  <Sparkles size={20} className="text-white" strokeWidth={2.2} />
                ) : (
                  <Lock size={19} className="text-[#52809f]" strokeWidth={2.2} />
                )}
              </div>

              <div className="flex-1 min-w-0">
                <p className="font-mono text-[11px] font-semibold text-[#105c92] tabular-nums">
                  Hadiah Level {FROST_MAX_LEVEL} · {progress.isMaxLevel ? 'Terbuka' : 'Terkunci'}
                </p>
                <h3 className="frost-heading-sm text-[17px] font-bold leading-snug tracking-tight mt-0.5">
                  Style winter 2026 bluefox
                </h3>
                <p className="text-[12px] text-[#2d5b7e] leading-relaxed mt-0.5">
                  {progress.isMaxLevel
                    ? 'Selamat! Kamu sudah bisa memakai tampilan musim dingin eksklusif ini.'
                    : `Selesaikan hingga ${formatFrostXp(FROST_TOTAL_XP)} XP untuk membuka tampilan musim dingin.`}
                </p>
              </div>

              {progress.isMaxLevel ? (
                <button
                  type="button"
                  disabled={activeStyle === 'winter_2026_bluefox'}
                  onClick={() => {
                    setAppStyle('winter_2026_bluefox');
                    setActiveStyle('winter_2026_bluefox');
                    triggerNotice('Style winter 2026 bluefox berhasil diterapkan!');
                  }}
                  className={
                    activeStyle === 'winter_2026_bluefox'
                      ? 'h-[40px] px-4 rounded-[14px] text-xs font-semibold bg-[#e6f3fc] text-[#105c92] border border-[#b7dcf4] inline-flex items-center justify-center gap-1.5 shrink-0 cursor-default'
                      : 'frost-cta-btn h-[40px] px-4 rounded-[14px] text-xs font-semibold inline-flex items-center justify-center gap-1.5 shrink-0 cursor-pointer transition-transform duration-100 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#105c92]'
                  }
                >
                  {activeStyle === 'winter_2026_bluefox' ? (
                    <>
                      <Check size={14} strokeWidth={2.8} />
                      <span>Aktif</span>
                    </>
                  ) : (
                    <span>Terapkan Style</span>
                  )}
                </button>
              ) : (
                <span className="h-[36px] px-3.5 rounded-[12px] text-xs font-semibold font-mono bg-[#e8f4fd] text-[#52809f] border border-[#cfe8f8] inline-flex items-center justify-center gap-1.5 shrink-0 tabular-nums">
                  <Lock size={13} strokeWidth={2.2} />
                  <span>Lv. {FROST_MAX_LEVEL}</span>
                </span>
              )}
            </section>

            {/* Inline notice */}
            <div className="h-10 mt-5 flex items-center justify-center">
              {inlineNotice && (
                <p className="text-xs font-semibold text-[#0a2540] bg-white border border-[#cfe8fb] px-4 py-1.5 rounded-full shadow-xs">
                  {inlineNotice}
                </p>
              )}
            </div>
          </main>
        </div>
      </div>

      {/* Full-screen Mini Game Hub */}
      <FrostMiniGameHub
        isOpen={isMiniGameOpen}
        onClose={() => {
          setIsMiniGameOpen(false);
          onViewChange?.('pass');
        }}
        frostState={frostState}
        isAdmin={isAdmin}
        onStateChange={(next) => setFrostState(next)}
        onNotify={triggerNotice}
      />

      {/* Admin-only Reset confirmation popup */}
      {typeof document !== 'undefined' &&
        isResetConfirmOpen &&
        isAdmin &&
        createPortal(
          <div
            onClick={() => setIsResetConfirmOpen(false)}
            className="fixed inset-0 z-[9999] bg-slate-950/45 flex items-center justify-center p-4"
            role="dialog"
            aria-modal="true"
            aria-label="Konfirmasi reset Frost Pass"
          >
            <div
              onClick={(e) => e.stopPropagation()}
              className="frost-card w-full max-w-sm rounded-3xl p-6 text-[#0a2540]"
            >
              <div className="flex items-start justify-between gap-3">
                <h3 className="frost-heading-sm text-lg font-bold tracking-tight">
                  Reset Frost Pass?
                </h3>
                <button
                  type="button"
                  onClick={() => setIsResetConfirmOpen(false)}
                  aria-label="Tutup dialog"
                  className="w-8 h-8 rounded-full bg-[#eef7ff] text-[#0a2540] flex items-center justify-center cursor-pointer"
                >
                  <X size={16} />
                </button>
              </div>
              <p className="text-sm text-[#2d5b7e] mt-2 leading-relaxed">
                Semua XP, rekor, dan jeda waktu mini game Frost Pass akan dikembalikan ke Level 1 (0 XP).
              </p>
              <div className="mt-5 flex items-center gap-2.5">
                <button
                  type="button"
                  onClick={() => setIsResetConfirmOpen(false)}
                  className="flex-1 h-10 rounded-xl bg-[#eef7ff] text-[#0a2540] text-sm font-semibold cursor-pointer"
                >
                  Batal
                </button>
                <button
                  type="button"
                  onClick={handleConfirmReset}
                  className="frost-cta-btn flex-1 h-10 rounded-xl text-sm font-semibold cursor-pointer"
                >
                  Reset
                </button>
              </div>
            </div>
          </div>,
          document.body
        )}
    </>
  );
}
