import React, { useState } from 'react';
import {
  ArrowRight,
  Check,
  Copy,
  Link2,
  Loader2,
  Plus,
  Users,
  X,
} from 'lucide-react';
import { supabase } from '../lib/supabase';

interface CreateLiveChatButtonProps {
  displayName?: string;
  onEnterRoom: (roomId: string) => void;
}

export const CreateLiveChatButton: React.FC<CreateLiveChatButtonProps> = ({
  displayName,
  onEnterRoom,
}) => {
  const [isCreating, setIsCreating] = useState<boolean>(false);
  const [roomId, setRoomId] = useState<string | null>(null);
  const [inviteUrl, setInviteUrl] = useState<string | null>(null);
  const [copied, setCopied] = useState<boolean>(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const handleCreateRoom = async () => {
    if (isCreating) return;
    setErrorMsg(null);
    setIsCreating(true);

    try {
      const { data, error } = await supabase.functions.invoke(
        'create-live-chat-room',
        {
          body: displayName ? { display_name: displayName } : {},
        }
      );

      if (error || !data?.success) {
        let serverErrorMsg: string | undefined = data?.error;
        if (
          !serverErrorMsg &&
          (error as any)?.context &&
          typeof (error as any).context.json === 'function'
        ) {
          try {
            const parsed = await (error as any).context.json();
            if (parsed?.error) serverErrorMsg = String(parsed.error);
          } catch {}
        }
        throw new Error(
          serverErrorMsg || error?.message || 'Gagal membuat room Live Chat.'
        );
      }

      const createdId = String(data.room_id || '');
      const createdUrl = String(
        data.invite_url ||
          `${window.location.origin}/invite/live-chat/${encodeURIComponent(createdId)}`
      );

      setRoomId(createdId);
      setInviteUrl(createdUrl);
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : 'Terjadi kesalahan saat membuat room.'
      );
    } finally {
      setIsCreating(false);
    }
  };

  const handleCopyLink = async () => {
    if (!inviteUrl) return;
    try {
      await navigator.clipboard.writeText(inviteUrl);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      setCopied(false);
    }
  };

  const handleCloseModal = () => {
    setRoomId(null);
    setInviteUrl(null);
    setCopied(false);
    setErrorMsg(null);
  };

  return (
    <>
      <button
        type="button"
        disabled={isCreating}
        onClick={handleCreateRoom}
        className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-sky-600 hover:bg-sky-500 disabled:opacity-60 text-white text-sm font-medium transition cursor-pointer"
      >
        {isCreating ? (
          <Loader2 className="w-4 h-4 animate-spin" />
        ) : (
          <Plus className="w-4 h-4" />
        )}
        <span>Buat Live Chat</span>
      </button>

      {errorMsg && !inviteUrl && (
        <p className="mt-2 text-xs text-red-400">{errorMsg}</p>
      )}

      {inviteUrl && roomId && (
        <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="w-full max-w-md rounded-2xl border border-zinc-800 bg-zinc-900 p-5 text-zinc-100 space-y-4 shadow-2xl">
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-xl bg-sky-500/15 border border-sky-500/30 flex items-center justify-center">
                  <Users className="w-4 h-4 text-sky-400" />
                </div>
                <div>
                  <h2 className="text-sm font-semibold">Room Siap Digunakan</h2>
                  <p className="text-xs text-zinc-400">
                    Bagikan tautan ini (maksimal 3 undangan).
                  </p>
                </div>
              </div>

              <button
                type="button"
                onClick={handleCloseModal}
                className="p-1.5 rounded-lg text-zinc-400 hover:text-zinc-200 hover:bg-zinc-800 transition cursor-pointer"
                aria-label="Tutup modal"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="space-y-1.5">
              <label className="text-xs text-zinc-400 flex items-center gap-1.5">
                <Link2 className="w-3.5 h-3.5 text-sky-400" />
                <span>Link Undangan (ID: {roomId})</span>
              </label>

              <div className="flex items-center gap-2">
                <input
                  type="text"
                  readOnly
                  value={inviteUrl}
                  onClick={(e) => e.currentTarget.select()}
                  className="flex-1 rounded-xl bg-zinc-950 border border-zinc-800 px-3 py-2 text-xs text-zinc-200 focus:outline-none font-mono"
                />
                <button
                  type="button"
                  onClick={handleCopyLink}
                  className="px-3 py-2 rounded-xl bg-zinc-800 hover:bg-zinc-700 border border-zinc-700 text-xs font-medium inline-flex items-center gap-1.5 transition shrink-0 cursor-pointer"
                >
                  {copied ? (
                    <>
                      <Check className="w-3.5 h-3.5 text-emerald-400" />
                      <span>Disalin</span>
                    </>
                  ) : (
                    <>
                      <Copy className="w-3.5 h-3.5 text-zinc-300" />
                      <span>Salin</span>
                    </>
                  )}
                </button>
              </div>
            </div>

            <button
              type="button"
              onClick={() => {
                const targetId = roomId;
                handleCloseModal();
                onEnterRoom(targetId);
              }}
              className="w-full py-2.5 rounded-xl bg-sky-600 hover:bg-sky-500 text-white text-sm font-medium inline-flex items-center justify-center gap-2 transition cursor-pointer"
            >
              <span>Masuk ke Room</span>
              <ArrowRight className="w-4 h-4" />
            </button>
          </div>
        </div>
      )}
    </>
  );
};

export default CreateLiveChatButton;
