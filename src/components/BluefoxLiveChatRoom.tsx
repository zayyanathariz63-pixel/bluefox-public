import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import remarkBreaks from 'remark-breaks';
import {
  ArrowLeft,
  Bot,
  Check,
  Clock,
  Copy,
  DoorClosed,
  Loader2,
  Lock,
  MessageSquare,
  Send,
  ShieldAlert,
  User,
  Users,
} from 'lucide-react';
import { BLUEFOX_MODELS, getModelLogoUrl, supabase } from '../lib/supabase';
import { HostLiveChatControls, LiveMemberItem } from './HostLiveChatControls';

export interface LiveChatMember {
  id?: string;
  room_id: string;
  user_id: string;
  display_name: string;
  role: 'host' | 'guest' | string;
  joined_at?: string;
}

export interface LiveChatMessage {
  id: string;
  sender_type: 'user' | 'ai';
  sender_id?: string;
  sender_name: string;
  content: string;
  created_at: string;
  model?: string;
}

type RoomPhase = 'idle' | 'ai_responding' | 'cooldown';

interface TypingEntry {
  name: string;
  expiresAt: number;
}

export interface BluefoxLiveChatRoomProps {
  roomId: string;
  currentUserId: string;
  currentUserName: string;
  initialModel?: string;
  onBack?: () => void;
  onKickedOut?: () => void;
}

const COOLDOWN_MS = 10_000;
const TYPING_DEBOUNCE_MS = 2_000;
const TYPING_EXPIRE_MS = 3_500;

function normalizeModelChoice(input?: string): string {
  const lower = (input || '').toLowerCase();
  if (lower.includes('dilo') || lower.includes('glm')) return 'glm-4.7-flash';
  if (lower.includes('pro') || lower.includes('3.0')) return 'agnes-3.0-flash';
  if (lower.includes('standard') || lower.includes('2.5')) return 'agnes-2.5-flash';
  return 'agnes-3.0-flash';
}

