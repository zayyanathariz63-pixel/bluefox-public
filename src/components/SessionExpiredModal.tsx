import React from 'react';
import { ShieldAlert, LogIn, ArrowUpRight } from 'lucide-react';
import { useLanguage } from '../lib/i18n';

interface SessionExpiredModalProps {
  isOpen: boolean;
  reason?: 'session_lost' | 'login_required';
  onRelogin: () => void;
  onBackToLanding?: () => void;
}

export function SessionExpiredModal({
  isOpen,
  reason = 'session_lost',
  onRelogin,
  onBackToLanding,
}: SessionExpiredModalProps) {
  const { lang } = useLanguage();
  const isId = lang === 'id';

  if (!isOpen) return null;

  const isLoginRequired = reason === 'login_required';

  const title = isLoginRequired
    ? isId
      ? 'Perlu Login'
      : 'Login Required'
    : isId
      ? 'Sesi Berakhir'
      : 'Session Ended';

  const description = isLoginRequired
    ? isId
      ? 'Silakan login kembali ke TMPA untuk mulai menggunakan Bluefox.'
      : 'Please log back in to TMPA to start using Bluefox.'
    : isId
      ? 'Sesi akun Anda telah berakhir. Silakan login kembali ke TMPA untuk melanjutkan.'
      : 'Your account session has ended. Please log back in to TMPA to continue.';

  return (
    <div
      className="fixed inset-0 z-[100] flex items-center justify-center p-4 bg-slate-950/75 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-labelledby="session-expired-title"
    >
      <div className="w-full max-w-sm rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-2xl p-5 text-left">
        <div className="flex items-start gap-3.5">
          <div className="w-10 h-10 rounded-xl bg-rose-50 dark:bg-rose-950/60 border border-rose-200 dark:border-rose-800/70 text-rose-600 dark:text-rose-400 flex items-center justify-center shrink-0">
            <ShieldAlert size={20} />
          </div>
          <div className="min-w-0 flex-1">
            <h2
              id="session-expired-title"
              className="text-base font-bold text-slate-900 dark:text-slate-100 leading-snug"
            >
              {title}
            </h2>
            <p className="text-xs text-slate-600 dark:text-slate-400 mt-1.5 leading-relaxed">
              {description}
            </p>
          </div>
        </div>

        <div className="mt-5 flex flex-col gap-2">
          <button
            type="button"
            onClick={onRelogin}
            className="w-full flex items-center justify-center gap-2 py-2.5 px-4 rounded-xl bg-blue-600 hover:bg-blue-700 active:bg-blue-800 text-white text-sm font-semibold transition-colors shadow-sm cursor-pointer"
          >
            <LogIn size={16} />
            <span>
              {isId ? 'Login kembali ke TMPA' : 'Log back in to TMPA'}
            </span>
            <ArrowUpRight size={15} />
          </button>

          {onBackToLanding && (
            <button
              type="button"
              onClick={onBackToLanding}
              className="w-full py-2 px-3 rounded-xl text-xs font-medium text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
            >
              {isId ? 'Kembali ke Beranda' : 'Back to Home'}
            </button>
          )}
        </div>
      </div>
    </div>
  );
}

export default SessionExpiredModal;
