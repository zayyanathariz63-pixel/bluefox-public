import { motion, AnimatePresence } from 'motion/react';
import { Rocket, Volume2, VolumeX, FileText, CheckCircle2, Clock, Eye } from 'lucide-react';
import { AudioSecondStatus } from '../types';
import { PdfProgressStep } from '../lib/mediaProcessor';

interface MediaExtractProgressModalProps {
  isOpen: boolean;
  progress: number;
  status: string;
  subStatus?: string;
  fileName?: string;
  audioTimeline?: AudioSecondStatus[];
  pdfSteps?: PdfProgressStep[];
}

export function MediaExtractProgressModal({
  isOpen,
  progress,
  status,
  subStatus,
  fileName,
  audioTimeline,
  pdfSteps,
}: MediaExtractProgressModalProps) {
  const clampedProgress = Math.max(0, Math.min(100, Math.round(progress)));
  const yesCount = audioTimeline ? audioTimeline.filter((t) => t.status === 'YES AUDIO').length : 0;
  const noCount = audioTimeline ? audioTimeline.filter((t) => t.status === 'NO AUDIO').length : 0;
  const donePdfCount = pdfSteps ? pdfSteps.filter((s) => s.status === 'DONE' || s.status === 'SCAN').length : 0;

  return (
    <AnimatePresence>
      {isOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 sm:p-6 select-none">
          {/* Latar belakang abu-abu */}
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 bg-slate-500/75 dark:bg-slate-800/80 backdrop-blur-sm"
          />

          {/* Popup di bagian tengah dengan roket terbang & progress bar + daftar status */}
          <motion.div
            initial={{ opacity: 0, scale: 0.92, y: 16 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.92, y: 16 }}
            transition={{ type: 'spring', damping: 24, stiffness: 300 }}
            className="relative z-10 w-full max-w-md bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-3xl p-6 sm:p-7 shadow-2xl text-center overflow-hidden"
          >
            {/* Area Roket Terbang */}
            <div className="relative h-24 flex items-center justify-center mb-3">
              {/* Garis angin/kecepatan vertikal halus */}
              <motion.div
                animate={{ y: [0, 18], opacity: [0.2, 0.7, 0] }}
                transition={{ repeat: Infinity, duration: 0.7, ease: 'linear' }}
                className="absolute left-1/3 top-3 w-0.5 h-6 rounded-full bg-slate-300 dark:bg-slate-600"
              />
              <motion.div
                animate={{ y: [0, 22], opacity: [0.2, 0.6, 0] }}
                transition={{ repeat: Infinity, duration: 0.55, delay: 0.25, ease: 'linear' }}
                className="absolute right-1/3 top-5 w-0.5 h-5 rounded-full bg-slate-300 dark:bg-slate-600"
              />

              {/* Roket Terbang */}
              <motion.div
                animate={{
                  y: [-5, 5, -5],
                  rotate: [-2, 2, -2],
                }}
                transition={{
                  repeat: Infinity,
                  duration: 1.4,
                  ease: 'easeInOut',
                }}
                className="relative flex flex-col items-center"
              >
                <div className="w-14 h-14 rounded-2xl bg-blue-50 dark:bg-blue-950/70 border border-blue-200 dark:border-blue-800 flex items-center justify-center text-blue-600 dark:text-blue-400 shadow-sm">
                  <Rocket size={30} className="-rotate-45" />
                </div>
                {/* Ekor pendorong roket */}
                <motion.div
                  animate={{
                    scaleY: [0.85, 1.35, 0.85],
                    opacity: [0.7, 1, 0.7],
                  }}
                  transition={{
                    repeat: Infinity,
                    duration: 0.35,
                    ease: 'easeInOut',
                  }}
                  className="w-3 h-3.5 mt-1 rounded-b-full bg-gradient-to-b from-amber-400 via-orange-500 to-transparent origin-top"
                />
              </motion.div>
            </div>

            {/* Keterangan Status */}
            <h3 className="text-sm sm:text-base font-bold text-slate-900 dark:text-white tracking-tight">
              {status || 'Mengekstrak Media...'}
            </h3>
            {fileName && (
              <p className="text-xs text-slate-500 dark:text-slate-400 truncate mt-1">
                {fileName}
              </p>
            )}

            {/* Bar Progres di bawah roket */}
            <div className="mt-4">
              <div className="w-full h-3 bg-slate-100 dark:bg-slate-800 rounded-full overflow-hidden border border-slate-200/80 dark:border-slate-700">
                <motion.div
                  className="h-full bg-blue-600 rounded-full"
                  initial={{ width: 0 }}
                  animate={{ width: `${clampedProgress}%` }}
                  transition={{ duration: 0.2, ease: 'easeOut' }}
                />
              </div>
              <div className="flex items-center justify-between gap-2 mt-2 text-xs font-mono tabular-nums">
                <span className="text-slate-500 dark:text-slate-400 truncate text-[11px]">
                  {subStatus || 'Memproses di perangkat...'}
                </span>
                <span className="font-bold text-blue-600 dark:text-blue-400 shrink-0">
                  {clampedProgress}%
                </span>
              </div>
            </div>

            {/* Daftar Tahap Konversi PDF ke JPG */}
            {pdfSteps && pdfSteps.length > 0 && (
              <div className="mt-4 pt-3 border-t border-slate-200 dark:border-slate-800 text-left">
                <div className="flex items-center justify-between gap-2 mb-2">
                  <span className="text-[11px] font-bold uppercase tracking-wider text-slate-600 dark:text-slate-300 flex items-center gap-1.5">
                    <FileText size={12} className="text-blue-600 dark:text-blue-400" />
                    Proses Konversi PDF ke JPG
                  </span>
                  <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-blue-50 dark:bg-blue-950/60 text-blue-700 dark:text-blue-300 border border-blue-200 dark:border-blue-800 text-[10px] font-mono font-semibold tabular-nums">
                    {donePdfCount}/{pdfSteps.length} TAHAP
                  </span>
                </div>

                <div className="max-h-36 overflow-y-auto rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/50 divide-y divide-slate-200/70 dark:divide-slate-800/70">
                  {pdfSteps.map((step) => {
                    const isDone = step.status === 'DONE';
                    const isScan = step.status === 'SCAN';
                    const isActive = step.status === 'PROCESSING';
                    return (
                      <div
                        key={step.id}
                        className="flex items-center justify-between gap-2 px-2.5 py-1.5 text-[11px] font-mono tabular-nums"
                      >
                        <div className="min-w-0 flex-1">
                          <span className="font-semibold text-slate-700 dark:text-slate-300 block truncate">
                            {step.label}
                          </span>
                          {step.detail && (
                            <span className="text-[10px] text-slate-400 block truncate">
                              {step.detail}
                            </span>
                          )}
                        </div>
                        <span
                          className={
                            isDone
                              ? 'inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-emerald-100/90 dark:bg-emerald-900/50 text-emerald-800 dark:text-emerald-300 font-bold text-[10px] shrink-0'
                              : isScan
                              ? 'inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-cyan-100/90 dark:bg-cyan-900/50 text-cyan-800 dark:text-cyan-300 font-bold text-[10px] shrink-0'
                              : isActive
                              ? 'inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-blue-100/90 dark:bg-blue-900/50 text-blue-800 dark:text-blue-300 font-bold text-[10px] shrink-0'
                              : 'inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-slate-200/80 dark:bg-slate-800 text-slate-600 dark:text-slate-400 font-semibold text-[10px] shrink-0'
                          }
                        >
                          {isDone ? (
                            <CheckCircle2 size={10} />
                          ) : isScan ? (
                            <Eye size={10} />
                          ) : (
                            <Clock size={10} />
                          )}
                          {step.status === 'DONE'
                            ? 'SELESAI'
                            : step.status === 'SCAN'
                            ? 'PDF SCAN'
                            : step.status === 'PROCESSING'
                            ? 'PROSES'
                            : 'MENUNGGU'}
                        </span>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

            {/* Daftar Status Per Detik: YES AUDIO & NO AUDIO */}
            {audioTimeline && audioTimeline.length > 0 && (
              <div className="mt-4 pt-3 border-t border-slate-200 dark:border-slate-800 text-left">
                <div className="flex items-center justify-between gap-2 mb-2">
                  <span className="text-[11px] font-bold uppercase tracking-wider text-slate-600 dark:text-slate-300">
                    Deteksi Audio Per Detik
                  </span>
                  <div className="flex items-center gap-1.5 text-[10px] font-mono tabular-nums">
                    <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800 font-semibold">
                      <Volume2 size={11} />
                      {yesCount} YES
                    </span>
                    <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-400 border border-slate-200 dark:border-slate-700 font-semibold">
                      <VolumeX size={11} />
                      {noCount} NO
                    </span>
                  </div>
                </div>

                <div className="max-h-36 overflow-y-auto rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/50 divide-y divide-slate-200/70 dark:divide-slate-800/70">
                  {audioTimeline.map((pt) => {
                    const isYes = pt.status === 'YES AUDIO';
                    return (
                      <div
                        key={pt.detik}
                        className="flex items-center justify-between px-2.5 py-1.5 text-[11px] font-mono tabular-nums"
                      >
                        <div className="flex items-center gap-2 text-slate-700 dark:text-slate-300">
                          <span className="font-semibold">Detik {pt.detik}</span>
                          <span className="text-slate-400">({pt.timestamp})</span>
                        </div>
                        <span
                          className={
                            isYes
                              ? 'inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-emerald-100/90 dark:bg-emerald-900/50 text-emerald-800 dark:text-emerald-300 font-bold text-[10px]'
                              : 'inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-slate-200/80 dark:bg-slate-800 text-slate-600 dark:text-slate-400 font-semibold text-[10px]'
                          }
                        >
                          {isYes ? <Volume2 size={10} /> : <VolumeX size={10} />}
                          {pt.status}
                        </span>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
}
