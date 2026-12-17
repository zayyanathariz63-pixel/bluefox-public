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

      const user = session.user;
      const displayName =
        (user.user_metadata?.display_name as string | undefined) ||
        (user.user_metadata?.full_name as string | undefined) ||
        (user.user_metadata?.name as string | undefined) ||
        user.email?.split('@')[0] ||
        'Member';

      if (active) setStatusText('Memverifikasi kapasitas room (maksimal 4 orang)...');

      // Cek apakah room ada
      const { data: room, error: roomErr } = await supabase
        .from('live_chat_rooms')
        .select('id')
        .eq('id', roomId)
        .maybeSingle();

      if (roomErr || !room) {
        if (active) setErrorMsg('Room Live Chat tidak ditemukan atau sudah berakhir.');
        return;
      }

      // Cek apakah user sudah terdaftar di room ini
      const { data: existingMember } = await supabase
        .from('live_chat_members')
        .select('id')
        .eq('room_id', roomId)
        .eq('user_id', user.id)
        .maybeSingle();

      if (existingMember) {
        if (active) onJoinedRoom(roomId);
        return;
      }

      // Hitung jumlah anggota saat ini (maks 4 orang: 1 host + 3 guest)
      const { count, error: countErr } = await supabase
        .from('live_chat_members')
        .select('*', { count: 'exact', head: true })
        .eq('room_id', roomId);

      if (countErr) {
        if (active) setErrorMsg('Gagal memeriksa kapasitas room.');
        return;
      }

      if ((count ?? 0) >= 4) {
        if (active) setErrorMsg('Room sudah penuh. Kapasitas maksimal adalah 4 orang.');
        return;
      }

      if (active) setStatusText('Bergabung ke dalam room Live Chat...');

      const { error: insertErr } = await supabase
        .from('live_chat_members')
        .insert({
          room_id: roomId,
          user_id: user.id,
          display_name: displayName,
          role: 'guest',
        });

      if (insertErr) {
        // Jika terjadi race condition duplikat member, anggap sudah tergabung
        if ((insertErr as any)?.code === '23505') {
          if (active) onJoinedRoom(roomId);
          return;
        }
        if (active) setErrorMsg('Gagal bergabung ke room. Silakan coba lagi.');
        return;
      }

      if (active) onJoinedRoom(roomId);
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