export const BluefoxLiveChatRoom: React.FC<BluefoxLiveChatRoomProps> = ({
  roomId,
  currentUserId,
  currentUserName,
  initialModel,
  onBack,
  onKickedOut,
}) => {
  const [members, setMembers] = useState<LiveChatMember[]>([]);
  const [messages, setMessages] = useState<LiveChatMessage[]>([]);
  const [phase, setPhase] = useState<RoomPhase>('idle');
  const [activeSenderId, setActiveSenderId] = useState<string | null>(null);
  const [cooldownUntil, setCooldownUntil] = useState<number | null>(null);
  const [remainingSec, setRemainingSec] = useState<number>(0);
  const [isRoomClosed, setIsRoomClosed] = useState<boolean>(false);
  const [roomHostId, setRoomHostId] = useState<string | null>(null);

  const [selectedModel, setSelectedModel] = useState<string>(() =>
    normalizeModelChoice(initialModel)
  );
  const [draft, setDraft] = useState<string>('');
  const [isSending, setIsSending] = useState<boolean>(false);
  const [isInitialLoading, setIsInitialLoading] = useState<boolean>(true);
  const [errorBanner, setErrorBanner] = useState<string | null>(null);
  const [copiedInvite, setCopiedInvite] = useState<boolean>(false);
  const [typingMap, setTypingMap] = useState<Record<string, TypingEntry>>({});

  const channelRef = useRef<ReturnType<typeof supabase.channel> | null>(null);
  const messagesEndRef = useRef<HTMLDivElement | null>(null);
  const typingStopTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const lastTypingEmitRef = useRef<number>(0);
  const isCurrentlyTypingRef = useRef<boolean>(false);
  const onKickedOutRef = useRef(onKickedOut);
  onKickedOutRef.current = onKickedOut;

  const appendMessageUnique = useCallback((incoming: LiveChatMessage) => {
    const cleanContent = (incoming.content || '').trim();
    if (!cleanContent) return;

    setMessages((prev) => {
      // Cek kecocokan ID persis
      const byIdIndex = prev.findIndex((m) => m.id === incoming.id);
      if (byIdIndex !== -1) {
        const next = [...prev];
        next[byIdIndex] = { ...next[byIdIndex], ...incoming };
        return next;
      }

      // Rekonsiliasi pesan optimistik user dengan pesan broadcast/DB
      const optimisticIdx = prev.findIndex(
        (m) =>
          m.id.startsWith('temp_') &&
          m.sender_type === incoming.sender_type &&
          m.sender_id === incoming.sender_id &&
          m.content.trim() === cleanContent
      );
      if (optimisticIdx !== -1) {
        const next = [...prev];
        next[optimisticIdx] = incoming;
        return next;
      }

      // Cegah duplikasi identik dalam rentang waktu berdekatan (10 detik)
      const incTime = new Date(incoming.created_at).getTime() || Date.now();
      const nearDuplicate = prev.some((m) => {
        if (m.sender_type !== incoming.sender_type) return false;
        if (m.sender_type === 'user' && m.sender_id !== incoming.sender_id) return false;
        if (m.content.trim() !== cleanContent) return false;
        const mTime = new Date(m.created_at).getTime() || 0;
        return Math.abs(incTime - mTime) < 10_000;
      });
      if (nearDuplicate) return prev;

      return [...prev, incoming];
    });
  }, []);

  const fetchMembers = useCallback(async () => {
    try {
      const { data, error } = await supabase
        .from('live_chat_members')
        .select('*')
        .eq('room_id', roomId)
        .order('joined_at', { ascending: true });

      if (!error && Array.isArray(data)) {
        setMembers(data as LiveChatMember[]);
      }
    } catch {
      // Abaikan kegagalan sementara saat memuat anggota
    }
  }, [roomId]);

  const hydrateRoomAndMessages = useCallback(async () => {
    setIsInitialLoading(true);
    setErrorBanner(null);

    try {
      const [roomRes, membersRes, messagesRes] = await Promise.all([
        supabase.from('live_chat_rooms').select('*').eq('id', roomId).maybeSingle(),
        supabase
          .from('live_chat_members')
          .select('*')
          .eq('room_id', roomId)
          .order('joined_at', { ascending: true }),
        supabase
          .from('live_chat_messages')
          .select('*')
          .eq('room_id', roomId)
          .order('created_at', { ascending: true }),
      ]);

      if (roomRes.error || !roomRes.data) {
        setErrorBanner('Room Live Chat tidak ditemukan atau telah berakhir.');
      } else {
        const roomData = roomRes.data as Record<string, any>;
        const closed = Boolean(roomData.is_closed || roomData.status === 'closed');
        setIsRoomClosed(closed);
        setRoomHostId(roomData.host_id || roomData.created_by || null);

        const roomPhase = roomData.phase as RoomPhase | undefined;
        const cooldownRaw = roomData.cooldown_until
          ? new Date(roomData.cooldown_until).getTime()
          : null;

        if (closed) {
          setPhase('idle');
          setCooldownUntil(null);
          setActiveSenderId(null);
        } else if (roomPhase === 'ai_responding') {
          setPhase('ai_responding');
          setActiveSenderId(roomData.active_sender_id || null);
          setCooldownUntil(null);
        } else if (
          (roomPhase === 'cooldown' || cooldownRaw) &&
          cooldownRaw &&
          cooldownRaw > Date.now()
        ) {
          setPhase('cooldown');
          setCooldownUntil(cooldownRaw);
          setActiveSenderId(null);
        } else {
          setPhase('idle');
          setCooldownUntil(null);
          setActiveSenderId(null);
        }
      }

      if (!membersRes.error && Array.isArray(membersRes.data)) {
        setMembers(membersRes.data as LiveChatMember[]);
      }

      if (!messagesRes.error && Array.isArray(messagesRes.data)) {
        const normalized: LiveChatMessage[] = [];
        for (const row of messagesRes.data as Record<string, any>[]) {
          const createdAt = row.created_at || new Date().toISOString();
          if (row.sender_type || row.content || row.message) {
            normalized.push({
              id: String(row.id || `${createdAt}_${Math.random()}`),
              sender_type:
                row.sender_type === 'ai' || row.sender_type === 'assistant' || row.role === 'assistant'
                  ? 'ai'
                  : 'user',
              sender_id: row.sender_id || row.user_id || undefined,
              sender_name:
                row.sender_name ||
                row.display_name ||
                (row.sender_type === 'ai' ? 'Bluefox AI' : 'Member'),
              content: String(row.content || row.message || ''),
              created_at: createdAt,
              model: row.model,
            });
          } else {
            if (row.user_message) {
              normalized.push({
                id: `${row.id}_u`,
                sender_type: 'user',
                sender_id: row.user_id || row.sender_id,
                sender_name: row.sender_name || row.display_name || 'Member',
                content: String(row.user_message),
                created_at: createdAt,
              });
            }
            if (row.ai_response) {
              normalized.push({
                id: `${row.id}_a`,
                sender_type: 'ai',
                sender_name: 'Bluefox AI',
                content: String(row.ai_response),
                created_at: createdAt,
                model: row.model,
              });
            }
          }
        }
        setMessages(normalized);
      }
    } catch {
      setErrorBanner('Gagal memuat data room Live Chat.');
    } finally {
      setIsInitialLoading(false);
    }
  }, [roomId]);

  useEffect(() => {
    hydrateRoomAndMessages();
  }, [hydrateRoomAndMessages]);

  // Timer countdown cooldown 10 detik setelah AI selesai menjawab
  useEffect(() => {
    if (phase !== 'cooldown' || !cooldownUntil) {
      setRemainingSec(0);
      return;
    }

    const updateRemaining = () => {
      const diffMs = cooldownUntil - Date.now();
      if (diffMs <= 0) {
        setRemainingSec(0);
        setCooldownUntil(null);
        setActiveSenderId(null);
        setPhase('idle');
      } else {
        setRemainingSec(Math.ceil(diffMs / 1000));
      }
    };

    updateRemaining();
    const interval = setInterval(updateRemaining, 250);
    return () => clearInterval(interval);
  }, [phase, cooldownUntil]);

  // Pembersihan status typing yang kedaluwarsa (> 3.5 detik tanpa event baru)
  useEffect(() => {
    const interval = setInterval(() => {
      const now = Date.now();
      setTypingMap((prev) => {
        const entries = Object.entries(prev);
        if (entries.length === 0) return prev;
        let changed = false;
        const next: Record<string, TypingEntry> = {};
        for (const [uid, entry] of entries) {
          if (entry.expiresAt > now) {
            next[uid] = entry;
          } else {
            changed = true;
          }
        }
        return changed ? next : prev;
      });
    }, 500);

    return () => clearInterval(interval);
  }, []);

  // Scroll otomatis saat ada pesan baru
  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages.length, phase]);

  // Supabase Realtime Broadcast (`livechat-${roomId}`) + sinkronisasi anggota
  useEffect(() => {
    if (!roomId) return;

    const channel = supabase.channel(`livechat-${roomId}`, {
      config: {
        broadcast: { self: false },
      },
    });

    channel
      .on('broadcast', { event: 'typing' }, ({ payload }) => {
        if (!payload) return;
        const senderId = String(payload.user_id || payload.sender_id || '');
        if (!senderId || senderId === currentUserId) return;

        const isTyping = payload.is_typing !== false;
        const displayName = String(payload.display_name || payload.sender_name || 'Member');

        setTypingMap((prev) => {
          if (!isTyping) {
            if (!prev[senderId]) return prev;
            const next = { ...prev };
            delete next[senderId];
            return next;
          }
          return {
            ...prev,
            [senderId]: {
              name: displayName,
              expiresAt: Date.now() + TYPING_EXPIRE_MS,
            },
          };
        });
      })
      .on('broadcast', { event: 'message_sent' }, ({ payload }) => {
        if (!payload) return;
        const senderId = String(payload.user_id || payload.sender_id || '');
        const senderName = String(payload.display_name || payload.sender_name || 'Member');
        const text = String(payload.content || payload.message || '');
        const msgId = String(payload.id || payload.message_id || `u_${Date.now()}`);
        const createdAt = String(payload.created_at || new Date().toISOString());

        if (text.trim()) {
          appendMessageUnique({
            id: msgId,
            sender_type: 'user',
            sender_id: senderId || undefined,
            sender_name: senderName,
            content: text,
            created_at: createdAt,
          });
        }

        // Hapus status typing pengirim begitu pesan terkirim
        if (senderId) {
          setTypingMap((prev) => {
            if (!prev[senderId]) return prev;
            const next = { ...prev };
            delete next[senderId];
            return next;
          });
        }

        setPhase('ai_responding');
        setActiveSenderId(senderId || null);
        setCooldownUntil(null);
      })
      .on('broadcast', { event: 'ai_message' }, ({ payload }) => {
        if (!payload) return;
        const text = String(payload.content || payload.message || payload.ai_response || '');
        const msgId = String(payload.id || payload.message_id || `ai_${Date.now()}`);
        const createdAt = String(payload.created_at || new Date().toISOString());

        if (text.trim()) {
          appendMessageUnique({
            id: msgId,
            sender_type: 'ai',
            sender_name: 'Bluefox AI',
            content: text,
            created_at: createdAt,
            model: payload.model ? String(payload.model) : undefined,
          });
        }
      })
      .on('broadcast', { event: 'ai_finished' }, ({ payload }) => {
        const untilMs = payload?.cooldown_until
          ? new Date(payload.cooldown_until).getTime()
          : Date.now() + (Number(payload?.cooldown_seconds || 10) * 1000);

        setActiveSenderId(null);
        if (untilMs > Date.now()) {
          setPhase('cooldown');
          setCooldownUntil(untilMs);
        } else {
          setPhase('idle');
          setCooldownUntil(null);
        }
      })
      .on('broadcast', { event: 'member_kicked' }, ({ payload }) => {
        const kickedUserId = payload?.kicked_user_id as string | undefined;
        const unlockedRoom = Boolean(payload?.unlocked_room);
        if (!kickedUserId) return;

        setMembers((prev) => prev.filter((m) => m.user_id !== kickedUserId));

        if (unlockedRoom) {
          setPhase('idle');
          setActiveSenderId(null);
          setCooldownUntil(null);
        }

        // Jika user saat ini yang di-kick oleh host, keluarkan dari room
        if (kickedUserId === currentUserId) {
          onKickedOutRef.current?.();
        }
      })
      .on('broadcast', { event: 'room_closed' }, () => {
        setIsRoomClosed(true);
        setPhase('idle');
        setActiveSenderId(null);
        setCooldownUntil(null);
      })
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'live_chat_members',
          filter: `room_id=eq.${roomId}`,
        },
        () => {
          fetchMembers();
        }
      )
      .on(
        'postgres_changes',
        {
          event: 'UPDATE',
          schema: 'public',
          table: 'live_chat_rooms',
          filter: `id=eq.${roomId}`,
        },
        (payload) => {
          const updated = payload.new as Record<string, any> | undefined;
          if (updated && (updated.is_closed || updated.status === 'closed')) {
            setIsRoomClosed(true);
            setPhase('idle');
            setActiveSenderId(null);
            setCooldownUntil(null);
          }
        }
      )
      .subscribe();

    channelRef.current = channel;

    return () => {
      if (typingStopTimerRef.current) {
        clearTimeout(typingStopTimerRef.current);
        typingStopTimerRef.current = null;
      }
      supabase.removeChannel(channel);
      channelRef.current = null;
    };
  }, [roomId, currentUserId, appendMessageUnique, fetchMembers]);

  const emitTypingEvent = useCallback(
    (isTyping: boolean) => {
      const ch = channelRef.current;
      if (!ch) return;
      isCurrentlyTypingRef.current = isTyping;
      ch.send({
        type: 'broadcast',
        event: 'typing',
        payload: {
          user_id: currentUserId,
          display_name: currentUserName,
          is_typing: isTyping,
          ts: Date.now(),
        },
      }).catch(() => {});
    },
    [currentUserId, currentUserName]
  );

  // Aturan turn-taking & tutup room:
  // Pengirim tidak bisa mengetik selama AI menjawab;
  // 3 anggota lain tetap bisa mengetik draf, tetapi tombol Send terkunci hingga cooldown 10 detik selesai.
  // Ketika isRoomClosed === true, seluruh input & tombol Send terkunci.
  const isSenderInputLocked = phase === 'ai_responding' && activeSenderId === currentUserId;
  const isInputLockedForMe = isSenderInputLocked || isRoomClosed;
  const isSendLocked =
    isRoomClosed || isSending || phase === 'ai_responding' || (phase === 'cooldown' && remainingSec > 0);

  const handleDraftChange = (value: string) => {
    setDraft(value);
    if (isInputLockedForMe) return;

    if (value.trim().length === 0) {
      if (typingStopTimerRef.current) {
        clearTimeout(typingStopTimerRef.current);
        typingStopTimerRef.current = null;
      }
      if (isCurrentlyTypingRef.current) {
        emitTypingEvent(false);
      }
      return;
    }

    const now = Date.now();
    if (!isCurrentlyTypingRef.current || now - lastTypingEmitRef.current >= TYPING_DEBOUNCE_MS) {
      lastTypingEmitRef.current = now;
      emitTypingEvent(true);
    }

    if (typingStopTimerRef.current) {
      clearTimeout(typingStopTimerRef.current);
    }
    typingStopTimerRef.current = setTimeout(() => {
      emitTypingEvent(false);
      typingStopTimerRef.current = null;
    }, TYPING_DEBOUNCE_MS);
  };

  const handleSendMessage = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    const cleanText = draft.trim();
    if (!cleanText || isSendLocked || isInputLockedForMe) return;

    setErrorBanner(null);
    setDraft('');
    setIsSending(true);

    if (typingStopTimerRef.current) {
      clearTimeout(typingStopTimerRef.current);
      typingStopTimerRef.current = null;
    }
    if (isCurrentlyTypingRef.current) {
      emitTypingEvent(false);
    }

    const tempId = `temp_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
    appendMessageUnique({
      id: tempId,
      sender_type: 'user',
      sender_id: currentUserId,
      sender_name: currentUserName,
      content: cleanText,
      created_at: new Date().toISOString(),
    });

    setPhase('ai_responding');
    setActiveSenderId(currentUserId);
    setCooldownUntil(null);

    try {
      const { data, error } = await supabase.functions.invoke('send-live-message', {
        body: {
          room_id: roomId,
          message: cleanText,
          model: selectedModel,
        },
      });

      if (error) {
        throw error;
      }

      // Sinkronisasi apabila Edge Function mengembalikan payload balasan langsung
      if (data && typeof data === 'object') {
        const aiText =
          (data as any).ai_response ||
          (data as any).ai_message?.content ||
          (data as any).ai_message ||
          (data as any).response ||
          (data as any).reply;

        if (typeof aiText === 'string' && aiText.trim()) {
          appendMessageUnique({
            id: String((data as any).ai_message_id || `ai_sync_${Date.now()}`),
            sender_type: 'ai',
            sender_name: 'Bluefox AI',
            content: aiText,
            created_at: new Date().toISOString(),
            model: selectedModel,
          });
        }

        const untilMs = (data as any).cooldown_until
          ? new Date((data as any).cooldown_until).getTime()
          : Date.now() + COOLDOWN_MS;

        setActiveSenderId(null);
        setPhase((prev) => {
          if (prev === 'cooldown') return prev;
          setCooldownUntil(untilMs);
          return 'cooldown';
        });
      }
    } catch (err: any) {
      const statusMsg =
        err?.context?.status === 429 || err?.status === 429
          ? 'Sedang dalam masa tunggu giliran atau AI masih menjawab.'
          : 'Gagal mengirim pesan ke ruang Live Chat. Silakan coba lagi.';
      setErrorBanner(statusMsg);
      setDraft(cleanText);
      setMessages((prev) => prev.filter((m) => m.id !== tempId));
      setPhase((prev) => (prev === 'ai_responding' ? 'idle' : prev));
      setActiveSenderId(null);
    } finally {
      setIsSending(false);
    }
  };

  const handleCopyInvite = async () => {
    const inviteUrl = `${window.location.origin}/invite/live-chat/${encodeURIComponent(roomId)}`;
    try {
      await navigator.clipboard.writeText(inviteUrl);
      setCopiedInvite(true);
      setTimeout(() => setCopiedInvite(false), 2000);
    } catch {
      setErrorBanner(`Salin tautan undangan: ${inviteUrl}`);
    }
  };

  const typingText = useMemo(() => {
    const names = Object.values(typingMap).map((t) => t.name);
    if (names.length === 0) return null;
    if (names.length === 1) return `${names[0]} typing`;
    if (names.length === 2) return `${names[0]} and ${names[1]} typing`;
    return `${names.length} people typing`;
  }, [typingMap]);

  const activeSenderName = useMemo(() => {
    if (!activeSenderId) return 'Anggota';
    if (activeSenderId === currentUserId) return currentUserName;
    const found = members.find((m) => m.user_id === activeSenderId);
    return found?.display_name || 'Anggota';
  }, [activeSenderId, currentUserId, currentUserName, members]);

  const activeModelMeta = useMemo(
    () => BLUEFOX_MODELS.find((m) => m.upstreamModel === selectedModel) || BLUEFOX_MODELS[2],
    [selectedModel]
  );

  const isHost = useMemo(() => {
    const memberEntry = members.find((m) => m.user_id === currentUserId);
    if (memberEntry) return memberEntry.role === 'host';
    return Boolean(roomHostId && roomHostId === currentUserId);
  }, [members, currentUserId, roomHostId]);

  const hostControlsMembers: LiveMemberItem[] = useMemo(
    () =>
      members.map((m) => ({
        user_id: m.user_id,
        display_name: m.display_name,
        role: m.role === 'host' ? 'host' : 'guest',
      })),
    [members]
  );

  return (
    <div className="flex flex-col h-dvh bg-slate-950 text-slate-100 font-sans">
      {/* Header */}
      <header className="shrink-0 border-b border-slate-800 bg-slate-900/90 backdrop-blur-md">
        <div className="max-w-4xl mx-auto px-3 sm:px-5 h-14 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            {onBack && (
              <button
                type="button"
                onClick={onBack}
                className="w-9 h-9 rounded-xl flex items-center justify-center text-slate-400 hover:text-white hover:bg-slate-800 transition-colors cursor-pointer shrink-0"
                aria-label="Kembali ke obrolan Bluefox"
                title="Kembali"
              >
                <ArrowLeft className="w-4 h-4" />
              </button>
            )}
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <MessageSquare className="w-4 h-4 text-blue-400 shrink-0" />
                <h1 className="text-sm sm:text-base font-semibold text-white truncate">
                  Bluefox Live Chat
                </h1>
              </div>
              <div className="flex items-center gap-2 text-xs text-slate-400">
                <span className="inline-flex items-center gap-1 tabular-nums">
                  <Users className="w-3 h-3 text-slate-400" />
                  {members.length}/4 anggota
                </span>
                <span aria-hidden="true">·</span>
                <span className="truncate font-mono text-[11px]">{roomId.slice(0, 8)}</span>
              </div>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {/* Pemilih model AI ringkas */}
            <div className="hidden sm:flex items-center gap-1.5 rounded-xl bg-slate-950 border border-slate-800 px-2.5 py-1.5">
              <img
                src={getModelLogoUrl(selectedModel)}
                alt={activeModelMeta.name}
                className="w-4 h-4 rounded object-cover"
              />
              <select
                value={selectedModel}
                onChange={(e) => setSelectedModel(e.target.value)}
                aria-label="Pilih model Bluefox"
                className="bg-transparent text-xs font-medium text-slate-200 focus:outline-none cursor-pointer"
              >
                {BLUEFOX_MODELS.map((m) => (
                  <option key={m.id} value={m.upstreamModel} className="bg-slate-900 text-slate-100">
                    {m.name}
                  </option>
                ))}
              </select>
            </div>

            <HostLiveChatControls
              roomId={roomId}
              isHost={isHost}
              isRoomClosed={isRoomClosed}
              members={hostControlsMembers}
              onRoomClosedLocal={() => {
                setIsRoomClosed(true);
                setPhase('idle');
                setActiveSenderId(null);
                setCooldownUntil(null);
              }}
              onMemberKickedLocal={(kickedUserId, unlockedRoom) => {
                setMembers((prev) => prev.filter((m) => m.user_id !== kickedUserId));
                if (unlockedRoom) {
                  setPhase('idle');
                  setActiveSenderId(null);
                  setCooldownUntil(null);
                }
              }}
            />

            <button
              type="button"
              disabled={isRoomClosed}
              onClick={handleCopyInvite}
              className="inline-flex items-center gap-1.5 rounded-xl bg-blue-600 hover:bg-blue-500 disabled:opacity-50 disabled:cursor-not-allowed text-white text-xs font-medium px-3 py-1.5 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              {copiedInvite ? (
                <>
                  <Check className="w-3.5 h-3.5" />
                  <span>Tautan Disalin</span>
                </>
              ) : (
                <>
                  <Copy className="w-3.5 h-3.5" />
                  <span>Undang</span>
                </>
              )}
            </button>
          </div>
        </div>

        {/* Daftar anggota aktif di room (tanpa pill/badge menumpuk) */}
        {members.length > 0 && (
          <div className="max-w-4xl mx-auto px-3 sm:px-5 pb-2.5 flex items-center gap-2 overflow-x-auto no-scrollbar text-xs text-slate-400">
            <span className="shrink-0 text-slate-500">Peserta:</span>
            {members.map((member, index) => (
              <React.Fragment key={member.user_id || index}>
                {index > 0 && <span aria-hidden="true" className="text-slate-600">·</span>}
                <span className="whitespace-nowrap shrink-0 text-slate-300">
                  {member.display_name}
                  {member.user_id === currentUserId ? ' (Anda)' : ''}
                </span>
              </React.Fragment>
            ))}
          </div>
        )}
      </header>

      {/* Banner Status Room Ditutup */}
      {isRoomClosed && (
        <div className="max-w-4xl w-full mx-auto px-3 sm:px-5 pt-3 shrink-0">
          <div className="flex items-center gap-2.5 rounded-xl bg-red-950/60 border border-red-500/35 px-4 py-3 text-xs sm:text-sm text-red-200">
            <DoorClosed className="w-4 h-4 text-red-400 shrink-0" />
            <span>
              Room ini telah ditutup oleh host. Seluruh input dan pengiriman pesan dikunci.
            </span>
          </div>
        </div>
      )}

      {/* Banner Error */}
      {errorBanner && (
        <div className="max-w-4xl w-full mx-auto px-3 sm:px-5 pt-3 shrink-0">
          <div className="flex items-center justify-between gap-3 rounded-xl bg-rose-950/60 border border-rose-500/30 px-3.5 py-2.5 text-xs text-rose-200">
            <div className="flex items-center gap-2 min-w-0">
              <ShieldAlert className="w-4 h-4 text-rose-400 shrink-0" />
              <span className="truncate">{errorBanner}</span>
            </div>
            <button
              type="button"
              onClick={() => setErrorBanner(null)}
              className="text-rose-300 hover:text-white text-xs font-medium shrink-0 cursor-pointer"
            >
              Tutup
            </button>
          </div>
        </div>
      )}

      {/* Area Pesan */}
      <main className="flex-1 overflow-y-auto px-3 sm:px-5 py-4">
        <div className="max-w-4xl mx-auto space-y-4">
          {isInitialLoading ? (
            <div className="flex items-center justify-center gap-2 py-16 text-sm text-slate-400">
              <Loader2 className="w-4 h-4 animate-spin text-blue-400" />
              <span>Memuat percakapan Live Chat...</span>
            </div>
          ) : messages.length === 0 ? (
            <div className="rounded-2xl border border-slate-800 bg-slate-900/60 p-6 text-center space-y-2 my-8">
              <Users className="w-7 h-7 text-blue-400 mx-auto" />
              <h2 className="text-sm font-semibold text-white">Room Live Chat Siap</h2>
              <p className="text-xs text-slate-400 max-w-md mx-auto leading-relaxed">
                Kirim pesan untuk berdiskusi bersama Bluefox AI. Maksimal 4 anggota dapat bergabung melalui tautan undangan.
              </p>
            </div>
          ) : (
            messages.map((msg) => {
              const isAi = msg.sender_type === 'ai';
              const isMe = !isAi && msg.sender_id === currentUserId;

              return (
                <div
                  key={msg.id}
                  className={`flex flex-col gap-1 ${isMe ? 'items-end' : 'items-start'}`}
                >
                  <div className="flex items-center gap-1.5 text-xs text-slate-400 px-1">
                    {isAi ? (
                      <Bot className="w-3.5 h-3.5 text-blue-400" />
                    ) : (
                      <User className="w-3.5 h-3.5 text-slate-400" />
                    )}
                    <span className="font-medium text-slate-300">{msg.sender_name}</span>
                  </div>

                  <div
                    className={`max-w-[88%] sm:max-w-[78%] rounded-2xl px-4 py-3 text-sm leading-relaxed border ${
                      isAi
                        ? 'bg-slate-900 border-slate-800 text-slate-100'
                        : isMe
                          ? 'bg-blue-600 border-blue-500 text-white'
                          : 'bg-slate-800 border-slate-700 text-slate-100'
                    }`}
                  >
                    {isAi ? (
                      <div className="prose prose-invert prose-sm max-w-none break-words">
                        <ReactMarkdown remarkPlugins={[remarkGfm, remarkBreaks]}>
                          {msg.content}
                        </ReactMarkdown>
                      </div>
                    ) : (
                      <p className="whitespace-pre-wrap break-words">{msg.content}</p>
                    )}
                  </div>
                </div>
              );
            })
          )}

          {phase === 'ai_responding' && (
            <div className="flex items-center gap-2 text-xs text-blue-300 px-1 py-1">
              <Loader2 className="w-3.5 h-3.5 animate-spin text-blue-400 shrink-0" />
              <span>Bluefox AI sedang menjawab pertanyaan dari {activeSenderName}...</span>
            </div>
          )}

          <div ref={messagesEndRef} />
        </div>
      </main>

      {/* Footer Input & Indikator Typing / Turn-Taking */}
      <footer className="shrink-0 border-t border-slate-800 bg-slate-900/95 backdrop-blur-md">
        <div className="max-w-4xl mx-auto px-3 sm:px-5 py-3 space-y-2">
          {/* Bar Status Typing & Turn-Taking */}
          {(typingText || phase !== 'idle' || isRoomClosed) && (
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs min-h-[20px]">
              <div className="text-slate-400">
                {!isRoomClosed && typingText ? <span>{typingText}</span> : null}
              </div>

              <div className="flex items-center gap-1.5">
                {isRoomClosed ? (
                  <span className="inline-flex items-center gap-1.5 text-red-300">
                    <DoorClosed className="w-3.5 h-3.5 shrink-0" />
                    <span>Room ditutup oleh host</span>
                  </span>
                ) : isSenderInputLocked ? (
                  <span className="inline-flex items-center gap-1.5 text-amber-300">
                    <Lock className="w-3.5 h-3.5 shrink-0" />
                    <span>Input Anda terkunci sementara AI menjawab</span>
                  </span>
                ) : phase === 'ai_responding' ? (
                  <span className="inline-flex items-center gap-1.5 text-slate-400">
                    <Lock className="w-3.5 h-3.5 shrink-0" />
                    <span>Anda tetap dapat menulis draf, tombol Kirim terkunci</span>
                  </span>
                ) : null}
                {!isRoomClosed && phase === 'cooldown' && remainingSec > 0 && (
                  <span className="inline-flex items-center gap-1.5 text-blue-300 tabular-nums">
                    <Clock className="w-3.5 h-3.5 shrink-0" />
                    <span>Cooldown selesai dalam {remainingSec} detik</span>
                  </span>
                )}
              </div>
            </div>
          )}

          <form onSubmit={handleSendMessage} className="flex items-end gap-2">
            <textarea
              value={draft}
              onChange={(e) => handleDraftChange(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && !e.shiftKey) {
                  e.preventDefault();
                  if (!isSendLocked && !isInputLockedForMe && draft.trim()) {
                    handleSendMessage();
                  }
                }
              }}
              disabled={isInputLockedForMe}
              rows={2}
              placeholder={
                isRoomClosed
                  ? 'Room telah ditutup oleh host.'
                  : isSenderInputLocked
                    ? 'Menunggu AI selesai menjawab pesan Anda...'
                    : phase === 'ai_responding' || (phase === 'cooldown' && remainingSec > 0)
                      ? 'Tulis draf pesan Anda sambil menunggu giliran...'
                      : 'Tulis pesan untuk grup dan Bluefox AI...'
              }
              className="flex-1 resize-none rounded-xl bg-slate-950 border border-slate-800 focus:border-blue-500 focus:outline-none px-3.5 py-2.5 text-sm text-slate-100 placeholder:text-slate-500 disabled:opacity-50 disabled:cursor-not-allowed"
            />

            <button
              type="submit"
              disabled={isSendLocked || isInputLockedForMe || !draft.trim()}
              aria-label="Kirim pesan"
              className="h-11 px-4 rounded-xl bg-blue-600 hover:bg-blue-500 disabled:bg-slate-800 disabled:text-slate-500 text-white text-sm font-medium inline-flex items-center justify-center gap-2 transition-colors shrink-0 cursor-pointer disabled:cursor-not-allowed tabular-nums"
            >
              {isSending ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : phase === 'cooldown' && remainingSec > 0 ? (
                <>
                  <Lock className="w-4 h-4" />
                  <span>{remainingSec}s</span>
                </>
              ) : isSendLocked ? (
                <Lock className="w-4 h-4" />
              ) : (
                <>
                  <Send className="w-4 h-4" />
                  <span className="hidden sm:inline">Kirim</span>
                </>
              )}
            </button>
          </form>
        </div>
      </footer>
    </div>
  );
};

export default BluefoxLiveChatRoom;
