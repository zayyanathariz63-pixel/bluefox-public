import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  AudioLines,
  Check,
  ChevronDown,
  Loader2,
  MessageSquare,
  Mic,
  MicOff,
  PhoneOff,
  Plus,
  RotateCcw,
  SlidersHorizontal,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import { supabase, supabaseKey, supabaseUrl } from '../lib/supabase';
import { cn } from '../lib/utils';

export type BluefoxLiveState = 'IDLE' | 'LISTENING' | 'PROCESSING' | 'SPEAKING';

export interface SessionBluefox {
  id: string;
  user_id?: string | null;
  title: string;
  created_at: string;
  updated_at: string;
}

export interface MessageBluefox {
  id: string;
  session_id: string;
  user_message: string;
  ai_response: string;
  attachments?: unknown;
  created_at: string;
  bluefox_code?: Record<string, unknown>;
  image_url?: string | null;
}

export interface ErrorDetailPayload {
  stage?: string;
  status?: number | string;
  raw?: string;
  parsed?: unknown;
  timestamp?: string;
  transcript?: string;
  response_text?: string;
  saved_to_db?: boolean;
}

export interface LiveVoiceOption {
  id: string;
  label: string;
  character: string;
}

interface BluefoxLiveModalProps {
  isOpen: boolean;
  onClose: () => void;
  userId?: string | null;
  userName?: string | null;
  activeSessionId?: string | null;
  onSessionChange?: (sessionId: string) => void;
  onSyncMessages?: (sessionId: string) => Promise<void> | void;
}

const BLUEFOX_LIVE_EDGE_URL = `${supabaseUrl.replace(/\/$/, '')}/functions/v1/bluefox-live`;

const VOICE_OPTIONS: LiveVoiceOption[] = [
  { id: 'nadine', label: 'Nadine', character: 'Wanita · Hangat & Alami' },
  { id: 'tabitha', label: 'Tabitha', character: 'Wanita · Ramah & Ekspresif' },
  { id: 'bram', label: 'Bram', character: 'Pria · Tegas & Jelas' },
  { id: 'gareth', label: 'Gareth', character: 'Pria · Tenang & Profesional' },
  { id: 'noelle', label: 'Noelle', character: 'Wanita · Lembut & Ceria' },
  { id: 'meredith', label: 'Meredith', character: 'Wanita · Artikulasi Jelas' },
  { id: 'sabrina', label: 'Sabrina', character: 'Wanita · Muda & Energik' },
  { id: 'lucian', label: 'Lucian', character: 'Pria · Karismatik & Dalam' },
  { id: 'weston', label: 'Weston', character: 'Pria · Santai & Conversational' },
  { id: 'vincent', label: 'Vincent', character: 'Pria · Narasi & Berwibawa' },
];

// Timeout disesuaikan dengan batas wall-clock Supabase Edge Function (150 detik)
const SUPABASE_EDGE_TIMEOUT_MS = 150_000;
const SILENCE_DURATION_MS = 1500;
const SPEECH_RMS_THRESHOLD = 0.026;
const SILENCE_RMS_THRESHOLD = 0.02;

const SILENT_WAV_DATA_URI =
  'data:audio/wav;base64,UklGRigAAABXQVZFZm10IBIAAAABAAEARKwAAIhYAQACABAAAABkYXRhAgAAAAEA';

function getSupportedRecorderMimeType(): string {
  if (typeof MediaRecorder === 'undefined') return '';
  const candidates = [
    'audio/webm;codecs=opus',
    'audio/webm',
    'audio/mp4',
    'audio/ogg;codecs=opus',
    'audio/ogg',
  ];
  for (const type of candidates) {
    try {
      if (MediaRecorder.isTypeSupported(type)) return type;
    } catch {
      // Abaikan browser yang gagal mengecek mimeType tertentu
    }
  }
  return '';
}

function getFileExtensionFromMime(mimeType: string): string {
  const lower = (mimeType || '').toLowerCase();
  if (lower.includes('mp4') || lower.includes('m4a')) return 'mp4';
  if (lower.includes('ogg')) return 'ogg';
  if (lower.includes('wav')) return 'wav';
  if (lower.includes('mpeg') || lower.includes('mp3')) return 'mp3';
  return 'webm';
}

interface DecodedBase64Result {
  bytes: Uint8Array;
  mimeType: string;
  sampleRate?: number;
}

