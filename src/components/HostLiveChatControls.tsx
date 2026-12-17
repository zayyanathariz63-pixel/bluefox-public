import React, { useState } from 'react';
import { DoorClosed, Loader2, Shield, UserMinus, Users } from 'lucide-react';
import { supabase } from '../lib/supabase';

export interface LiveMemberItem {
  user_id: string;
  display_name: string;
  role: 'host' | 'guest';
}

interface HostControlsProps {
  roomId: string;
  isHost: boolean;
  isRoomClosed: boolean;
  members: LiveMemberItem[];
  onRoomClosedLocal: () => void;
  onMemberKickedLocal: (kickedUserId: string, unlockedRoom: boolean) => void;
}

async function extractInvokeErrorMessage(error: any, fallback: string): Promise<string> {
  try {
    const ctx = error?.context;
    if (ctx && typeof ctx.json === 'function') {
      const parsed = await ctx.json();
      if (parsed?.error) return String(parsed.error);
      if (parsed?.message) return String(parsed.message);
    }
  } catch {
    // Abaikan kegagalan parse JSON dari error context
  }
  return error?.message || fallback;
}

export const HostLiveChatControls: React.FC<HostControlsProps> = ({
  roomId,
  isHost,
  isRoomClosed,
  members,
  onRoomClosedLocal,
  onMemberKickedLocal,
}) => {
  const [showMembersDrawer, setShowMembersDrawer] = useState<boolean>(false);
  const [busyUserId, setBusyUserId] = useState<string | null>(null);
  const [isClosingRoom, setIsClosingRoom] = useState<boolean>(false);
  const [actionError, setActionError] = useState<string | null>(null);

  const handleKickGuest = async (targetUserId: string) => {
    if (!isHost || isRoomClosed || busyUserId) return;
    setActionError(null);
    setBusyUserId(targetUserId);

    try {
      const { data, error } = await supabase.functions.invoke('manage-live-chat', {
        body: {
          room_id: roomId,
          action: 'kick_guest',
          target_user_id: targetUserId,
        },
      });

      if (error) {
        const msg = await extractInvokeErrorMessage(error, 'Gagal mengeluarkan guest.');
        throw new Error(msg);
      }

      onMemberKickedLocal(targetUserId, Boolean(data?.unlocked_room));
    } catch (err) {
      setActionError(
        err instanceof Error ? err.message : 'Terjadi kesalahan saat kick guest.'
      );
    } finally {
      setBusyUserId(null);
    }
  };

  const handleCloseRoom = async () => {
    if (!isHost || isRoomClosed || isClosingRoom) return;
    setActionError(null);
    setIsClosingRoom(true);

    try {
      const { error } = await supabase.functions.invoke('manage-live-chat', {
        body: {
          room_id: roomId,
          action: 'close_room',
        },
      });

      if (error) {
        const msg = await extractInvokeErrorMessage(error, 'Gagal menutup room.');
        throw new Error(msg);
      }

      onRoomClosedLocal();
    } catch (err) {
      setActionError(
        err instanceof Error ? err.message : 'Terjadi kesalahan saat menutup room.'
      );
    } finally {
      setIsClosingRoom(false);
    }
  };

  if (!isHost) return null;

  return (
    <div className="relative">
      <div className="flex items-center gap-2">
        <button
          type="button"
          onClick={() => setShowMembersDrawer((prev) => !prev)}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium bg-zinc-800 hover:bg-zinc-700 border border-zinc-700 text-zinc-100 transition cursor-pointer whitespace-nowrap tabular-nums"
        >
          <Users className="w-3.5 h-3.5 text-sky-400" />
          <span>Peserta ({members.length}/4)</span>
        </button>

        <button
          type="button"
          disabled={isRoomClosed || isClosingRoom}
          onClick={handleCloseRoom}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium bg-red-500/15 hover:bg-red-500/25 text-red-300 border border-red-500/30 disabled:opacity-50 disabled:cursor-not-allowed transition cursor-pointer whitespace-nowrap"
        >
          {isClosingRoom ? (
            <Loader2 className="w-3.5 h-3.5 animate-spin" />
          ) : (
            <DoorClosed className="w-3.5 h-3.5" />
          )}
          <span>{isRoomClosed ? 'Room Ditutup' : 'Tutup Room'}</span>
        </button>
      </div>

      {showMembersDrawer && (
        <>
          <div
            className="fixed inset-0 z-20"
            onClick={() => setShowMembersDrawer(false)}
          />
          <div className="absolute right-0 mt-2 w-72 rounded-2xl border border-zinc-800 bg-zinc-900/95 backdrop-blur-md shadow-xl p-3 z-30 space-y-2">
            <div className="flex items-center justify-between pb-2 border-b border-zinc-800">
              <span className="text-xs font-semibold text-zinc-200">
                Kelola Peserta Room
              </span>
              <span className="text-[11px] text-zinc-400 tabular-nums">Max 4 orang</span>
            </div>

            {actionError && (
              <p className="text-xs text-red-300 bg-red-500/10 border border-red-500/20 rounded-lg px-2.5 py-1.5">
                {actionError}
              </p>
            )}

            <div className="space-y-1.5 max-h-60 overflow-y-auto">
              {members.map((member) => {
                const isMemberHost = member.role === 'host';
                const isBusy = busyUserId === member.user_id;

                return (
                  <div
                    key={member.user_id}
                    className="flex items-center justify-between px-2.5 py-2 rounded-xl bg-zinc-950/70 border border-zinc-800/80"
                  >
                    <div className="min-w-0">
                      <p className="text-xs font-medium text-zinc-100 truncate">
                        {member.display_name}
                      </p>
                      <p className="text-[11px] text-zinc-400 flex items-center gap-1">
                        {isMemberHost && (
                          <Shield className="w-3 h-3 text-sky-400 inline" />
                        )}
                        <span>{isMemberHost ? 'Host' : 'Guest'}</span>
                      </p>
                    </div>

                    {!isMemberHost && !isRoomClosed && (
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => handleKickGuest(member.user_id)}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-medium bg-red-500/15 hover:bg-red-500/25 text-red-300 border border-red-500/30 disabled:opacity-50 transition shrink-0 cursor-pointer"
                      >
                        {isBusy ? (
                          <Loader2 className="w-3 h-3 animate-spin" />
                        ) : (
                          <UserMinus className="w-3 h-3" />
                        )}
                        <span>Kick</span>
                      </button>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        </>
      )}
    </div>
  );
};

export default HostLiveChatControls;
