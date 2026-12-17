import React, { useEffect, useState } from 'react';
import { ArrowLeft, Loader2, ShieldAlert, Users } from 'lucide-react';
import { supabase } from '../lib/supabase';

interface LiveChatInvitePageProps {
  roomId: string;
  onJoinedRoom: (roomId: string) => void;
  onRedirectLogin: (redirectPath: string) => void;
  onBackToHome?: () => void;
}

export const LiveChatInvitePage: React.FC<LiveChatInvitePageProps> = ({
  roomId,
  onJoinedRoom,
  onRedirectLogin,
  onBackToHome,
}) => {
  const [statusText, setStatusText] = useState<string>('Memeriksa undangan room...');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    let active = true;

    async function handleInvite() {
      if (!roomId) {
        if (active) setErrorMsg('ID room tidak ditemukan pada tautan undangan.');
        return;
      }

      const {
        data: { session },
      } = await supabase.auth.getSession();

      if (!session?.user) {
        onRedirectLogin(`/invite/live-chat/${encodeURIComponent(roomId)}`);
        return;
      }

      if (active) setStatusText('Memverifikasi akses dan bergabung ke room...');

      try {
        const { data, error } = await supabase.functions.invoke('join-live-chat', {
          body: { room_id: roomId },
        });

        if (error || !data?.success) {
          let serverErrorMsg: string | undefined = data?.error;
          if (!serverErrorMsg && (error as any)?.context && typeof (error as any).context.json === 'function') {
            try {
              const parsedErr = await (error as any).context.json();
              if (parsedErr?.error) serverErrorMsg = String(parsedErr.error);
            } catch {}
          }
          if (active) {
            setErrorMsg(
              serverErrorMsg ||
                error?.message ||
                'Tidak dapat bergabung ke room Live Chat ini.'
            );
          }
          return;
        }

        if (active) {
          onJoinedRoom(roomId);
        }
      } catch (err: any) {
        if (active) {
          setErrorMsg(err?.message || 'Tidak dapat bergabung ke room Live Chat ini.');
        }
      }
    }

    handleInvite();

    return () => {
      active = false;
    };
  }, [roomId, onJoinedRoom, onRedirectLogin]);

  return (
    <div className="min-h-dvh bg-slate-950 text-slate-100 flex items-center justify-center p-4 font-sans">
      <div className="w-full max-w-md rounded-2xl bg-slate-900 border border-slate-800 p-6 sm:p-8 shadow-2xl text-center space-y-5">
        <div className="mx-auto w-12 h-12 rounded-xl bg-blue-600/15 border border-blue-500/30 flex items-center justify-center text-blue-400">
          {errorMsg ? <ShieldAlert className="w-6 h-6 text-rose-400" /> : <Users className="w-6 h-6" />}
        </div>

        <div className="space-y-1.5">
          <h1 className="text-lg font-semibold text-white tracking-tight">
            Bluefox Live Chat
          </h1>
          <p className="text-xs text-slate-400 font-mono">
            Room: {roomId || '-'}
          </p>
        </div>

        {errorMsg ? (
          <div className="space-y-4">
            <div className="rounded-xl bg-rose-950/50 border border-rose-500/30 px-4 py-3 text-sm text-rose-200 leading-relaxed">
              {errorMsg}
            </div>
            {onBackToHome && (
              <button
                type="button"
                onClick={onBackToHome}
                className="w-full inline-flex items-center justify-center gap-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-100 text-sm font-medium px-4 py-2.5 transition-colors cursor-pointer"
              >
                <ArrowLeft className="w-4 h-4" />
                <span>Kembali ke Bluefox</span>
              </button>
            )}
          </div>
        ) : (
          <div className="flex items-center justify-center gap-2.5 text-sm text-slate-300 py-2">
            <Loader2 className="w-4 h-4 animate-spin text-blue-400 shrink-0" />
            <span>{statusText}</span>
          </div>
        )}
      </div>
    </div>
  );
};

export default LiveChatInvitePage;