function normalizeAndDecodeBase64(base64Input: string): DecodedBase64Result {
  const trimmed = (base64Input || '').trim().replace(/^["']|["']$/g, '');
  if (!trimmed) throw new Error('Audio balasan dari server kosong.');

  let mimeType = '';
  let sampleRate: number | undefined;
  let pureBase64 = trimmed;

  if (trimmed.startsWith('data:')) {
    const commaIdx = trimmed.indexOf(',');
    if (commaIdx !== -1) {
      const header = trimmed.slice(5, commaIdx);
      const parts = header.split(';');
      if (parts[0]) {
        mimeType = parts[0].trim().toLowerCase();
      }
      for (const part of parts.slice(1)) {
        const rateMatch = part.trim().match(/^rate=(\d+)$/i);
        if (rateMatch) {
          const parsedRate = Number(rateMatch[1]);
          if (Number.isFinite(parsedRate) && parsedRate > 0) {
            sampleRate = parsedRate;
          }
        }
      }
      pureBase64 = trimmed.slice(commaIdx + 1);
    }
  }

  let normalized = pureBase64
    .replace(/\s+/g, '')
    .replace(/-/g, '+')
    .replace(/_/g, '/')
    .replace(/[^A-Za-z0-9+/=]/g, '');

  const mod = normalized.length % 4;
  if (mod === 2) normalized += '==';
  else if (mod === 3) normalized += '=';

  const binaryStr = window.atob(normalized);
  const len = binaryStr.length;
  const bytes = new Uint8Array(len);
  for (let i = 0; i < len; i++) {
    bytes[i] = binaryStr.charCodeAt(i);
  }

  if (!mimeType) {
    mimeType = detectContainerMime(bytes);
  }

  return { bytes, mimeType: mimeType || 'audio/mpeg', sampleRate };
}

function detectContainerMime(bytes: Uint8Array): string {
  if (bytes.length >= 4) {
    if (bytes[0] === 0x52 && bytes[1] === 0x49 && bytes[2] === 0x46 && bytes[3] === 0x46) {
      return 'audio/wav';
    }
    if (
      (bytes[0] === 0x49 && bytes[1] === 0x44 && bytes[2] === 0x33) ||
      (bytes[0] === 0xff && (bytes[1] & 0xe0) === 0xe0)
    ) {
      return 'audio/mpeg';
    }
    if (bytes[0] === 0x4f && bytes[1] === 0x67 && bytes[2] === 0x67 && bytes[3] === 0x53) {
      return 'audio/ogg';
    }
    if (bytes[0] === 0x66 && bytes[1] === 0x4c && bytes[2] === 0x61 && bytes[3] === 0x43) {
      return 'audio/flac';
    }
    if (bytes[0] === 0x1a && bytes[1] === 0x45 && bytes[2] === 0xdf && bytes[3] === 0xa3) {
      return 'audio/webm';
    }
    if (
      bytes.length >= 8 &&
      bytes[4] === 0x66 &&
      bytes[5] === 0x74 &&
      bytes[6] === 0x79 &&
      bytes[7] === 0x70
    ) {
      return 'audio/mp4';
    }
  }
  return '';
}

function wrapPcm16ToWavBytes(pcmBytes: Uint8Array, sampleRate = 24000, numChannels = 1): Uint8Array {
  const usableLength = pcmBytes.byteLength - (pcmBytes.byteLength % 2);
  const wavBuffer = new ArrayBuffer(44 + usableLength);
  const view = new DataView(wavBuffer);

  const writeAscii = (offset: number, str: string) => {
    for (let i = 0; i < str.length; i++) {
      view.setUint8(offset + i, str.charCodeAt(i));
    }
  };

  const bitsPerSample = 16;
  const blockAlign = (numChannels * bitsPerSample) / 8;
  const byteRate = sampleRate * blockAlign;

  writeAscii(0, 'RIFF');
  view.setUint32(4, 36 + usableLength, true);
  writeAscii(8, 'WAVE');
  writeAscii(12, 'fmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, numChannels, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, byteRate, true);
  view.setUint16(32, blockAlign, true);
  view.setUint16(34, bitsPerSample, true);
  writeAscii(36, 'data');
  view.setUint32(40, usableLength, true);

  new Uint8Array(wavBuffer, 44).set(pcmBytes.subarray(0, usableLength));
  return new Uint8Array(wavBuffer);
}

function createAudioBufferFromPcm16(
  audioCtx: AudioContext,
  pcmBytes: Uint8Array,
  sampleRate = 24000
): AudioBuffer {
  const sampleCount = Math.floor(pcmBytes.byteLength / 2);
  if (sampleCount <= 0) {
    throw new Error('Data PCM audio terlalu pendek.');
  }
  const buffer = audioCtx.createBuffer(1, sampleCount, sampleRate);
  const channelData = buffer.getChannelData(0);
  const view = new DataView(pcmBytes.buffer, pcmBytes.byteOffset, sampleCount * 2);
  for (let i = 0; i < sampleCount; i++) {
    channelData[i] = view.getInt16(i * 2, true) / 32768;
  }
  return buffer;
}

async function resolveSupabaseAuthToken(): Promise<string> {
  const anonKey =
    supabaseKey ||
    (import.meta as any)?.env?.VITE_SUPABASE_ANON_KEY ||
    'sb_publishable_zXY2aPqOnPt7j1QKdoZFxQ_x6rOon0U';

  try {
    const { data: sessionData } = await supabase.auth.getSession();
    let currentSession = sessionData?.session;

    if (currentSession?.expires_at) {
      const nowSec = Math.floor(Date.now() / 1000);
      if (currentSession.expires_at - nowSec < 60) {
        const { data: refreshed } = await supabase.auth.refreshSession();
        if (refreshed?.session) {
          currentSession = refreshed.session;
        }
      }
    }

    if (currentSession?.access_token) {
      return currentSession.access_token;
    }
  } catch {
    // Fallback ke anonKey jika sesi auth tidak tersedia
  }
  return anonKey;
}

function formatCallDuration(totalSeconds: number): string {
  const mins = Math.floor(totalSeconds / 60);
  const secs = totalSeconds % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

export const BluefoxLiveModal: React.FC<BluefoxLiveModalProps> = ({
  isOpen,
  onClose,
  userId,
  userName,
  activeSessionId,
  onSessionChange,
  onSyncMessages,
}) => {
  const [liveState, setLiveState] = useState<BluefoxLiveState>('IDLE');
  const [processingSubStatus, setProcessingSubStatus] = useState<string>('Memproses suara...');
  const [sessions, setSessions] = useState<SessionBluefox[]>([]);
  const [sessionId, setSessionId] = useState<string | null>(activeSessionId || null);
  const [dbMessages, setDbMessages] = useState<MessageBluefox[]>([]);
  const [liveTranscriptPreview, setLiveTranscriptPreview] = useState<string>('');
  const [liveResponsePreview, setLiveResponsePreview] = useState<string>('');
  const [isMuted, setIsMuted] = useState<boolean>(false);
  const [isAiAudioMuted, setIsAiAudioMuted] = useState<boolean>(false);
  const [showTranscript, setShowTranscript] = useState<boolean>(true);
  const [showSessionList, setShowSessionList] = useState<boolean>(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [errorDetail, setErrorDetail] = useState<ErrorDetailPayload | null>(null);
  const [audioLevel, setAudioLevel] = useState<number>(0);
  const [voiceActive, setVoiceActive] = useState<boolean>(false);
  const [silenceProgress, setSilenceProgress] = useState<number>(0);
  const [callSeconds, setCallSeconds] = useState<number>(0);
  const [isStartingSession, setIsStartingSession] = useState<boolean>(false);

  // Pilihan Suara ID Voice (nadine, dll.) tanpa pemilihan model AI
  const [selectedVoiceId, setSelectedVoiceId] = useState<string>(() => {
    try {
      return localStorage.getItem('bluefox_live_voice_id') || 'nadine';
    } catch {
      return 'nadine';
    }
  });
  const [customVoiceInput, setCustomVoiceInput] = useState<string>('');
  const [isVoiceSettingsOpen, setIsVoiceSettingsOpen] = useState<boolean>(false);

  // Refs untuk mencegah stale closure di callback Web Audio / MediaRecorder / Audio
  const liveStateRef = useRef<BluefoxLiveState>('IDLE');
  const sessionIdRef = useRef<string | null>(activeSessionId || null);
  const isSessionActiveRef = useRef<boolean>(false);
  const isMutedRef = useRef<boolean>(false);
  const isAiAudioMutedRef = useRef<boolean>(false);
  const selectedVoiceRef = useRef<string>(selectedVoiceId);
  const mediaStreamRef = useRef<MediaStream | null>(null);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const recordedChunksRef = useRef<Blob[]>([]);
  const audioContextRef = useRef<AudioContext | null>(null);
  const analyserRef = useRef<AnalyserNode | null>(null);
  const sourceNodeRef = useRef<MediaStreamAudioSourceNode | null>(null);
  const aiGainNodeRef = useRef<GainNode | null>(null);
  const activeBufferSourceRef = useRef<AudioBufferSourceNode | null>(null);
  const rafIdRef = useRef<number | null>(null);
  const audioPlayerRef = useRef<HTMLAudioElement | null>(null);
  const activeAudioUrlRef = useRef<string | null>(null);
  const activeFetchAbortRef = useRef<AbortController | null>(null);
  const hasSpokenInTurnRef = useRef<boolean>(false);
  const speechFramesCountRef = useRef<number>(0);
  const silenceStartTimeRef = useRef<number | null>(null);
  const smoothedLevelRef = useRef<number>(0);
  const processingStageTimerRef = useRef<number | null>(null);
  const transcriptEndRef = useRef<HTMLDivElement | null>(null);

  const setLiveStateSync = useCallback((next: BluefoxLiveState) => {
    liveStateRef.current = next;
    setLiveState(next);
  }, []);

  const clearError = useCallback(() => {
    setErrorMessage(null);
    setErrorDetail(null);
  }, []);

  const setStructuredError = useCallback(
    (msg: string, detail: ErrorDetailPayload = { stage: 'CLIENT_ERROR', status: 'ERR' }) => {
      setErrorMessage(msg);
      setErrorDetail({
        ...detail,
        timestamp: detail.timestamp || new Date().toISOString(),
      });
    },
    []
  );

  useEffect(() => {
    selectedVoiceRef.current = selectedVoiceId;
    try {
      localStorage.setItem('bluefox_live_voice_id', selectedVoiceId);
    } catch {}
  }, [selectedVoiceId]);

  useEffect(() => {
    isMutedRef.current = isMuted;
    if (mediaStreamRef.current) {
      mediaStreamRef.current.getAudioTracks().forEach((track) => {
        track.enabled = !isMuted;
      });
    }
    if (isMuted) {
      setAudioLevel(0);
      setVoiceActive(false);
      setSilenceProgress(0);
      silenceStartTimeRef.current = null;
    }
  }, [isMuted]);

  useEffect(() => {
    isAiAudioMutedRef.current = isAiAudioMuted;
    const ctx = audioContextRef.current;
    if (aiGainNodeRef.current && ctx && ctx.state !== 'closed') {
      try {
        aiGainNodeRef.current.gain.setValueAtTime(isAiAudioMuted ? 0 : 1, ctx.currentTime);
      } catch {
        aiGainNodeRef.current.gain.value = isAiAudioMuted ? 0 : 1;
      }
    }
    if (audioPlayerRef.current) {
      audioPlayerRef.current.muted = isAiAudioMuted;
      audioPlayerRef.current.volume = isAiAudioMuted ? 0 : 1;
    }
  }, [isAiAudioMuted]);

  // Muat daftar sesi dari public.session_bluefox
  const loadSessionsFromDb = useCallback(async (): Promise<SessionBluefox[]> => {
    try {
      let query = supabase
        .from('session_bluefox')
        .select('id, user_id, title, created_at, updated_at')
        .order('updated_at', { ascending: false });

      if (userId) {
        query = query.eq('user_id', userId);
      }

      const { data, error } = await query;
      if (error) {
        setStructuredError(`Gagal memuat daftar sesi: ${error.message}`, {
          stage: 'DB_SELECT_SESSION',
          status: 'DB_ERR',
          raw: error.message,
          parsed: error,
        });
        return [];
      }

      const list = (data || []) as SessionBluefox[];
      setSessions(list);
      return list;
    } catch (err: any) {
      setStructuredError(err?.message || 'Gagal memuat daftar sesi dari database.', {
        stage: 'DB_SELECT_SESSION',
        status: 'DB_ERR',
        raw: err?.message || String(err),
      });
      return [];
    }
  }, [setStructuredError, userId]);

  // Muat pesan dari public.message_bluefox berdasarkan session_id
  const loadMessagesFromDb = useCallback(
    async (targetSessionId: string | null) => {
      if (!targetSessionId) {
        setDbMessages([]);
        return;
      }

      try {
        const { data, error } = await supabase
          .from('message_bluefox')
          .select(
            'id, session_id, user_message, ai_response, attachments, created_at, bluefox_code, image_url'
          )
          .eq('session_id', targetSessionId)
          .order('created_at', { ascending: true });

        if (error) {
          setStructuredError(`Gagal memuat pesan sesi: ${error.message}`, {
            stage: 'DB_SELECT_MESSAGE',
            status: 'DB_ERR',
            raw: error.message,
            parsed: error,
          });
          return;
        }

        const rows = (data || []) as MessageBluefox[];
        setDbMessages(rows);
        if (rows.length > 0) {
          const last = rows[rows.length - 1];
          if (last.user_message) setLiveTranscriptPreview(last.user_message);
          if (last.ai_response) setLiveResponsePreview(last.ai_response);
        }
      } catch (err: any) {
        setStructuredError(err?.message || 'Gagal memuat pesan sesi dari database.', {
          stage: 'DB_SELECT_MESSAGE',
          status: 'DB_ERR',
          raw: err?.message || String(err),
        });
      }
    },
    [setStructuredError]
  );

  // Sinkronkan activeSessionId dari Chat Biasa saat Modal Live dibuka
  useEffect(() => {
    if (!isOpen) return;

    let cancelled = false;
    (async () => {
      const dbSessions = await loadSessionsFromDb();
      if (cancelled) return;

      const preferred = activeSessionId || sessionIdRef.current;
      if (preferred) {
        sessionIdRef.current = preferred;
        setSessionId(preferred);
        await loadMessagesFromDb(preferred);
      } else if (dbSessions.length > 0) {
        const latestId = dbSessions[0].id;
        sessionIdRef.current = latestId;
        setSessionId(latestId);
        await loadMessagesFromDb(latestId);
      } else {
        setDbMessages([]);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [activeSessionId, isOpen, loadMessagesFromDb, loadSessionsFromDb]);

  // Timer durasi sesi aktif
  useEffect(() => {
    if (!isOpen || liveState === 'IDLE') {
      if (liveState === 'IDLE') setCallSeconds(0);
      return;
    }
    const timer = window.setInterval(() => {
      setCallSeconds((prev) => prev + 1);
    }, 1000);
    return () => window.clearInterval(timer);
  }, [isOpen, liveState]);

  // Auto-scroll riwayat pesan saat terbuka
  useEffect(() => {
    if (showTranscript && transcriptEndRef.current) {
      transcriptEndRef.current.scrollIntoView({ behavior: 'smooth' });
    }
  }, [dbMessages, liveTranscriptPreview, liveResponsePreview, showTranscript]);

  // Rotasi teks status saat PROCESSING
  useEffect(() => {
    if (processingStageTimerRef.current) {
      window.clearInterval(processingStageTimerRef.current);
      processingStageTimerRef.current = null;
    }
    if (liveState === 'PROCESSING') {
      const stages = ['Mengirim audio...', 'Memproses percakapan...', 'Menyiapkan suara...'];
      let idx = 0;
      setProcessingSubStatus(stages[0]);
      processingStageTimerRef.current = window.setInterval(() => {
        idx = Math.min(stages.length - 1, idx + 1);
        setProcessingSubStatus(stages[idx]);
      }, 1400);
    }
    return () => {
      if (processingStageTimerRef.current) {
        window.clearInterval(processingStageTimerRef.current);
        processingStageTimerRef.current = null;
      }
    };
  }, [liveState]);

  const stopAudioPlayback = useCallback(() => {
    if (activeBufferSourceRef.current) {
      try {
        activeBufferSourceRef.current.onended = null;
        activeBufferSourceRef.current.stop();
        activeBufferSourceRef.current.disconnect();
      } catch {
        // Abaikan jika source sudah berhenti
      }
      activeBufferSourceRef.current = null;
    }
    if (audioPlayerRef.current) {
      try {
        audioPlayerRef.current.onended = null;
        audioPlayerRef.current.onerror = null;
        audioPlayerRef.current.pause();
        audioPlayerRef.current.currentTime = 0;
      } catch {
        // Abaikan error saat menghentikan elemen audio
      }
    }
    if (activeAudioUrlRef.current) {
      URL.revokeObjectURL(activeAudioUrlRef.current);
      activeAudioUrlRef.current = null;
    }
  }, []);

  const stopRafMonitor = useCallback(() => {
    if (rafIdRef.current !== null) {
      window.cancelAnimationFrame(rafIdRef.current);
      rafIdRef.current = null;
    }
  }, []);

  const stopActiveRecorder = useCallback((discard: boolean) => {
    const rec = mediaRecorderRef.current;
    if (rec && rec.state !== 'inactive') {
      if (discard) {
        rec.ondataavailable = null;
        rec.onstop = null;
      }
      try {
        rec.stop();
      } catch {
        // Abaikan jika recorder sudah berhenti
      }
    }
    mediaRecorderRef.current = null;
    if (discard) {
      recordedChunksRef.current = [];
    }
  }, []);

  const releaseMediaResources = useCallback(() => {
    stopRafMonitor();
    stopActiveRecorder(true);
    stopAudioPlayback();

    if (activeFetchAbortRef.current) {
      try {
        activeFetchAbortRef.current.abort();
      } catch {
        // Abaikan
      }
      activeFetchAbortRef.current = null;
    }

    if (sourceNodeRef.current) {
      try {
        sourceNodeRef.current.disconnect();
      } catch {
        // Abaikan
      }
      sourceNodeRef.current = null;
    }
    if (aiGainNodeRef.current) {
      try {
        aiGainNodeRef.current.disconnect();
      } catch {
        // Abaikan
      }
      aiGainNodeRef.current = null;
    }
    analyserRef.current = null;

    if (audioContextRef.current) {
      try {
        if (audioContextRef.current.state !== 'closed') {
          audioContextRef.current.close().catch(() => {});
        }
      } catch {
        // Abaikan
      }
      audioContextRef.current = null;
    }

    if (mediaStreamRef.current) {
      mediaStreamRef.current.getTracks().forEach((track) => {
        try {
          track.stop();
        } catch {
          // Abaikan
        }
      });
      mediaStreamRef.current = null;
    }

    setAudioLevel(0);
    setVoiceActive(false);
    setSilenceProgress(0);
    hasSpokenInTurnRef.current = false;
    speechFramesCountRef.current = 0;
    silenceStartTimeRef.current = null;
  }, [stopActiveRecorder, stopAudioPlayback, stopRafMonitor]);

  // Panggil Edge Function bluefox-live dengan JSON atau FormData + parsing error detail terstruktur
  const callBluefoxLiveEdge = useCallback(
    async (
      payload: FormData | Record<string, unknown>,
      options?: { signal?: AbortSignal; keepalive?: boolean; stageLabel?: string }
    ) => {
      const token = await resolveSupabaseAuthToken();
      const anonKey =
        supabaseKey ||
        (import.meta as any)?.env?.VITE_SUPABASE_ANON_KEY ||
        'sb_publishable_zXY2aPqOnPt7j1QKdoZFxQ_x6rOon0U';

      const isForm = payload instanceof FormData;
      const res = await fetch(BLUEFOX_LIVE_EDGE_URL, {
        method: 'POST',
        headers: {
          apikey: anonKey,
          Authorization: `Bearer ${token}`,
          ...(isForm ? {} : { 'Content-Type': 'application/json' }),
        },
        body: isForm ? payload : JSON.stringify(payload),
        signal: options?.signal,
        keepalive: options?.keepalive,
      });

      const contentType = (res.headers.get('content-type') || '').toLowerCase();

      if (contentType.startsWith('audio/') || contentType.includes('application/octet-stream')) {
        if (!res.ok) {
          return {
            ok: false as const,
            error: `Edge Function bluefox-live mengembalikan status HTTP ${res.status}.`,
            detail: {
              stage: options?.stageLabel || 'EDGE_HTTP_ERROR',
              status: res.status,
              raw: `Binary response (${contentType}) HTTP ${res.status}`,
            } satisfies ErrorDetailPayload,
            data: {} as Record<string, any>,
          };
        }
        const arrayBuf = await res.arrayBuffer();
        return {
          ok: true as const,
          isBinaryAudio: true as const,
          audioBytes: new Uint8Array(arrayBuf),
          audioMime: contentType,
          data: {} as Record<string, any>,
        };
      }

      const rawText = await res.text();
      let parsedJson: Record<string, any> = {};
      let parseFailed = false;
      try {
        parsedJson = rawText ? JSON.parse(rawText) : {};
      } catch {
        parseFailed = true;
      }

      if (parseFailed) {
        return {
          ok: false as const,
          error: `Respons server tidak valid JSON (HTTP ${res.status}).`,
          detail: {
            stage: 'RESPONSE_PARSE',
            status: res.status,
            raw: rawText,
          } satisfies ErrorDetailPayload,
          data: {} as Record<string, any>,
        };
      }

      if (!res.ok || parsedJson.success === false) {
        const detailFromEdge =
          parsedJson.error_detail && typeof parsedJson.error_detail === 'object'
            ? (parsedJson.error_detail as ErrorDetailPayload)
            : null;

        return {
          ok: false as const,
          error: String(
            parsedJson.error ||
              parsedJson.message ||
              `Edge Function bluefox-live gagal dengan status HTTP ${res.status}.`
          ),
          detail: {
            stage: detailFromEdge?.stage || options?.stageLabel || 'EDGE_HTTP_ERROR',
            status: detailFromEdge?.status ?? res.status,
            raw: detailFromEdge?.raw || rawText,
            parsed: detailFromEdge?.parsed ?? parsedJson,
            timestamp: detailFromEdge?.timestamp || new Date().toISOString(),
            transcript: detailFromEdge?.transcript ?? parsedJson.transcript,
            response_text: detailFromEdge?.response_text ?? parsedJson.response_text,
            saved_to_db: detailFromEdge?.saved_to_db ?? parsedJson.saved_to_db,
          } satisfies ErrorDetailPayload,
          data: parsedJson,
        };
      }

      return {
        ok: true as const,
        isBinaryAudio: false as const,
        data: parsedJson,
      };
    },
    []
  );

  // Akhiri status panggilan Live tanpa menghapus sesi dari session_bluefox
  const endSessionRemote = useCallback(
    async (targetSessionId: string | null) => {
      if (!targetSessionId) return;
      try {
        const controller = new AbortController();
        const timeoutId = window.setTimeout(() => controller.abort(), SUPABASE_EDGE_TIMEOUT_MS);

        await callBluefoxLiveEdge(
          {
            action: 'end_session',
            session_id: targetSessionId,
          },
          { signal: controller.signal, keepalive: true, stageLabel: 'EDGE_END_SESSION' }
        ).finally(() => {
          window.clearTimeout(timeoutId);
        });
      } catch {
        // Penutupan sesi bersifat best-effort agar UI tetap responsif
      }
    },
    [callBluefoxLiveEdge]
  );

  // Bersihkan resource media saat modal ditutup (JANGAN hapus sessionId atau sesi DB)
  useEffect(() => {
    if (!isOpen) {
      isSessionActiveRef.current = false;
      releaseMediaResources();
      setLiveStateSync('IDLE');
    }
  }, [isOpen, releaseMediaResources, setLiveStateSync]);

  // Ref forward-declaration untuk memicu siklus rekaman berikutnya setelah audio selesai diputar
  const startListeningTurnRef = useRef<() => void>(() => {});

  const playAssistantAudio = useCallback(
    async (
      audioPayload: string | Uint8Array,
      options?: { sampleRate?: number; mimeType?: string }
    ) => {
      if (!isSessionActiveRef.current) return;

      stopAudioPlayback();
      setLiveStateSync('SPEAKING');

      const finishSpeakingTurn = () => {
        if (isSessionActiveRef.current && liveStateRef.current === 'SPEAKING') {
          startListeningTurnRef.current();
        }
      };

      const playViaHtmlAudio = async (srcUrl: string, shouldRevoke: boolean) => {
        let audio = audioPlayerRef.current;
        if (!audio) {
          audio = new Audio();
          audio.preload = 'auto';
          audioPlayerRef.current = audio;
        }
        if (shouldRevoke) {
          activeAudioUrlRef.current = srcUrl;
        }
        audio.muted = isAiAudioMutedRef.current;
        audio.volume = isAiAudioMutedRef.current ? 0 : 1;
        audio.src = srcUrl;

        audio.onended = () => {
          if (shouldRevoke && activeAudioUrlRef.current === srcUrl) {
            URL.revokeObjectURL(srcUrl);
            activeAudioUrlRef.current = null;
          }
          finishSpeakingTurn();
        };

        audio.onerror = () => {
          if (shouldRevoke && activeAudioUrlRef.current === srcUrl) {
            URL.revokeObjectURL(srcUrl);
            activeAudioUrlRef.current = null;
          }
          if (isSessionActiveRef.current) {
            setStructuredError(
              'Gagal memutar audio balasan dari Bluefox Live. Kembali mendengarkan...',
              {
                stage: 'AUDIO_PLAYBACK',
                status: 'AUDIO_ERR',
                raw: 'HTMLAudioElement onerror triggered',
              }
            );
            startListeningTurnRef.current();
          }
        };

        await audio.play();
      };

      try {
        if (typeof audioPayload === 'string' && /^https?:\/\//i.test(audioPayload.trim())) {
          await playViaHtmlAudio(audioPayload.trim(), false);
          return;
        }

        let audioBytes: Uint8Array;
        let detectedMime = (options?.mimeType || '').toLowerCase();
        let sampleRateHint = options?.sampleRate;

        if (typeof audioPayload === 'string') {
          const decoded = normalizeAndDecodeBase64(audioPayload);
          audioBytes = decoded.bytes;
          if (!detectedMime) detectedMime = decoded.mimeType;
          if (!sampleRateHint && decoded.sampleRate) sampleRateHint = decoded.sampleRate;
        } else {
          audioBytes = audioPayload;
          if (!detectedMime) detectedMime = detectContainerMime(audioBytes);
        }

        if (!audioBytes || audioBytes.byteLength === 0) {
          throw new Error('Data audio balasan kosong.');
        }

        const effectiveRate = sampleRateHint && sampleRateHint > 0 ? sampleRateHint : 24000;
        const containerMime = detectContainerMime(audioBytes);
        const isExplicitRawPcm =
          !containerMime &&
          (detectedMime.includes('pcm') ||
            detectedMime.includes('l16') ||
            detectedMime.includes('raw'));

        let audioCtx = audioContextRef.current;
        if (!audioCtx || audioCtx.state === 'closed') {
          const AudioCtx = window.AudioContext || (window as any).webkitAudioContext;
          audioCtx = new AudioCtx();
          audioContextRef.current = audioCtx;
        }
        if (audioCtx.state === 'suspended') {
          await audioCtx.resume();
        }
        if (!aiGainNodeRef.current) {
          const gainNode = audioCtx.createGain();
          gainNode.gain.value = isAiAudioMutedRef.current ? 0 : 1;
          gainNode.connect(audioCtx.destination);
          aiGainNodeRef.current = gainNode;
        } else {
          aiGainNodeRef.current.gain.setValueAtTime(
            isAiAudioMutedRef.current ? 0 : 1,
            audioCtx.currentTime
          );
        }

        let decodedBuffer: AudioBuffer | null = null;
        if (!isExplicitRawPcm) {
          try {
            const copy = audioBytes.slice().buffer;
            decodedBuffer = await audioCtx.decodeAudioData(copy);
          } catch {
            try {
              const wavBytes = wrapPcm16ToWavBytes(audioBytes, effectiveRate, 1);
              decodedBuffer = await audioCtx.decodeAudioData(wavBytes.slice().buffer);
              audioBytes = wavBytes;
              detectedMime = 'audio/wav';
            } catch {
              if (!containerMime && audioBytes.byteLength >= 64) {
                decodedBuffer = createAudioBufferFromPcm16(audioCtx, audioBytes, effectiveRate);
              }
            }
          }
        } else {
          const wavBytes = wrapPcm16ToWavBytes(audioBytes, effectiveRate, 1);
          try {
            decodedBuffer = await audioCtx.decodeAudioData(wavBytes.slice().buffer);
          } catch {
            decodedBuffer = createAudioBufferFromPcm16(audioCtx, audioBytes, effectiveRate);
          }
        }

        if (decodedBuffer) {
          if (!isSessionActiveRef.current) return;
          const bufferSource = audioCtx.createBufferSource();
          bufferSource.buffer = decodedBuffer;
          bufferSource.connect(aiGainNodeRef.current);
          activeBufferSourceRef.current = bufferSource;

          bufferSource.onended = () => {
            if (activeBufferSourceRef.current === bufferSource) {
              activeBufferSourceRef.current = null;
            }
            finishSpeakingTurn();
          };

          bufferSource.start(0);
          return;
        }

        const fallbackBytes =
          containerMime || !isExplicitRawPcm
            ? audioBytes
            : wrapPcm16ToWavBytes(audioBytes, effectiveRate, 1);
        const fallbackMime = containerMime || detectedMime || 'audio/mpeg';
        const blob = new Blob([fallbackBytes.slice()], { type: fallbackMime });
        const objectUrl = URL.createObjectURL(blob);
        await playViaHtmlAudio(objectUrl, true);
      } catch (playErr: any) {
        const errMsg = playErr?.message || 'Pemutaran audio diblokir oleh browser.';
        setStructuredError(`Audio balasan tidak dapat diputar: ${errMsg}`, {
          stage: 'AUDIO_DECODE',
          status: 'AUDIO_ERR',
          raw: errMsg,
        });
        if (isSessionActiveRef.current) {
          startListeningTurnRef.current();
        }
      }
    },
    [setLiveStateSync, setStructuredError, stopAudioPlayback]
  );

  const sendAudioTurnToEdge = useCallback(
    async (audioBlob: Blob, activeSid: string) => {
      if (!isSessionActiveRef.current) return;

      if (!audioBlob || audioBlob.size < 400) {
        if (isSessionActiveRef.current) {
          startListeningTurnRef.current();
        }
        return;
      }

      setLiveStateSync('PROCESSING');
      clearError();

      const controller = new AbortController();
      activeFetchAbortRef.current = controller;
      let timedOut = false;
      const timeoutId = window.setTimeout(() => {
        timedOut = true;
        controller.abort();
      }, SUPABASE_EDGE_TIMEOUT_MS);

      try {
        const ext = getFileExtensionFromMime(audioBlob.type);
        const activeVoice = selectedVoiceRef.current || 'nadine';

        const formData = new FormData();
        formData.append('action', 'turn');
        formData.append('session_id', activeSid);
        if (userId) {
          formData.append('user_id', userId);
        }
        formData.append('voice', activeVoice);
        formData.append('audio', audioBlob, `turn-audio.${ext}`);

        const res = await callBluefoxLiveEdge(formData, {
          signal: controller.signal,
          stageLabel: 'EDGE_TURN',
        });

        // Selalu muat ulang sesi & pesan dari session_bluefox dan message_bluefox
        // agar tampil di mode Live dan Chat Biasa meskipun mode Live ditutup di tengah jalan
        await loadSessionsFromDb();
        await loadMessagesFromDb(activeSid);
        await onSyncMessages?.(activeSid);

        if (!res.ok) {
          if (!isSessionActiveRef.current) return;
          setStructuredError(res.error, res.detail);
          if (res.detail?.transcript) setLiveTranscriptPreview(res.detail.transcript);
          if (res.detail?.response_text) setLiveResponsePreview(res.detail.response_text);

          if (isSessionActiveRef.current && !isMutedRef.current) {
            startListeningTurnRef.current();
          } else {
            setLiveStateSync('IDLE');
          }
          return;
        }

        if (res.isBinaryAudio) {
          if (!isSessionActiveRef.current) {
            setLiveStateSync('IDLE');
            return;
          }
          if (res.audioBytes.byteLength > 0) {
            await playAssistantAudio(res.audioBytes, { mimeType: res.audioMime });
            return;
          }
          if (isSessionActiveRef.current) {
            startListeningTurnRef.current();
          }
          return;
        }

        const data = res.data;
        if (data?.session_id && data.session_id !== sessionIdRef.current) {
          sessionIdRef.current = data.session_id;
          setSessionId(data.session_id);
          onSessionChange?.(data.session_id);
        }

        const transcriptText = typeof data?.transcript === 'string' ? data.transcript.trim() : '';
        const replyText = typeof data?.response_text === 'string' ? data.response_text.trim() : '';

        if (transcriptText) setLiveTranscriptPreview(transcriptText);
        if (replyText) setLiveResponsePreview(replyText);

        // Jika pengguna sudah menutup mode Live saat proses berjalan, teks sudah tersimpan di DB
        if (!isSessionActiveRef.current) {
          setLiveStateSync('IDLE');
          return;
        }

        const rawAudioCandidate =
          data?.audio_base64 ??
          data?.audioBase64 ??
          data?.tts_audio ??
          data?.audio_data ??
          (typeof data?.audio === 'string'
            ? data.audio
            : data?.audio?.data || data?.audio?.base64) ??
          data?.audio_url ??
          data?.audioUrl ??
          '';

        const audioPayload = typeof rawAudioCandidate === 'string' ? rawAudioCandidate.trim() : '';
        const sampleRateHint = Number(
          data?.sample_rate || data?.sampleRate || data?.audio?.sample_rate || 0
        );
        const mimeHint = String(
          data?.audio_content_type ||
            data?.audio_mime ||
            data?.mime_type ||
            data?.audio_format ||
            data?.format ||
            ''
        );

        if (audioPayload) {
          await playAssistantAudio(audioPayload, {
            sampleRate:
              Number.isFinite(sampleRateHint) && sampleRateHint > 0 ? sampleRateHint : undefined,
            mimeType: mimeHint || undefined,
          });
        } else {
          if (!transcriptText && !replyText) {
            setStructuredError('Suara tidak terdengar jelas. Silakan bicara kembali.', {
              stage: 'STT_EMPTY',
              status: 'NO_SPEECH',
              parsed: data,
            });
          }
          if (isSessionActiveRef.current) {
            startListeningTurnRef.current();
          }
        }
      } catch (err: any) {
        if (!isSessionActiveRef.current) return;
        if (err?.name === 'AbortError' && !timedOut) {
          return;
        }
        const msg = timedOut
          ? 'Permintaan ke Supabase Edge Function bluefox-live melebihi batas waktu (150 detik).'
          : err?.message || 'Gagal berkomunikasi dengan layanan Bluefox Live.';
        setStructuredError(msg, {
          stage: timedOut ? 'EDGE_TIMEOUT' : 'EDGE_NETWORK',
          status: timedOut ? 'TIMEOUT' : 'NETWORK_ERR',
          raw: err?.stack || err?.message || String(err),
        });
        if (isSessionActiveRef.current && !isMutedRef.current) {
          startListeningTurnRef.current();
        } else {
          setLiveStateSync('IDLE');
        }
      } finally {
        window.clearTimeout(timeoutId);
        if (activeFetchAbortRef.current === controller) {
          activeFetchAbortRef.current = null;
        }
      }
    },
    [
      callBluefoxLiveEdge,
      clearError,
      loadMessagesFromDb,
      loadSessionsFromDb,
      onSessionChange,
      onSyncMessages,
      playAssistantAudio,
      setLiveStateSync,
      setStructuredError,
      userId,
    ]
  );

  const startVadAndAudioMeterLoop = useCallback(() => {
    stopRafMonitor();

    const analyser = analyserRef.current;
    if (!analyser) return;

    const dataArray = new Uint8Array(analyser.frequencyBinCount);

    const tick = () => {
      if (!isSessionActiveRef.current) return;

      analyser.getByteTimeDomainData(dataArray);
      let sumSquares = 0;
      for (let i = 0; i < dataArray.length; i++) {
        const normalized = (dataArray[i] - 128) / 128;
        sumSquares += normalized * normalized;
      }
      const rms = Math.sqrt(sumSquares / dataArray.length);
      const amplified = Math.min(1, rms * 4.5);

      if (liveStateRef.current === 'LISTENING' && !isMutedRef.current) {
        smoothedLevelRef.current = smoothedLevelRef.current * 0.72 + amplified * 0.28;
        setAudioLevel(smoothedLevelRef.current);

        if (rms >= SPEECH_RMS_THRESHOLD) {
          speechFramesCountRef.current += 1;
          if (speechFramesCountRef.current >= 3) {
            hasSpokenInTurnRef.current = true;
            setVoiceActive(true);
          }
          silenceStartTimeRef.current = null;
          setSilenceProgress(0);
        } else if (hasSpokenInTurnRef.current && rms <= SILENCE_RMS_THRESHOLD) {
          setVoiceActive(false);
          const now = performance.now();
          if (silenceStartTimeRef.current === null) {
            silenceStartTimeRef.current = now;
          }
          const elapsed = now - silenceStartTimeRef.current;
          setSilenceProgress(Math.min(1, elapsed / SILENCE_DURATION_MS));

          if (elapsed >= SILENCE_DURATION_MS) {
            silenceStartTimeRef.current = null;
            setSilenceProgress(0);
            setVoiceActive(false);
            const rec = mediaRecorderRef.current;
            if (rec && rec.state === 'recording') {
              try {
                rec.stop();
              } catch {
                // Abaikan jika gagal stop
              }
            }
          }
        }
      } else if (liveStateRef.current === 'SPEAKING') {
        const t = performance.now() / 180;
        const pulse = 0.35 + Math.abs(Math.sin(t)) * 0.45 + Math.abs(Math.cos(t * 0.7)) * 0.15;
        setAudioLevel(pulse);
      } else {
        smoothedLevelRef.current = smoothedLevelRef.current * 0.85;
        setAudioLevel(smoothedLevelRef.current);
      }

      rafIdRef.current = window.requestAnimationFrame(tick);
    };

    rafIdRef.current = window.requestAnimationFrame(tick);
  }, [stopRafMonitor]);

  const startListeningTurn = useCallback(() => {
    if (!isSessionActiveRef.current || !mediaStreamRef.current) return;

    stopActiveRecorder(true);
    hasSpokenInTurnRef.current = false;
    speechFramesCountRef.current = 0;
    silenceStartTimeRef.current = null;
    setSilenceProgress(0);
    setVoiceActive(false);
    setLiveStateSync('LISTENING');

    try {
      const mimeType = getSupportedRecorderMimeType();
      const recorder = mimeType
        ? new MediaRecorder(mediaStreamRef.current, { mimeType })
        : new MediaRecorder(mediaStreamRef.current);

      recordedChunksRef.current = [];

      recorder.ondataavailable = (ev: BlobEvent) => {
        if (ev.data && ev.data.size > 0) {
          recordedChunksRef.current.push(ev.data);
        }
      };

      recorder.onstop = () => {
        const chunks = recordedChunksRef.current;
        recordedChunksRef.current = [];
        const activeSid = sessionIdRef.current;
        const shouldSend =
          isSessionActiveRef.current &&
          liveStateRef.current === 'LISTENING' &&
          hasSpokenInTurnRef.current &&
          chunks.length > 0 &&
          Boolean(activeSid);

        if (shouldSend && activeSid) {
          const blobType = recorder.mimeType || mimeType || 'audio/webm';
          const audioBlob = new Blob(chunks, { type: blobType });
          sendAudioTurnToEdge(audioBlob, activeSid);
        }
      };

      recorder.start(250);
      mediaRecorderRef.current = recorder;
      startVadAndAudioMeterLoop();
    } catch (recErr: any) {
      const msg = recErr?.message || 'Gagal memulai perekaman mikrofon.';
      setStructuredError(msg, {
        stage: 'RECORDER_INIT',
        status: 'ERR',
        raw: recErr?.stack || msg,
      });
      setLiveStateSync('IDLE');
    }
  }, [
    sendAudioTurnToEdge,
    setLiveStateSync,
    setStructuredError,
    startVadAndAudioMeterLoop,
    stopActiveRecorder,
  ]);

  useEffect(() => {
    startListeningTurnRef.current = startListeningTurn;
  }, [startListeningTurn]);

  const createNewLiveSession = useCallback(async (): Promise<string | null> => {
    clearError();
    const controller = new AbortController();
    activeFetchAbortRef.current = controller;
    let timedOut = false;
    const timeoutId = window.setTimeout(() => {
      timedOut = true;
      controller.abort();
    }, SUPABASE_EDGE_TIMEOUT_MS);

    try {
      const res = await callBluefoxLiveEdge(
        {
          action: 'start_session',
          user_id: userId || null,
          user_name: userName || null,
          title: 'Live Voice',
          voice: selectedVoiceRef.current || 'nadine',
        },
        { signal: controller.signal, stageLabel: 'EDGE_START_SESSION' }
      );

      if (!res.ok) {
        setStructuredError(res.error, res.detail);
        return null;
      }

      const createdId = String(
        res.data?.session_id || res.data?.id || res.data?.session?.id || ''
      ).trim();

      if (!createdId) {
        setStructuredError('Server tidak mengembalikan session_id untuk Bluefox Live.', {
          stage: 'EDGE_START_SESSION',
          status: 'NO_SESSION_ID',
          parsed: res.data,
        });
        return null;
      }

      sessionIdRef.current = createdId;
      setSessionId(createdId);
      setDbMessages([]);
      setLiveTranscriptPreview('');
      setLiveResponsePreview('');
      onSessionChange?.(createdId);
      await loadSessionsFromDb();
      await onSyncMessages?.(createdId);
      return createdId;
    } catch (err: any) {
      if (timedOut) {
        setStructuredError(
          'Koneksi inisialisasi sesi ke Supabase melebihi batas waktu (150 detik).',
          {
            stage: 'EDGE_TIMEOUT',
            status: 'TIMEOUT',
            raw: err?.message || 'Timeout 150s',
          }
        );
      } else {
        setStructuredError(err?.message || 'Gagal membuat sesi baru Bluefox Live.', {
          stage: 'EDGE_START_SESSION',
          status: 'NETWORK_ERR',
          raw: err?.stack || err?.message || String(err),
        });
      }
      return null;
    } finally {
      window.clearTimeout(timeoutId);
      if (activeFetchAbortRef.current === controller) {
        activeFetchAbortRef.current = null;
      }
    }
  }, [
    callBluefoxLiveEdge,
    clearError,
    loadSessionsFromDb,
    onSessionChange,
    onSyncMessages,
    setStructuredError,
    userId,
    userName,
  ]);

  const handleSelectSession = async (targetId: string) => {
    if (!targetId) return;
    setShowSessionList(false);
    sessionIdRef.current = targetId;
    setSessionId(targetId);
    setLiveTranscriptPreview('');
    setLiveResponsePreview('');
    onSessionChange?.(targetId);
    await loadMessagesFromDb(targetId);
    await onSyncMessages?.(targetId);
  };

  const handleStartLiveSession = async () => {
    if (isStartingSession || liveStateRef.current !== 'IDLE') return;

    clearError();
    setIsStartingSession(true);

    try {
      // 1. Minta izin mikrofon pengguna terlebih dahulu
      if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
        throw Object.assign(
          new Error('Browser Anda tidak mendukung akses mikrofon (WebRTC/getUserMedia).'),
          { stage: 'MIC_UNSUPPORTED' }
        );
      }

      const stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true,
        },
      });
      mediaStreamRef.current = stream;

      stream.getAudioTracks().forEach((track) => {
        track.enabled = !isMutedRef.current;
      });

      // 2. Siapkan AudioContext, AnalyserNode, dan GainNode dalam gesture klik
      const AudioCtx = window.AudioContext || (window as any).webkitAudioContext;
      const audioCtx = new AudioCtx();
      if (audioCtx.state === 'suspended') {
        await audioCtx.resume();
      }
      const source = audioCtx.createMediaStreamSource(stream);
      const analyser = audioCtx.createAnalyser();
      analyser.fftSize = 512;
      analyser.smoothingTimeConstant = 0.78;
      source.connect(analyser);

      const gainNode = audioCtx.createGain();
      gainNode.gain.value = isAiAudioMutedRef.current ? 0 : 1;
      gainNode.connect(audioCtx.destination);

      audioContextRef.current = audioCtx;
      sourceNodeRef.current = source;
      analyserRef.current = analyser;
      aiGainNodeRef.current = gainNode;

      // Unlock elemen Audio pada gesture klik pengguna agar pemutaran fallback lancar
      if (!audioPlayerRef.current) {
        audioPlayerRef.current = new Audio();
      }
      try {
        const unlockAudio = audioPlayerRef.current;
        unlockAudio.muted = true;
        unlockAudio.src = SILENT_WAV_DATA_URI;
        const unlockPromise = unlockAudio.play();
        if (unlockPromise && typeof unlockPromise.then === 'function') {
          unlockPromise
            .then(() => {
              unlockAudio.pause();
              unlockAudio.currentTime = 0;
              unlockAudio.muted = isAiAudioMutedRef.current;
            })
            .catch(() => {
              unlockAudio.muted = isAiAudioMutedRef.current;
            });
        }
      } catch {
        // Abaikan jika browser tidak mengizinkan silent unlock
      }

      // 3. Pakai sesi aktif dari session_bluefox atau buat baru lewat bluefox-live
      let targetSessionId = sessionIdRef.current || activeSessionId || null;
      if (targetSessionId) {
        const { data: existingRow } = await supabase
          .from('session_bluefox')
          .select('id')
          .eq('id', targetSessionId)
          .maybeSingle();

        if (!existingRow?.id) {
          targetSessionId = null;
        }
      }

      if (!targetSessionId) {
        targetSessionId = await createNewLiveSession();
        if (!targetSessionId) {
          releaseMediaResources();
          isSessionActiveRef.current = false;
          setLiveStateSync('IDLE');
          return;
        }
      } else {
        sessionIdRef.current = targetSessionId;
        setSessionId(targetSessionId);
        onSessionChange?.(targetSessionId);
        await loadMessagesFromDb(targetSessionId);
      }

      isSessionActiveRef.current = true;
      startListeningTurn();
    } catch (err: any) {
      releaseMediaResources();
      isSessionActiveRef.current = false;
      setLiveStateSync('IDLE');

      if (err?.name === 'NotAllowedError' || err?.name === 'PermissionDeniedError') {
        setStructuredError(
          'Izin mikrofon ditolak. Aktifkan izin mikrofon di pengaturan browser Anda lalu coba lagi.',
          {
            stage: 'MIC_PERMISSION',
            status: err.name,
            raw: err.message,
          }
        );
      } else if (err?.name === 'NotFoundError' || err?.name === 'DevicesNotFoundError') {
        setStructuredError('Perangkat mikrofon tidak ditemukan di perangkat Anda.', {
          stage: 'MIC_PERMISSION',
          status: err.name,
          raw: err.message,
        });
      } else {
        setStructuredError(err?.message || 'Tidak dapat memulai sesi Bluefox Live.', {
          stage: err?.stage || 'LIVE_INIT',
          status: err?.name || 'ERR',
          raw: err?.stack || err?.message || String(err),
        });
      }
    } finally {
      setIsStartingSession(false);
    }
  };

  // Klik Orb: mulai sesi, kirim suara, atau matikan/nyalakan speaker AI saat berbicara
  const handleOrbClick = () => {
    if (liveState === 'IDLE') {
      handleStartLiveSession();
      return;
    }

    if (liveState === 'SPEAKING') {
      setIsAiAudioMuted((prev) => !prev);
      return;
    }

    if (liveState === 'LISTENING') {
      const rec = mediaRecorderRef.current;
      if (rec && rec.state === 'recording' && hasSpokenInTurnRef.current) {
        silenceStartTimeRef.current = null;
        setSilenceProgress(0);
        try {
          rec.stop();
        } catch {
          // Abaikan
        }
      }
    }
  };

  // Interupsi (Barge-in) opsional lewat tombol terpisah saat AI sedang berbicara
  const handleInterruptSpeaking = () => {
    if (liveState !== 'SPEAKING') return;
    stopAudioPlayback();
    startListeningTurn();
  };

  // Tutup Mode Live tanpa menghapus sesi; seluruh pesan tetap tersimpan di Chat Biasa
  const handleEndCall = async () => {
    const activeSid = sessionIdRef.current;
    isSessionActiveRef.current = false;
    releaseMediaResources();
    setIsAiAudioMuted(false);
    setLiveStateSync('IDLE');

    if (activeSid) {
      await endSessionRemote(activeSid);
      await loadSessionsFromDb();
      await loadMessagesFromDb(activeSid);
      await onSyncMessages?.(activeSid);
    }
    onClose();
  };

  if (!isOpen) return null;

  const orbScale =
    liveState === 'LISTENING'
      ? 1 + audioLevel * 0.34
      : liveState === 'SPEAKING'
      ? isAiAudioMuted
        ? 1
        : 1 + audioLevel * 0.24
      : liveState === 'PROCESSING'
      ? 0.96
      : 1;

  const stateTitle =
    liveState === 'IDLE'
      ? 'Bluefox Live Siap'
      : liveState === 'LISTENING'
      ? isMuted
        ? 'Mikrofon Dibisukan'
        : voiceActive
        ? 'Mendengarkan suara Anda...'
        : 'Mendengarkan...'
      : liveState === 'PROCESSING'
      ? processingSubStatus
      : isAiAudioMuted
      ? 'Suara AI Dimatikan'
      : 'Bluefox Sedang Berbicara';

  const stateHint =
    liveState === 'IDLE'
      ? 'Ketuk tombol atau Orb untuk memulai percakapan suara'
      : liveState === 'LISTENING'
      ? isMuted
        ? 'Ketuk ikon mikrofon di bawah untuk melanjutkan bicara'
        : silenceProgress > 0.1
        ? 'Mengirim otomatis saat jeda selesai...'
        : 'Bicara secara alami, jeda 1.5 detik akan mengirim otomatis'
      : liveState === 'PROCESSING'
      ? 'Memproses suara melalui Edge Function bluefox-live'
      : isAiAudioMuted
      ? 'Ketuk Orb untuk menyalakan kembali suara AI'
      : 'Ketuk Orb untuk mematikan suara AI, atau sela di bawah';

  const activeVoiceOption = VOICE_OPTIONS.find((v) => v.id === selectedVoiceId);
  const activeVoiceLabel = activeVoiceOption?.label || selectedVoiceId;
  const activeSession = sessions.find((s) => s.id === sessionId) || null;

  return (
    <div
      className="fixed inset-0 z-50 flex flex-col justify-between bg-gradient-to-br from-slate-950 via-[#0a132c] to-indigo-950 text-slate-100 select-none overflow-hidden"
      style={{
        height: '100dvh',
        paddingTop: 'env(safe-area-inset-top)',
        paddingBottom: 'env(safe-area-inset-bottom)',
      }}
      role="dialog"
      aria-modal="true"
      aria-label="Bluefox Live Mode Percakapan Suara"
    >
      <style>{`
        @keyframes bluefoxIdlePulse {
          0%, 100% { transform: scale(1); opacity: 0.72; }
          50% { transform: scale(1.06); opacity: 0.95; }
        }
        @keyframes bluefoxOrbSpin {
          0% { transform: rotate(0deg); }
          100% { transform: rotate(360deg); }
        }
        @keyframes bluefoxWaveRipple {
          0% { transform: scale(0.95); opacity: 0.55; }
          100% { transform: scale(1.55); opacity: 0; }
        }
      `}</style>

      {/* Lapisan cahaya atmosfer lembut di belakang Orb */}
      <div className="pointer-events-none absolute inset-0 flex items-center justify-center overflow-hidden">
        <div
          className={cn(
            'w-[340px] h-[340px] sm:w-[460px] sm:h-[460px] rounded-full blur-3xl transition-all duration-700',
            liveState === 'IDLE' && 'bg-blue-600/15',
            liveState === 'LISTENING' && (voiceActive ? 'bg-sky-500/25' : 'bg-blue-500/20'),
            liveState === 'PROCESSING' && 'bg-indigo-500/25',
            liveState === 'SPEAKING' && (isAiAudioMuted ? 'bg-slate-500/15' : 'bg-cyan-400/25')
          )}
        />
      </div>

      {/* Header Atas Minimalis Glassmorphism */}
      <header className="relative z-20 flex items-center justify-between gap-2 px-4 sm:px-6 py-3.5 sm:py-4">
        <div className="flex items-center gap-3 min-w-0">
          <div className="w-10 h-10 rounded-2xl bg-white/5 border border-white/10 backdrop-blur-md flex items-center justify-center text-sky-300 shrink-0">
            <AudioLines size={19} />
          </div>
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <h2 className="text-sm sm:text-base font-semibold tracking-tight text-white truncate">
                Bluefox Live
              </h2>
              {liveState !== 'IDLE' && (
                <span className="h-2 w-2 rounded-full bg-emerald-400 animate-pulse shrink-0" />
              )}
            </div>
            <div className="flex items-center gap-2 text-xs text-slate-300/80">
              <span className="truncate max-w-[130px] sm:max-w-[200px]">
                {activeSession?.title || (liveState === 'IDLE' ? 'Siap terhubung' : 'Sesi aktif')}
              </span>
              {liveState !== 'IDLE' && (
                <>
                  <span aria-hidden="true">/</span>
                  <span className="font-mono tabular-nums text-sky-300">
                    {formatCallDuration(callSeconds)}
                  </span>
                </>
              )}
            </div>
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {/* Pemilih Sesi (public.session_bluefox) */}
          <div className="relative">
            <button
              type="button"
              onClick={() => setShowSessionList((prev) => !prev)}
              className="min-h-[44px] px-3 rounded-full bg-white/5 hover:bg-white/15 border border-white/10 backdrop-blur-md flex items-center gap-1.5 text-xs font-medium text-slate-200 transition-colors cursor-pointer active:scale-95"
              aria-label="Daftar sesi percakapan"
              title="Daftar sesi percakapan"
            >
              <span className="hidden sm:inline">Sesi</span>
              <span className="font-mono text-sky-300">{sessions.length}</span>
              <ChevronDown size={14} className={cn('transition-transform', showSessionList && 'rotate-180')} />
            </button>

            {showSessionList && (
              <div className="absolute right-0 mt-2 w-72 max-h-80 rounded-2xl border border-white/15 bg-slate-900/95 backdrop-blur-2xl shadow-2xl overflow-hidden z-40 flex flex-col">
                <div className="flex items-center justify-between px-3.5 py-2.5 border-b border-white/10">
                  <span className="text-xs font-semibold text-white">Sesi Tersimpan</span>
                  <button
                    type="button"
                    onClick={async () => {
                      setShowSessionList(false);
                      await createNewLiveSession();
                    }}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-blue-600/80 hover:bg-blue-500 text-[11px] font-medium text-white cursor-pointer"
                  >
                    <Plus size={12} />
                    <span>Sesi Baru</span>
                  </button>
                </div>
                <div className="overflow-y-auto p-1.5 space-y-1">
                  {sessions.length === 0 ? (
                    <p className="text-xs text-slate-400 text-center py-4">
                      Belum ada sesi di database.
                    </p>
                  ) : (
                    sessions.map((sess) => {
                      const selected = sess.id === sessionId;
                      return (
                        <button
                          key={sess.id}
                          type="button"
                          onClick={() => handleSelectSession(sess.id)}
                          className={cn(
                            'w-full text-left px-3 py-2 rounded-xl text-xs transition-colors cursor-pointer',
                            selected
                              ? 'bg-blue-600/35 border border-sky-400/50 text-white'
                              : 'hover:bg-white/10 text-slate-300 border border-transparent'
                          )}
                        >
                          <div className="font-medium truncate">
                            {sess.title || 'Percakapan Baru'}
                          </div>
                          <div className="text-[10px] text-slate-400 mt-0.5">
                            {new Date(sess.updated_at || sess.created_at).toLocaleString('id-ID')}
                          </div>
                        </button>
                      );
                    })
                  )}
                </div>
              </div>
            )}
          </div>

          {/* Tombol Pilih Suara (Voice ID) */}
          <button
            type="button"
            onClick={() => setIsVoiceSettingsOpen(true)}
            className="min-h-[44px] px-3 sm:px-3.5 rounded-full bg-white/5 hover:bg-white/15 border border-white/10 backdrop-blur-md flex items-center gap-2 text-xs font-medium text-slate-200 transition-colors cursor-pointer active:scale-95"
            aria-label="Pilih ID suara"
            title="Pilih ID suara"
          >
            <SlidersHorizontal size={15} className="text-sky-300 shrink-0" />
            <span className="truncate max-w-[96px] sm:max-w-[140px]">
              Voice: {activeVoiceLabel}
            </span>
          </button>

          <button
            type="button"
            onClick={handleEndCall}
            className="min-h-[44px] min-w-[44px] rounded-full bg-white/5 hover:bg-white/15 border border-white/10 backdrop-blur-md flex items-center justify-center text-slate-200 transition-colors cursor-pointer active:scale-95"
            aria-label="Tutup Bluefox Live"
            title="Tutup Bluefox Live"
          >
            <X size={20} />
          </button>
        </div>
      </header>

      {/* Banner Error Inspector Terstruktur (Stage, HTTP Status, & Detail Respons - Tanpa Emoji) */}
      {(errorMessage || errorDetail) && (
        <div className="relative z-20 mx-4 sm:mx-auto sm:max-w-xl w-[calc(100%-2rem)] mt-1 px-4 py-3.5 rounded-2xl bg-rose-950/85 border border-rose-500/45 backdrop-blur-xl shadow-xl">
          <div className="flex items-start justify-between gap-3">
            <div className="flex-1 min-w-0 space-y-1.5">
              <div className="flex flex-wrap items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wide">
                <span className="inline-flex items-center gap-1 rounded-md bg-rose-500/30 border border-rose-400/30 px-2 py-0.5 text-rose-100">
                  <AlertTriangle size={12} />
                  <span>HTTP {errorDetail?.status ?? 'ERR'}</span>
                </span>
                <span className="rounded-md bg-white/10 border border-white/10 px-2 py-0.5 text-rose-100 font-mono">
                  {errorDetail?.stage || 'ERROR'}
                </span>
                {errorDetail?.saved_to_db && (
                  <span className="rounded-md bg-emerald-500/20 border border-emerald-400/30 px-2 py-0.5 text-emerald-200">
                    Teks Tersimpan di DB
                  </span>
                )}
              </div>

              <p className="text-xs sm:text-sm font-medium text-white leading-relaxed">
                {errorMessage}
              </p>

              {(errorDetail?.parsed !== undefined || errorDetail?.raw) && (
                <pre className="mt-2 max-h-32 overflow-auto rounded-xl bg-black/50 border border-white/10 p-2.5 font-mono text-[11px] text-rose-200 whitespace-pre-wrap break-all">
                  {errorDetail?.parsed !== undefined
                    ? JSON.stringify(errorDetail.parsed, null, 2)
                    : errorDetail?.raw}
                </pre>
              )}

              {liveState === 'IDLE' && (
                <button
                  type="button"
                  onClick={handleStartLiveSession}
                  className="mt-1.5 inline-flex items-center gap-1.5 text-xs font-medium text-sky-300 hover:text-sky-200 cursor-pointer"
                >
                  <RotateCcw size={13} />
                  <span>Coba Hubungkan Lagi</span>
                </button>
              )}
            </div>

            <button
              type="button"
              onClick={clearError}
              className="text-rose-200/80 hover:text-white p-1 rounded-lg hover:bg-white/10 cursor-pointer shrink-0"
              aria-label="Tutup pesan error"
            >
              <X size={16} />
            </button>
          </div>
        </div>
      )}

      {/* Bagian Tengah Utama: Voice Visualizer Orb + Status + Riwayat Pesan (message_bluefox) */}
      <main className="relative z-10 flex-1 flex flex-col items-center justify-center px-5 py-3 overflow-hidden">
        {/* Voice Visualizer Orb */}
        <div className="relative flex items-center justify-center my-2 sm:my-3">
          {((liveState === 'SPEAKING' && !isAiAudioMuted) ||
            (liveState === 'LISTENING' && voiceActive)) && (
            <>
              <span
                className={cn(
                  'absolute w-44 h-44 sm:w-52 sm:h-52 rounded-full border pointer-events-none',
                  liveState === 'SPEAKING' ? 'border-cyan-300/40' : 'border-sky-400/35'
                )}
                style={{ animation: 'bluefoxWaveRipple 1.8s cubic-bezier(0.16,1,0.3,1) infinite' }}
              />
              <span
                className={cn(
                  'absolute w-44 h-44 sm:w-52 sm:h-52 rounded-full border pointer-events-none',
                  liveState === 'SPEAKING' ? 'border-indigo-300/35' : 'border-blue-400/30'
                )}
                style={{
                  animation: 'bluefoxWaveRipple 1.8s cubic-bezier(0.16,1,0.3,1) infinite',
                  animationDelay: '0.7s',
                }}
              />
            </>
          )}

          {liveState === 'PROCESSING' && (
            <svg
              viewBox="0 0 220 220"
              className="absolute w-48 h-48 sm:w-60 sm:h-60 pointer-events-none"
              style={{ animation: 'bluefoxOrbSpin 2.4s linear infinite' }}
              aria-hidden="true"
            >
              <defs>
                <linearGradient id="bluefoxProcessingArc" x1="0%" y1="0%" x2="100%" y2="100%">
                  <stop offset="0%" stopColor="#38bdf8" stopOpacity="0.95" />
                  <stop offset="55%" stopColor="#818cf8" stopOpacity="0.4" />
                  <stop offset="100%" stopColor="#38bdf8" stopOpacity="0" />
                </linearGradient>
              </defs>
              <circle
                cx="110"
                cy="110"
                r="102"
                fill="none"
                stroke="url(#bluefoxProcessingArc)"
                strokeWidth="3"
                strokeLinecap="round"
                strokeDasharray="190 420"
              />
            </svg>
          )}

          <button
            type="button"
            onClick={handleOrbClick}
            disabled={isStartingSession || liveState === 'PROCESSING'}
            aria-label={
              liveState === 'IDLE'
                ? 'Mulai panggilan Bluefox Live'
                : liveState === 'SPEAKING'
                ? isAiAudioMuted
                  ? 'Nyalakan suara Bluefox'
                  : 'Matikan suara Bluefox'
                : liveState === 'LISTENING'
                ? 'Kirim suara sekarang'
                : 'Sedang memproses'
            }
            className={cn(
              'relative w-36 h-36 sm:w-44 sm:h-44 rounded-full flex items-center justify-center transition-transform duration-100 focus:outline-none focus-visible:ring-4 focus-visible:ring-sky-400/50',
              liveState === 'PROCESSING' || isStartingSession ? 'cursor-wait' : 'cursor-pointer'
            )}
            style={{
              transform: `scale(${orbScale.toFixed(3)})`,
              animation: liveState === 'IDLE' ? 'bluefoxIdlePulse 3.6s ease-in-out infinite' : 'none',
            }}
          >
            <div
              className={cn(
                'absolute inset-0 rounded-full border backdrop-blur-2xl transition-all duration-500',
                liveState === 'IDLE' &&
                  'bg-gradient-to-br from-blue-600/35 via-indigo-700/35 to-slate-900/60 border-blue-400/35 shadow-[0_0_50px_rgba(37,99,235,0.28)]',
                liveState === 'LISTENING' &&
                  (voiceActive
                    ? 'bg-gradient-to-br from-sky-400/45 via-blue-600/45 to-indigo-800/50 border-sky-300/60 shadow-[0_0_65px_rgba(56,189,248,0.45)]'
                    : 'bg-gradient-to-br from-blue-500/35 via-indigo-600/35 to-slate-900/50 border-blue-300/40 shadow-[0_0_45px_rgba(59,130,246,0.3)]'),
                liveState === 'PROCESSING' &&
                  'bg-gradient-to-br from-indigo-500/40 via-violet-700/35 to-slate-900/65 border-indigo-300/45 shadow-[0_0_55px_rgba(129,140,248,0.38)]',
                liveState === 'SPEAKING' &&
                  (isAiAudioMuted
                    ? 'bg-gradient-to-br from-slate-700/45 via-slate-800/55 to-slate-950/70 border-slate-400/35 shadow-[0_0_30px_rgba(148,163,184,0.2)]'
                    : 'bg-gradient-to-br from-cyan-400/45 via-blue-500/45 to-indigo-700/55 border-cyan-300/65 shadow-[0_0_75px_rgba(34,211,238,0.5)]')
              )}
            />

            <div
              className={cn(
                'relative w-20 h-20 sm:w-24 sm:h-24 rounded-full flex items-center justify-center border border-white/20 transition-all duration-300',
                liveState === 'IDLE' && 'bg-gradient-to-tr from-blue-600/80 to-indigo-500/70',
                liveState === 'LISTENING' &&
                  (isMuted
                    ? 'bg-gradient-to-tr from-slate-700/80 to-slate-600/80'
                    : 'bg-gradient-to-tr from-sky-500/90 to-blue-600/85'),
                liveState === 'PROCESSING' && 'bg-gradient-to-tr from-indigo-600/85 to-purple-600/80',
                liveState === 'SPEAKING' &&
                  (isAiAudioMuted
                    ? 'bg-gradient-to-tr from-slate-700/85 to-slate-600/85'
                    : 'bg-gradient-to-tr from-cyan-400/90 to-blue-500/90')
              )}
            >
              {isStartingSession || liveState === 'PROCESSING' ? (
                <Loader2 className="w-7 h-7 sm:w-8 sm:h-8 text-white animate-spin" />
              ) : liveState === 'SPEAKING' ? (
                isAiAudioMuted ? (
                  <VolumeX className="w-7 h-7 sm:w-8 sm:h-8 text-slate-200" />
                ) : (
                  <Volume2 className="w-7 h-7 sm:w-8 sm:h-8 text-white" />
                )
              ) : isMuted && liveState === 'LISTENING' ? (
                <MicOff className="w-7 h-7 sm:w-8 sm:h-8 text-slate-200" />
              ) : (
                <Mic className="w-7 h-7 sm:w-8 sm:h-8 text-white" />
              )}
            </div>
          </button>
        </div>

        {/* Indikator Status Percakapan */}
        <div className="mt-4 sm:mt-5 text-center max-w-md px-2">
          <p className="text-base sm:text-lg font-medium text-white tracking-tight">
            {isStartingSession ? 'Menghubungkan sesi...' : stateTitle}
          </p>
          <p className="mt-1 text-xs sm:text-sm text-slate-300/75 leading-relaxed">
            {stateHint}
          </p>

          {liveState === 'SPEAKING' && (
            <button
              type="button"
              onClick={handleInterruptSpeaking}
              className="mt-3 inline-flex items-center gap-1.5 px-4 py-2 rounded-full bg-white/10 hover:bg-white/15 border border-white/15 text-xs font-medium text-slate-100 transition-all cursor-pointer active:scale-95"
            >
              <Mic size={14} className="text-sky-300" />
              <span>Sela & Bicara</span>
            </button>
          )}

          {liveState === 'LISTENING' && silenceProgress > 0.05 && !isMuted && (
            <div className="mt-3 mx-auto w-32 h-1 rounded-full bg-white/10 overflow-hidden">
              <div
                className="h-full bg-sky-400 transition-all duration-75"
                style={{ width: `${Math.round(silenceProgress * 100)}%` }}
              />
            </div>
          )}

          {liveState === 'IDLE' && (
            <button
              type="button"
              onClick={handleStartLiveSession}
              disabled={isStartingSession}
              className="mt-3.5 inline-flex items-center gap-2 px-5 py-2.5 rounded-full bg-gradient-to-r from-blue-500 to-indigo-500 hover:from-blue-400 hover:to-indigo-400 text-white text-sm font-medium shadow-lg shadow-blue-600/30 transition-all cursor-pointer active:scale-95 disabled:opacity-60"
            >
              {isStartingSession ? (
                <Loader2 size={16} className="animate-spin" />
              ) : (
                <Mic size={16} />
              )}
              <span>{isStartingSession ? 'Menghubungkan...' : 'Mulai Percakapan'}</span>
            </button>
          )}
        </div>

        {/* Panel Riwayat Pesan dari public.message_bluefox (Sinkron dengan Chat Biasa) */}
        {showTranscript ? (
          <div className="mt-4 w-full max-w-xl flex-1 min-h-0 max-h-52 sm:max-h-60 rounded-2xl bg-white/[0.06] border border-white/10 backdrop-blur-xl p-3.5 sm:p-4 overflow-y-auto shadow-2xl">
            {dbMessages.length === 0 && !liveTranscriptPreview && !liveResponsePreview ? (
              <div className="h-full min-h-[88px] flex items-center justify-center text-xs sm:text-sm text-slate-400 text-center">
                Pesan sesi dari Chat Biasa & Mode Live akan tampil bersama di sini.
              </div>
            ) : (
              <div className="space-y-3">
                {dbMessages.map((row) => (
                  <div key={row.id} className="space-y-2">
                    {row.user_message && (
                      <div className="flex flex-col gap-1 items-end">
                        <span className="text-[11px] font-medium text-slate-400 px-1">Anda</span>
                        <div className="max-w-[85%] rounded-2xl px-3.5 py-2 text-xs sm:text-sm leading-relaxed bg-blue-600/40 border border-blue-400/30 text-white">
                          {row.user_message}
                        </div>
                      </div>
                    )}
                    {row.ai_response && (
                      <div className="flex flex-col gap-1 items-start">
                        <span className="text-[11px] font-medium text-slate-400 px-1">
                          Bluefox
                        </span>
                        <div className="max-w-[85%] rounded-2xl px-3.5 py-2 text-xs sm:text-sm leading-relaxed bg-white/10 border border-white/10 text-slate-100">
                          {row.ai_response}
                        </div>
                      </div>
                    )}
                  </div>
                ))}
                <div ref={transcriptEndRef} />
              </div>
            )}
          </div>
        ) : (
          (liveTranscriptPreview || liveResponsePreview) && (
            <div className="mt-4 max-w-lg px-4 py-2.5 rounded-2xl bg-white/[0.05] border border-white/10 backdrop-blur-md text-center">
              <p className="text-xs sm:text-sm text-slate-200/90 line-clamp-2 leading-relaxed">
                <span className="font-semibold text-sky-300 mr-1.5">
                  {liveResponsePreview ? 'Bluefox:' : 'Anda:'}
                </span>
                {liveResponsePreview || liveTranscriptPreview}
              </p>
            </div>
          )
        )}
      </main>

      {/* Bar Kontrol Bagian Bawah (Thumb Zone Friendly) */}
      <footer className="relative z-10 pb-6 sm:pb-8 pt-2 px-4 flex flex-col items-center">
        <div className="inline-flex items-center gap-4 sm:gap-5 px-5 py-3 rounded-full bg-white/[0.07] border border-white/15 backdrop-blur-2xl shadow-[0_12px_40px_rgba(0,0,0,0.45)]">
          <button
            type="button"
            onClick={() => setIsMuted((prev) => !prev)}
            disabled={liveState === 'IDLE' && !isStartingSession}
            className={cn(
              'w-12 h-12 sm:w-14 sm:h-14 rounded-full flex items-center justify-center border transition-all cursor-pointer active:scale-95',
              liveState === 'IDLE'
                ? 'bg-white/5 border-white/10 text-slate-500 cursor-not-allowed'
                : isMuted
                ? 'bg-amber-500/25 border-amber-400/50 text-amber-200 hover:bg-amber-500/35'
                : 'bg-white/10 border-white/15 text-white hover:bg-white/20'
            )}
            aria-label={isMuted ? 'Aktifkan mikrofon' : 'Bisukan mikrofon'}
            title={isMuted ? 'Aktifkan mikrofon' : 'Bisukan mikrofon'}
          >
            {isMuted ? <MicOff size={21} /> : <Mic size={21} />}
          </button>

          <button
            type="button"
            onClick={() => setShowTranscript((prev) => !prev)}
            className={cn(
              'w-12 h-12 sm:w-14 sm:h-14 rounded-full flex items-center justify-center border transition-all cursor-pointer active:scale-95',
              showTranscript
                ? 'bg-sky-500/30 border-sky-400/60 text-sky-100'
                : 'bg-white/10 border-white/15 text-white hover:bg-white/20'
            )}
            aria-label={showTranscript ? 'Sembunyikan transkrip' : 'Tampilkan transkrip pesan'}
            title={showTranscript ? 'Sembunyikan transkrip' : 'Tampilkan transkrip pesan'}
          >
            <MessageSquare size={21} />
          </button>

          <button
            type="button"
            onClick={handleEndCall}
            className="w-12 h-12 sm:w-14 sm:h-14 rounded-full bg-rose-600 hover:bg-rose-500 border border-rose-400/50 text-white flex items-center justify-center shadow-lg shadow-rose-600/35 transition-all cursor-pointer active:scale-95"
            aria-label="Akhiri panggilan Bluefox Live"
            title="Akhiri panggilan"
          >
            <PhoneOff size={21} />
          </button>
        </div>
      </footer>

      {/* Modal Pemilihan ID Voice (Tanpa Pemilihan Model AI) */}
      {isVoiceSettingsOpen && (
        <div
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-950/75 backdrop-blur-md p-0 sm:p-4"
          onClick={() => setIsVoiceSettingsOpen(false)}
        >
          <div
            className="w-full sm:max-w-lg max-h-[85dvh] flex flex-col rounded-t-3xl sm:rounded-3xl bg-slate-900/95 border border-white/15 text-slate-100 shadow-2xl overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between px-5 py-4 border-b border-white/10">
              <div className="min-w-0">
                <h3 className="text-base font-semibold text-white">Pilih ID Voice</h3>
                <p className="text-xs text-slate-400 mt-0.5 truncate">
                  Voice aktif: {selectedVoiceId}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setIsVoiceSettingsOpen(false)}
                className="min-h-[40px] min-w-[40px] rounded-full bg-white/5 hover:bg-white/15 flex items-center justify-center text-slate-300 cursor-pointer"
                aria-label="Tutup pengaturan voice"
              >
                <X size={18} />
              </button>
            </div>

            <div className="p-5 space-y-4 overflow-y-auto">
              <div>
                <p className="text-xs font-medium text-slate-300 mb-2.5">
                  Daftar Voice ({VOICE_OPTIONS.length})
                </p>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  {VOICE_OPTIONS.map((voice) => {
                    const isSelected = selectedVoiceId === voice.id;
                    return (
                      <button
                        key={voice.id}
                        type="button"
                        onClick={() => {
                          setSelectedVoiceId(voice.id);
                          setCustomVoiceInput('');
                        }}
                        className={cn(
                          'p-3 rounded-xl border text-left flex items-center justify-between gap-2 transition-all cursor-pointer',
                          isSelected
                            ? 'bg-blue-600/35 border-sky-400/60 text-white'
                            : 'bg-white/[0.04] border-white/10 text-slate-200 hover:bg-white/10'
                        )}
                      >
                        <div className="min-w-0">
                          <div className="flex items-center gap-2">
                            <span className="text-sm font-semibold">{voice.label}</span>
                            <span className="text-[11px] font-mono text-slate-400">{voice.id}</span>
                          </div>
                          <p className="text-xs text-slate-400 truncate mt-0.5">{voice.character}</p>
                        </div>
                        {isSelected && <Check size={16} className="text-sky-300 shrink-0" />}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Input ID Voice Kustom */}
              <div className="pt-2 border-t border-white/10">
                <label className="block text-xs font-medium text-slate-300 mb-1.5">
                  Atau masukkan ID Voice kustom
                </label>
                <div className="flex gap-2">
                  <input
                    type="text"
                    value={customVoiceInput}
                    onChange={(e) => setCustomVoiceInput(e.target.value)}
                    placeholder="Contoh: nadine"
                    className="flex-1 rounded-xl bg-white/[0.05] border border-white/15 px-3 py-2 text-xs text-white placeholder:text-slate-500 focus:outline-none focus:border-sky-400"
                  />
                  <button
                    type="button"
                    onClick={() => {
                      const trimmed = customVoiceInput.trim();
                      if (trimmed) {
                        setSelectedVoiceId(trimmed);
                      }
                    }}
                    disabled={!customVoiceInput.trim()}
                    className="px-4 py-2 rounded-xl bg-white/10 hover:bg-white/20 disabled:opacity-40 text-xs font-medium text-white cursor-pointer"
                  >
                    Pakai
                  </button>
                </div>
              </div>
            </div>

            <div className="p-4 border-t border-white/10 flex justify-end">
              <button
                type="button"
                onClick={() => setIsVoiceSettingsOpen(false)}
                className="w-full sm:w-auto px-6 py-2.5 rounded-full bg-gradient-to-r from-blue-500 to-indigo-500 hover:from-blue-400 hover:to-indigo-400 text-white text-sm font-medium cursor-pointer"
              >
                Simpan Pilihan
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default BluefoxLiveModal;
