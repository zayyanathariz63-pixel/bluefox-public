import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  Loader2,
  MessageSquare,
  Mic,
  MicOff,
  PhoneOff,
  RotateCcw,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import {
  BLUEFOX_LIVE_CONFIG_EVENT,
  getSavedBluefoxLiveTtsModel,
  getSavedBluefoxLiveVoiceId,
} from '../lib/bluefoxLiveConfig';
import { supabase, supabaseKey } from '../lib/supabase';
import { cn } from '../lib/utils';

export type BluefoxLiveState = 'IDLE' | 'LISTENING' | 'PROCESSING' | 'SPEAKING';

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

interface BluefoxLiveModalProps {
  isOpen: boolean;
  onClose: () => void;
  userId?: string | null;
  userName?: string | null;
  activeSessionId?: string | null;
  onSessionChange?: (sessionId: string) => void;
  onSyncMessages?: (sessionId: string) => Promise<void> | void;
}

const BLUEFOX_LIVE_EDGE_URL = 'https://jjlanjshpyklqayjzxyy.supabase.co/functions/v1/bluefox-tts';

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
  const [processingSubStatus, setProcessingSubStatus] = useState<string>('Memproses...');
  const [sessionId, setSessionId] = useState<string | null>(activeSessionId || null);
  const [dbMessages, setDbMessages] = useState<MessageBluefox[]>([]);
  const [liveTranscriptPreview, setLiveTranscriptPreview] = useState<string>('');
  const [liveResponsePreview, setLiveResponsePreview] = useState<string>('');
  const [isMuted, setIsMuted] = useState<boolean>(false);
  const [isAiAudioMuted, setIsAiAudioMuted] = useState<boolean>(false);
  const [showTranscript, setShowTranscript] = useState<boolean>(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [errorDetail, setErrorDetail] = useState<ErrorDetailPayload | null>(null);
  const [audioLevel, setAudioLevel] = useState<number>(0);
  const [voiceActive, setVoiceActive] = useState<boolean>(false);
  const [silenceProgress, setSilenceProgress] = useState<number>(0);
  const [callSeconds, setCallSeconds] = useState<number>(0);
  const [isStartingSession, setIsStartingSession] = useState<boolean>(false);

  // State pilihan TTS model & Voice ID yang diatur melalui Settings
  const [ttsModel, setTtsModel] = useState<string>(() => getSavedBluefoxLiveTtsModel());
  const [voiceId, setVoiceId] = useState<string>(() => getSavedBluefoxLiveVoiceId());

  // Refs untuk mencegah stale closure di callback Web Audio / MediaRecorder / Audio
  const liveStateRef = useRef<BluefoxLiveState>('IDLE');
  const sessionIdRef = useRef<string | null>(activeSessionId || null);
  const isSessionActiveRef = useRef<boolean>(false);
  const isMutedRef = useRef<boolean>(false);
  const isAiAudioMutedRef = useRef<boolean>(false);
  const ttsModelRef = useRef<string>(ttsModel);
  const voiceIdRef = useRef<string>(voiceId);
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

  // Sinkronkan TTS model & Voice ID saat diubah di Settings
  useEffect(() => {
    const syncConfig = () => {
      const nextTts = getSavedBluefoxLiveTtsModel();
      const nextVoice = getSavedBluefoxLiveVoiceId();
      setTtsModel(nextTts);
      setVoiceId(nextVoice);
      ttsModelRef.current = nextTts;
      voiceIdRef.current = nextVoice;
    };
    syncConfig();
    window.addEventListener(BLUEFOX_LIVE_CONFIG_EVENT, syncConfig);
    window.addEventListener('storage', syncConfig);
    return () => {
      window.removeEventListener(BLUEFOX_LIVE_CONFIG_EVENT, syncConfig);
      window.removeEventListener('storage', syncConfig);
    };
  }, [isOpen]);

  useEffect(() => {
    ttsModelRef.current = ttsModel;
  }, [ttsModel]);

  useEffect(() => {
    voiceIdRef.current = voiceId;
  }, [voiceId]);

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
      const preferred = activeSessionId || sessionIdRef.current;
      if (preferred) {
        sessionIdRef.current = preferred;
        setSessionId(preferred);
        await loadMessagesFromDb(preferred);
      } else {
        let query = supabase
          .from('session_bluefox')
          .select('id')
          .order('updated_at', { ascending: false })
          .limit(1);

        if (userId) {
          query = query.eq('user_id', userId);
        }

        const { data } = await query;
        if (cancelled) return;
        const latestId = data?.[0]?.id || null;
        if (latestId) {
          sessionIdRef.current = latestId;
          setSessionId(latestId);
          await loadMessagesFromDb(latestId);
        } else {
          setDbMessages([]);
        }
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [activeSessionId, isOpen, loadMessagesFromDb, userId]);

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

  // Rotasi teks status ringkas saat PROCESSING
  useEffect(() => {
    if (processingStageTimerRef.current) {
      window.clearInterval(processingStageTimerRef.current);
      processingStageTimerRef.current = null;
    }
    if (liveState === 'PROCESSING') {
      const stages = ['Memproses...', 'Menyiapkan suara...'];
      let idx = 0;
      setProcessingSubStatus(stages[0]);
      processingStageTimerRef.current = window.setInterval(() => {
        idx = Math.min(stages.length - 1, idx + 1);
        setProcessingSubStatus(stages[idx]);
      }, 1600);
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
        // Abaikan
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
        // Abaikan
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
        // Abaikan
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

  // Panggil Edge Function bluefox-tts dengan JSON atau FormData + parsing error detail terstruktur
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
            error: `Edge Function bluefox-tts mengembalikan status HTTP ${res.status}.`,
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
              `Edge Function bluefox-tts gagal dengan status HTTP ${res.status}.`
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
        // Penutupan sesi bersifat best-effort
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
              'Gagal memutar audio balasan dari Bluefox Live.',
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
        const activeTtsModel = ttsModelRef.current || getSavedBluefoxLiveTtsModel();
        const activeVoice = voiceIdRef.current || getSavedBluefoxLiveVoiceId();

        const formData = new FormData();
        formData.append('action', 'turn');
        formData.append('session_id', activeSid);
        if (userId) {
          formData.append('user_id', userId);
        }
        formData.append('tts_model', activeTtsModel);
        formData.append('voice', activeVoice);
        formData.append('audio', audioBlob, `turn-audio.${ext}`);

        const res = await callBluefoxLiveEdge(formData, {
          signal: controller.signal,
          stageLabel: 'EDGE_TURN',
        });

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
            setStructuredError('Suara tidak terdengar jelas.', {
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
          ? 'Permintaan ke Supabase Edge Function bluefox-tts melebihi batas waktu (150 detik).'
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
                // Abaikan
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
      const activeTtsModel = ttsModelRef.current || getSavedBluefoxLiveTtsModel();
      const activeVoice = voiceIdRef.current || getSavedBluefoxLiveVoiceId();

      const res = await callBluefoxLiveEdge(
        {
          action: 'start_session',
          user_id: userId || null,
          user_name: userName || null,
          title: 'Live Voice',
          tts_model: activeTtsModel,
          voice: activeVoice,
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
    onSessionChange,
    onSyncMessages,
    setStructuredError,
    userId,
    userName,
  ]);

  const handleStartLiveSession = async () => {
    if (isStartingSession || liveStateRef.current !== 'IDLE') return;

    clearError();
    setIsStartingSession(true);

    try {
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
        // Abaikan
      }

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

  const handleInterruptSpeaking = () => {
    if (liveState !== 'SPEAKING') return;
    stopAudioPlayback();
    startListeningTurn();
  };

  const handleEndCall = async () => {
    const activeSid = sessionIdRef.current;
    isSessionActiveRef.current = false;
    releaseMediaResources();
    setIsAiAudioMuted(false);
    setLiveStateSync('IDLE');

    if (activeSid) {
      await endSessionRemote(activeSid);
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
      ? 'Siap'
      : liveState === 'LISTENING'
      ? isMuted
        ? 'Mikrofon Dibisukan'
        : voiceActive
        ? 'Mendengarkan...'
        : 'Mendengarkan'
      : liveState === 'PROCESSING'
      ? processingSubStatus
      : isAiAudioMuted
      ? 'Suara Dimatikan'
      : 'Berbicara';

  return (
    <div
      className="fixed inset-0 z-50 flex flex-col justify-between bg-gradient-to-br from-slate-950 via-[#0a132c] to-indigo-950 text-white select-none overflow-hidden"
      style={{
        height: '100dvh',
        paddingTop: 'env(safe-area-inset-top)',
        paddingBottom: 'env(safe-area-inset-bottom)',
      }}
      role="dialog"
      aria-modal="true"
      aria-label="Bluefox Live"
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

      {/* Header Atas Bersih: Hanya Judul (+ Timer saat aktif) & Tombol Tutup */}
      <header className="relative z-20 flex items-center justify-between px-5 sm:px-6 py-4">
        <div className="flex items-center gap-2.5 min-w-0">
          {liveState !== 'IDLE' && (
            <span className="h-2 w-2 rounded-full bg-emerald-400 animate-pulse shrink-0" />
          )}
          <h2 className="text-base font-semibold tracking-tight text-white truncate">
            Bluefox Live
          </h2>
          {liveState !== 'IDLE' && (
            <span className="font-mono text-xs tabular-nums text-white/75">
              {formatCallDuration(callSeconds)}
            </span>
          )}
        </div>

        <button
          type="button"
          onClick={handleEndCall}
          className="min-h-[44px] min-w-[44px] rounded-full bg-white/10 hover:bg-white/20 border border-white/15 backdrop-blur-md flex items-center justify-center text-white transition-colors cursor-pointer active:scale-95"
          aria-label="Tutup Bluefox Live"
        >
          <X size={20} className="text-white" />
        </button>
      </header>

      {/* Banner Error Inspector Terstruktur (Stage, HTTP Status, & Detail Respons - Tanpa Emoji) */}
      {(errorMessage || errorDetail) && (
        <div className="relative z-20 mx-4 sm:mx-auto sm:max-w-xl w-[calc(100%-2rem)] mt-1 px-4 py-3.5 rounded-2xl bg-rose-950/85 border border-rose-500/45 backdrop-blur-xl shadow-xl">
          <div className="flex items-start justify-between gap-3">
            <div className="flex-1 min-w-0 space-y-1.5">
              <div className="flex flex-wrap items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wide">
                <span className="inline-flex items-center gap-1 rounded-md bg-rose-500/30 border border-rose-400/30 px-2 py-0.5 text-white">
                  <AlertTriangle size={12} className="text-white" />
                  <span>HTTP {errorDetail?.status ?? 'ERR'}</span>
                </span>
                <span className="rounded-md bg-white/10 border border-white/10 px-2 py-0.5 text-white font-mono">
                  {errorDetail?.stage || 'ERROR'}
                </span>
                {errorDetail?.saved_to_db && (
                  <span className="rounded-md bg-emerald-500/20 border border-emerald-400/30 px-2 py-0.5 text-white">
                    Tersimpan di DB
                  </span>
                )}
              </div>

              <p className="text-xs sm:text-sm font-medium text-white leading-relaxed">
                {errorMessage}
              </p>

              {(errorDetail?.parsed !== undefined || errorDetail?.raw) && (
                <pre className="mt-2 max-h-32 overflow-auto rounded-xl bg-black/50 border border-white/10 p-2.5 font-mono text-[11px] text-rose-100 whitespace-pre-wrap break-all">
                  {errorDetail?.parsed !== undefined
                    ? JSON.stringify(errorDetail.parsed, null, 2)
                    : errorDetail?.raw}
                </pre>
              )}

              {liveState === 'IDLE' && (
                <button
                  type="button"
                  onClick={handleStartLiveSession}
                  className="mt-1.5 inline-flex items-center gap-1.5 text-xs font-medium text-white hover:underline cursor-pointer"
                >
                  <RotateCcw size={13} className="text-white" />
                  <span>Coba Lagi</span>
                </button>
              )}
            </div>

            <button
              type="button"
              onClick={clearError}
              className="text-white hover:bg-white/10 p-1 rounded-lg cursor-pointer shrink-0"
              aria-label="Tutup pesan error"
            >
              <X size={16} className="text-white" />
            </button>
          </div>
        </div>
      )}

      {/* Bagian Tengah Utama: Voice Visualizer Orb + Status Ringkas + Transkrip */}
      <main className="relative z-10 flex-1 flex flex-col items-center justify-center px-5 py-3 overflow-hidden">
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
                ? 'Mulai Bluefox Live'
                : liveState === 'SPEAKING'
                ? isAiAudioMuted
                  ? 'Nyalakan suara'
                  : 'Matikan suara'
                : liveState === 'LISTENING'
                ? 'Kirim suara sekarang'
                : 'Memproses'
            }
            className={cn(
              'relative w-36 h-36 sm:w-44 sm:h-44 rounded-full flex items-center justify-center transition-transform duration-100 focus:outline-none focus-visible:ring-4 focus-visible:ring-white/40',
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
                'relative w-20 h-20 sm:w-24 sm:h-24 rounded-full flex items-center justify-center border border-white/25 transition-all duration-300',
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
                  <VolumeX className="w-7 h-7 sm:w-8 sm:h-8 text-white" />
                ) : (
                  <Volume2 className="w-7 h-7 sm:w-8 sm:h-8 text-white" />
                )
              ) : isMuted && liveState === 'LISTENING' ? (
                <MicOff className="w-7 h-7 sm:w-8 sm:h-8 text-white" />
              ) : (
                <Mic className="w-7 h-7 sm:w-8 sm:h-8 text-white" />
              )}
            </div>
          </button>
        </div>

        {/* Status Ringkas */}
        <div className="mt-4 text-center max-w-md px-2">
          <p className="text-base sm:text-lg font-medium text-white tracking-tight">
            {isStartingSession ? 'Menghubungkan...' : stateTitle}
          </p>

          {liveState === 'SPEAKING' && (
            <button
              type="button"
              onClick={handleInterruptSpeaking}
              className="mt-3 inline-flex items-center gap-1.5 px-4 py-2 rounded-full bg-white/10 hover:bg-white/20 border border-white/15 text-xs font-medium text-white transition-all cursor-pointer active:scale-95"
            >
              <Mic size={14} className="text-white" />
              <span>Sela & Bicara</span>
            </button>
          )}

          {liveState === 'LISTENING' && silenceProgress > 0.05 && !isMuted && (
            <div className="mt-3 mx-auto w-32 h-1 rounded-full bg-white/10 overflow-hidden">
              <div
                className="h-full bg-white transition-all duration-75"
                style={{ width: `${Math.round(silenceProgress * 100)}%` }}
              />
            </div>
          )}
        </div>

        {/* Panel Riwayat Pesan (message_bluefox) saat dibuka */}
        {showTranscript && (
          <div className="mt-5 w-full max-w-xl flex-1 min-h-0 max-h-52 sm:max-h-60 rounded-2xl bg-white/[0.06] border border-white/10 backdrop-blur-xl p-3.5 sm:p-4 overflow-y-auto shadow-2xl">
            {dbMessages.length === 0 && !liveTranscriptPreview && !liveResponsePreview ? (
              <div className="h-full min-h-[80px] flex items-center justify-center text-xs text-white/60 text-center">
                Belum ada pesan.
              </div>
            ) : (
              <div className="space-y-3">
                {dbMessages.map((row) => (
                  <div key={row.id} className="space-y-2">
                    {row.user_message && (
                      <div className="flex flex-col gap-1 items-end">
                        <span className="text-[11px] font-medium text-white/60 px-1">Anda</span>
                        <div className="max-w-[85%] rounded-2xl px-3.5 py-2 text-xs sm:text-sm leading-relaxed bg-blue-600/40 border border-blue-400/30 text-white">
                          {row.user_message}
                        </div>
                      </div>
                    )}
                    {row.ai_response && (
                      <div className="flex flex-col gap-1 items-start">
                        <span className="text-[11px] font-medium text-white/60 px-1">
                          Bluefox
                        </span>
                        <div className="max-w-[85%] rounded-2xl px-3.5 py-2 text-xs sm:text-sm leading-relaxed bg-white/10 border border-white/10 text-white">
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
        )}
      </main>

      {/* Bar Kontrol Bagian Bawah (Semua Icon Putih) */}
      <footer className="relative z-10 pb-6 sm:pb-8 pt-2 px-4 flex flex-col items-center">
        <div className="inline-flex items-center gap-4 sm:gap-5 px-5 py-3 rounded-full bg-white/[0.08] border border-white/15 backdrop-blur-2xl shadow-[0_12px_40px_rgba(0,0,0,0.45)]">
          <button
            type="button"
            onClick={() => setIsMuted((prev) => !prev)}
            disabled={liveState === 'IDLE' && !isStartingSession}
            className={cn(
              'w-12 h-12 sm:w-14 sm:h-14 rounded-full flex items-center justify-center border transition-all cursor-pointer active:scale-95 text-white',
              liveState === 'IDLE'
                ? 'bg-white/5 border-white/10 opacity-45 cursor-not-allowed'
                : isMuted
                ? 'bg-amber-500/30 border-amber-400/50 hover:bg-amber-500/40'
                : 'bg-white/10 border-white/15 hover:bg-white/20'
            )}
            aria-label={isMuted ? 'Aktifkan mikrofon' : 'Bisukan mikrofon'}
          >
            {isMuted ? <MicOff size={21} className="text-white" /> : <Mic size={21} className="text-white" />}
          </button>

          <button
            type="button"
            onClick={() => setShowTranscript((prev) => !prev)}
            className={cn(
              'w-12 h-12 sm:w-14 sm:h-14 rounded-full flex items-center justify-center border transition-all cursor-pointer active:scale-95 text-white',
              showTranscript
                ? 'bg-white/25 border-white/40'
                : 'bg-white/10 border-white/15 hover:bg-white/20'
            )}
            aria-label={showTranscript ? 'Sembunyikan transkrip' : 'Tampilkan transkrip pesan'}
          >
            <MessageSquare size={21} className="text-white" />
          </button>

          <button
            type="button"
            onClick={handleEndCall}
            className="w-12 h-12 sm:w-14 sm:h-14 rounded-full bg-rose-600 hover:bg-rose-500 border border-rose-400/50 text-white flex items-center justify-center shadow-lg shadow-rose-600/35 transition-all cursor-pointer active:scale-95"
            aria-label="Akhiri panggilan Bluefox Live"
          >
            <PhoneOff size={21} className="text-white" />
          </button>
        </div>
      </footer>
    </div>
  );
};

export default BluefoxLiveModal;
