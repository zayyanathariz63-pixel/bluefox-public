import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  ChevronDown,
  ChevronUp,
  Loader2,
  MessageSquare,
  Mic,
  MicOff,
  PhoneOff,
  RotateCcw,
  SlidersHorizontal,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import {
  BLUEFOX_LIVE_CONFIG_EVENT,
  BLUEFOX_LIVE_LLM_OPTIONS,
  DEFAULT_BLUEFOX_LIVE_STT_MODEL,
  DEFAULT_BLUEFOX_LIVE_TTS_MODEL,
  getBluefoxLiveModelOption,
  getSavedBluefoxLiveLlmModel,
  saveBluefoxLiveConfig,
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
  isAdminBadge?: boolean;
  activeSessionId?: string | null;
  edgeFunctionUrl?: string;
  onConsumeTurnLimit?: (modelId: string) => Promise<{ allowed: boolean; message?: string }>;
  onSessionChange?: (sessionId: string) => void;
  onSyncMessages?: (sessionId: string) => Promise<void> | void;
}

const DEFAULT_BLUEFOX_LIVE_EDGE_URL =
  'https://jjlanjshpyklqayjzxyy.supabase.co/functions/v1/bluefox-tts';

// Timeout disesuaikan dengan batas wall-clock Supabase Edge Function (150 detik)
const SUPABASE_EDGE_TIMEOUT_MS = 150_000;
const SILENCE_DURATION_MS = 1500;
const SPEECH_RMS_THRESHOLD = 0.026;
const SILENCE_RMS_THRESHOLD = 0.02;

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

function cleanEmotionTagsForSpeech(text: string): string {
  return (text || '')
    .replace(/\[[^\]]*\]/g, ' ')
    .replace(/[*#_`~>-]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function pickIndonesianSpeechVoice(): SpeechSynthesisVoice | null {
  if (typeof window === 'undefined' || !('speechSynthesis' in window)) {
    return null;
  }
  const voices = window.speechSynthesis.getVoices();
  if (!voices || voices.length === 0) return null;
  const preferred = ['Gadis', 'Ardi', 'Indonesian'];
  for (const key of preferred) {
    const match = voices.find(
      (v) =>
        v.lang.toLowerCase().startsWith('id') &&
        v.name.toLowerCase().includes(key.toLowerCase())
    );
    if (match) return match;
  }
  return voices.find((v) => v.lang.toLowerCase().startsWith('id')) || voices[0] || null;
}

function speakFallbackWithBrowserTTS(
  rawText: string,
  options: {
    isActive: () => boolean;
    onSpeakingStart: () => void;
    onDone: () => void;
  }
): boolean {
  if (typeof window === 'undefined' || !('speechSynthesis' in window)) {
    return false;
  }
  const textToRead = cleanEmotionTagsForSpeech(rawText);
  if (!textToRead || !options.isActive()) {
    return false;
  }
  window.speechSynthesis.cancel();
  const utterance = new SpeechSynthesisUtterance(textToRead);
  utterance.lang = 'id-ID';
  utterance.rate = 1;
  utterance.pitch = 1;
  const voice = pickIndonesianSpeechVoice();
  if (voice) {
    utterance.voice = voice;
    utterance.lang = voice.lang || 'id-ID';
  }
  let finished = false;
  const safeDone = () => {
    if (finished) return;
    finished = true;
    options.onDone();
  };
  utterance.onstart = () => {
    if (options.isActive()) {
      options.onSpeakingStart();
    }
  };
  utterance.onend = () => {
    safeDone();
  };
  utterance.onerror = () => {
    safeDone();
  };
  window.speechSynthesis.speak(utterance);
  return true;
}

export const BluefoxLiveModal: React.FC<BluefoxLiveModalProps> = ({
  isOpen,
  onClose,
  userId,
  userName,
  isAdminBadge = false,
  activeSessionId,
  edgeFunctionUrl = DEFAULT_BLUEFOX_LIVE_EDGE_URL,
  onConsumeTurnLimit,
  onSessionChange,
  onSyncMessages,
}) => {
  const [liveState, setLiveState] = useState<BluefoxLiveState>('IDLE');
  const [processingSubStatus, setProcessingSubStatus] = useState<string>('Memproses...');
  const [speakingStatusLabel, setSpeakingStatusLabel] = useState<string | null>(null);
  const [sessionId, setSessionId] = useState<string | null>(activeSessionId || null);
  const [dbMessages, setDbMessages] = useState<MessageBluefox[]>([]);
  const [liveTranscriptPreview, setLiveTranscriptPreview] = useState<string>('');
  const [liveResponsePreview, setLiveResponsePreview] = useState<string>('');
  const [isMuted, setIsMuted] = useState<boolean>(false);
  const [isAiAudioMuted, setIsAiAudioMuted] = useState<boolean>(false);
  const [showTranscript, setShowTranscript] = useState<boolean>(true);
  const [showModelPanel, setShowModelPanel] = useState<boolean>(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [errorDetail, setErrorDetail] = useState<ErrorDetailPayload | null>(null);
  const [isErrorFullscreen, setIsErrorFullscreen] = useState<boolean>(false);
  const [audioLevel, setAudioLevel] = useState<number>(0);
  const [voiceActive, setVoiceActive] = useState<boolean>(false);
  const [silenceProgress, setSilenceProgress] = useState<number>(0);
  const [callSeconds, setCallSeconds] = useState<number>(0);
  const [isStartingSession, setIsStartingSession] = useState<boolean>(false);

  // Pilihan Model Bluefox (tanpa pilihan model transcript/STT maupun model suara/TTS)
  const [llmModel, setLlmModel] = useState<string>(() => getSavedBluefoxLiveLlmModel());

  // Refs untuk mencegah stale closure di callback Web Audio / MediaRecorder / Audio Playback
  const liveStateRef = useRef<BluefoxLiveState>('IDLE');
  const sessionIdRef = useRef<string | null>(activeSessionId || null);
  const isSessionActiveRef = useRef<boolean>(false);
  const isMutedRef = useRef<boolean>(false);
  const isAiAudioMutedRef = useRef<boolean>(false);
  const llmModelRef = useRef<string>(llmModel);
  const mediaStreamRef = useRef<MediaStream | null>(null);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const recordedChunksRef = useRef<Blob[]>([]);
  const audioContextRef = useRef<AudioContext | null>(null);
  const analyserRef = useRef<AnalyserNode | null>(null);
  const sourceNodeRef = useRef<MediaStreamAudioSourceNode | null>(null);
  const rafIdRef = useRef<number | null>(null);
  const activeFetchAbortRef = useRef<AbortController | null>(null);
  const currentAudioRef = useRef<HTMLAudioElement | null>(null);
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

  // Muat daftar voice browser agar siap jika fallback TTS 503 dibutuhkan
  useEffect(() => {
    if (typeof window === 'undefined' || !('speechSynthesis' in window)) return;
    const handleVoicesChanged = () => {
      window.speechSynthesis.getVoices();
    };
    window.speechSynthesis.getVoices();
    window.speechSynthesis.addEventListener('voiceschanged', handleVoicesChanged);
    return () => {
      window.speechSynthesis.removeEventListener('voiceschanged', handleVoicesChanged);
    };
  }, []);

  // Sinkronkan Model Bluefox saat diubah di Settings
  useEffect(() => {
    const syncConfig = () => {
      const nextLlm = getSavedBluefoxLiveLlmModel();
      setLlmModel(nextLlm);
      llmModelRef.current = nextLlm;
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
    llmModelRef.current = llmModel;
  }, [llmModel]);

  const stopAudioPlayback = useCallback(() => {
    setSpeakingStatusLabel(null);
    const audio = currentAudioRef.current;
    if (audio) {
      audio.onended = null;
      audio.onerror = null;
      try {
        audio.pause();
        audio.currentTime = 0;
        audio.src = '';
      } catch {
        // Abaikan jika browser gagal menghentikan audio
      }
      currentAudioRef.current = null;
    }
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      try {
        window.speechSynthesis.cancel();
      } catch {
        // Abaikan
      }
    }
  }, []);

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
    if (currentAudioRef.current) {
      currentAudioRef.current.muted = isAiAudioMuted;
      currentAudioRef.current.volume = isAiAudioMuted ? 0 : 1;
    }
    if (
      isAiAudioMuted &&
      liveStateRef.current === 'SPEAKING' &&
      !currentAudioRef.current &&
      typeof window !== 'undefined' &&
      'speechSynthesis' in window
    ) {
      try {
        window.speechSynthesis.cancel();
      } catch {
        // Abaikan
      }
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

  // Sinkronkan secara ketat dengan activeSessionId dari Chat Biasa:
  // - Jika activeSessionId === null (Chat Baru), kosongkan sesi & riwayat agar benar-benar memulai chat baru.
  // - Jika activeSessionId terisi (Chat Sebelumnya), muat sesi & pesan milik chat tersebut.
  useEffect(() => {
    if (!isOpen) return;

    let cancelled = false;
    (async () => {
      if (activeSessionId && sessionIdRef.current === activeSessionId && isSessionActiveRef.current) {
        return;
      }
      clearError();
      if (activeSessionId) {
        sessionIdRef.current = activeSessionId;
        setSessionId(activeSessionId);
        setDbMessages([]);
        setLiveTranscriptPreview('');
        setLiveResponsePreview('');
        await loadMessagesFromDb(activeSessionId);
        if (cancelled) return;
      } else {
        sessionIdRef.current = null;
        setSessionId(null);
        setDbMessages([]);
        setLiveTranscriptPreview('');
        setLiveResponsePreview('');
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [activeSessionId, clearError, isOpen, loadMessagesFromDb]);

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
      const stages = [
        'Memproses transkrip...',
        'Menyiapkan jawaban AI & suara s3-pro-free...',
      ];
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

  // Panggil Edge Function dengan JSON atau FormData + parsing error detail terstruktur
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
      const res = await fetch(edgeFunctionUrl, {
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
              `Edge Function gagal dengan status HTTP ${res.status}.`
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
        data: parsedJson,
      };
    },
    [edgeFunctionUrl]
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

  // Bersihkan resource media saat modal ditutup (JANGAN hapus sesi DB, namun reset ref lokal agar sesi berikutnya mengikuti chat aktif)
  useEffect(() => {
    if (!isOpen) {
      isSessionActiveRef.current = false;
      releaseMediaResources();
      setLiveStateSync('IDLE');
      sessionIdRef.current = null;
      setSessionId(null);
      setDbMessages([]);
      setLiveTranscriptPreview('');
      setLiveResponsePreview('');
      setIsErrorFullscreen(false);
      setSpeakingStatusLabel(null);
    }
  }, [isOpen, releaseMediaResources, setLiveStateSync]);

  // Pastikan resource dibersihkan saat unmount
  useEffect(() => {
    return () => {
      isSessionActiveRef.current = false;
      releaseMediaResources();
    };
  }, [releaseMediaResources]);

  const startListeningTurnRef = useRef<() => void>(() => {});

  // Putar audio_base64 dari Edge Function (s3-pro-free)
  const playEdgeAudioBase64 = useCallback(
    async (audioBase64: string, audioMime: string, onComplete: () => void) => {
      if (!audioBase64 || !isSessionActiveRef.current || isAiAudioMutedRef.current) {
        onComplete();
        return;
      }

      stopAudioPlayback();

      const cleanMime = audioMime.includes('audio/') ? audioMime.split(';')[0].trim() : 'audio/mpeg';
      const audioSrc = audioBase64.startsWith('data:audio/')
        ? audioBase64
        : `data:${cleanMime};base64,${audioBase64}`;

      const audioEl = new Audio(audioSrc);
      audioEl.muted = isAiAudioMutedRef.current;
      audioEl.volume = isAiAudioMutedRef.current ? 0 : 1;
      currentAudioRef.current = audioEl;

      let completed = false;
      const safeComplete = () => {
        if (completed) return;
        completed = true;
        if (currentAudioRef.current === audioEl) {
          currentAudioRef.current = null;
        }
        onComplete();
      };

      audioEl.onended = () => {
        safeComplete();
      };

      audioEl.onerror = () => {
        safeComplete();
      };

      setLiveStateSync('SPEAKING');

      try {
        await audioEl.play();
      } catch {
        safeComplete();
      }
    },
    [setLiveStateSync, stopAudioPlayback]
  );

  const sendAudioTurnToEdge = useCallback(
    async (audioBlob: Blob, activeSid: string) => {
      if (!isSessionActiveRef.current) return;

      if (!audioBlob || audioBlob.size < 400) {
        if (isSessionActiveRef.current && !isMutedRef.current) {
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
        const activeLlmModel = llmModelRef.current || getSavedBluefoxLiveLlmModel();

        // Terapkan pemotongan & validasi kuota yang sama persis seperti chat AI biasa
        if (onConsumeTurnLimit) {
          const limitCheck = await onConsumeTurnLimit(activeLlmModel);
          if (!limitCheck.allowed) {
            isSessionActiveRef.current = false;
            releaseMediaResources();
            setLiveStateSync('IDLE');
            if (limitCheck.message) {
              setStructuredError(limitCheck.message, {
                stage: 'USAGE_LIMIT',
                status: 'LIMIT_EXCEEDED',
              });
            }
            return;
          }
        }

        const formData = new FormData();
        formData.append('action', 'turn');
        formData.append('session_id', activeSid);
        if (userId) {
          formData.append('user_id', userId);
        }
        formData.append('llm_model', activeLlmModel);
        formData.append('stt_model', DEFAULT_BLUEFOX_LIVE_STT_MODEL);
        formData.append('tts_model', DEFAULT_BLUEFOX_LIVE_TTS_MODEL);
        formData.append('audio', audioBlob, `turn-audio.${ext}`);

        const res = await callBluefoxLiveEdge(formData, {
          signal: controller.signal,
          stageLabel: 'EDGE_TURN',
        });

        // Selalu perbarui sesi & pesan agar percakapan tetap tampil di chat biasa
        await loadMessagesFromDb(activeSid);
        await onSyncMessages?.(activeSid);

        if (!res.ok) {
          if (!isSessionActiveRef.current) return;
          setStructuredError(res.error, res.detail);

          const isTts503 =
            res.detail?.stage === 'NEOSANTARA_TTS' && Number(res.detail?.status) === 503;
          const fallbackText = String(
            res.detail?.response_text || res.data?.response_text || ''
          ).trim();
          const transcriptFromErr = String(
            res.detail?.transcript || res.data?.transcript || ''
          ).trim();

          if (transcriptFromErr) setLiveTranscriptPreview(transcriptFromErr);
          if (fallbackText) setLiveResponsePreview(fallbackText);

          if (isTts503 && fallbackText && isSessionActiveRef.current && !isAiAudioMutedRef.current) {
            setProcessingSubStatus('s3-pro-free 503, beralih ke suara browser...');
            const started = speakFallbackWithBrowserTTS(fallbackText, {
              isActive: () => isSessionActiveRef.current && !isAiAudioMutedRef.current,
              onSpeakingStart: () => {
                setSpeakingStatusLabel('Bluefox berbicara (Fallback Browser TTS)...');
                setLiveStateSync('SPEAKING');
              },
              onDone: () => {
                setSpeakingStatusLabel(null);
                if (isSessionActiveRef.current && !isMutedRef.current) {
                  startListeningTurnRef.current();
                } else {
                  setLiveStateSync('IDLE');
                }
              },
            });
            if (started) return;
          }

          if (isSessionActiveRef.current && !isMutedRef.current) {
            startListeningTurnRef.current();
          } else {
            setLiveStateSync('IDLE');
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
        const audioBase64 = typeof data?.audio_base64 === 'string' ? data.audio_base64.trim() : '';
        const audioMime =
          typeof data?.audio_content_type === 'string' ? data.audio_content_type : 'audio/mpeg';

        if (transcriptText) setLiveTranscriptPreview(transcriptText);
        if (replyText) setLiveResponsePreview(replyText);

        if (!isSessionActiveRef.current) {
          setLiveStateSync('IDLE');
          return;
        }

        if (!replyText && !audioBase64) {
          if (!transcriptText) {
            setStructuredError('Suara tidak terdengar jelas.', {
              stage: 'STT_EMPTY',
              status: 'NO_SPEECH',
              parsed: data,
            });
          }
          if (isSessionActiveRef.current && !isMutedRef.current) {
            startListeningTurnRef.current();
          } else {
            setLiveStateSync('IDLE');
          }
          return;
        }

        setSpeakingStatusLabel(null);
        await playEdgeAudioBase64(audioBase64, audioMime, () => {
          if (isSessionActiveRef.current && !isMutedRef.current) {
            startListeningTurnRef.current();
          } else {
            setLiveStateSync('IDLE');
          }
        });
      } catch (err: any) {
        if (!isSessionActiveRef.current) return;
        if (err?.name === 'AbortError' && !timedOut) {
          return;
        }
        const msg = timedOut
          ? 'Permintaan ke Edge Function Bluefox Live melebihi batas waktu (150 detik).'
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
      onConsumeTurnLimit,
      onSessionChange,
      onSyncMessages,
      playEdgeAudioBase64,
      releaseMediaResources,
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
    if (isMutedRef.current) {
      setLiveStateSync('IDLE');
      return;
    }

    stopAudioPlayback();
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
    stopAudioPlayback,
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

      audioContextRef.current = audioCtx;
      sourceNodeRef.current = source;
      analyserRef.current = analyser;

      let targetSessionId = activeSessionId || sessionIdRef.current || null;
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

  // Klik Orb: mulai sesi, kirim suara, atau menyela audio balasan lalu langsung mendengarkan
  const handleOrbClick = () => {
    if (liveState === 'IDLE') {
      handleStartLiveSession();
      return;
    }

    if (liveState === 'SPEAKING') {
      stopAudioPlayback();
      if (isSessionActiveRef.current && !isMutedRef.current) {
        startListeningTurn();
      } else {
        setLiveStateSync('IDLE');
      }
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

  const handleToggleMicMute = () => {
    setIsMuted((prev) => {
      const nextMuted = !prev;
      isMutedRef.current = nextMuted;
      if (nextMuted) {
        stopActiveRecorder(true);
        stopAudioPlayback();
        setLiveStateSync('IDLE');
      } else if (isSessionActiveRef.current && mediaStreamRef.current) {
        window.setTimeout(() => {
          startListeningTurnRef.current();
        }, 50);
      }
      return nextMuted;
    });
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
      ? isMuted
        ? 'Mikrofon Dimatikan'
        : 'Siap'
      : liveState === 'LISTENING'
      ? isMuted
        ? 'Mikrofon Dimatikan'
        : voiceActive
        ? 'Mendengarkan...'
        : 'Mendengarkan suara Anda...'
      : liveState === 'PROCESSING'
      ? processingSubStatus
      : isAiAudioMuted
      ? 'Suara Balasan Dimatikan'
      : speakingStatusLabel || 'Bluefox sedang berbicara...';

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

      {/* Header Atas: Judul + Model Aktif + Pengaturan Model LLM/STT & Tombol Tutup */}
      <header className="relative z-20 flex items-center justify-between px-5 sm:px-6 py-4 gap-3">
        <div className="flex items-center gap-2.5 min-w-0">
          {liveState !== 'IDLE' && (
            <span className="h-2 w-2 rounded-full bg-emerald-400 animate-pulse shrink-0" />
          )}
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <h2 className="text-base font-semibold tracking-tight text-white truncate">
                Bluefox Live
              </h2>
              {liveState !== 'IDLE' && (
                <span className="font-mono text-xs tabular-nums text-white/75">
                  {formatCallDuration(callSeconds)}
                </span>
              )}
            </div>
            <p className="text-[11px] text-white/70 truncate">
              {getBluefoxLiveModelOption(llmModel).label}{' '}
              <span className="text-white/50 font-mono">
                ({getBluefoxLiveModelOption(llmModel).powerBy})
              </span>
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => setShowModelPanel((prev) => !prev)}
            className={cn(
              'min-h-[40px] px-3 rounded-full border backdrop-blur-md flex items-center gap-1.5 text-xs font-medium text-white transition-colors cursor-pointer active:scale-95',
              showModelPanel
                ? 'bg-white/25 border-white/40'
                : 'bg-white/10 hover:bg-white/20 border-white/15'
            )}
            aria-label="Pilih model Bluefox"
          >
            <SlidersHorizontal size={15} className="text-white" />
            <span className="hidden sm:inline">Pilih Model</span>
          </button>

          <button
            type="button"
            onClick={() => setIsAiAudioMuted((prev) => !prev)}
            className={cn(
              'min-h-[40px] min-w-[40px] rounded-full border backdrop-blur-md flex items-center justify-center text-white transition-colors cursor-pointer active:scale-95',
              isAiAudioMuted
                ? 'bg-amber-500/25 border-amber-400/50'
                : 'bg-white/10 hover:bg-white/20 border-white/15'
            )}
            aria-label={isAiAudioMuted ? 'Aktifkan suara balasan' : 'Bisukan suara balasan'}
          >
            {isAiAudioMuted ? (
              <VolumeX size={18} className="text-white" />
            ) : (
              <Volume2 size={18} className="text-white" />
            )}
          </button>

          <button
            type="button"
            onClick={handleEndCall}
            className="min-h-[40px] min-w-[40px] rounded-full bg-white/10 hover:bg-white/20 border border-white/15 backdrop-blur-md flex items-center justify-center text-white transition-colors cursor-pointer active:scale-95"
            aria-label="Tutup Bluefox Live"
          >
            <X size={18} className="text-white" />
          </button>
        </div>
      </header>

      {/* Panel Pilihan Model Bluefox (Cukup Nama & Power Model, Tanpa Icon & Tanpa Model Transcript) */}
      {showModelPanel && (
        <div className="relative z-20 mx-4 sm:mx-auto sm:max-w-xl w-[calc(100%-2rem)] rounded-2xl border border-white/15 bg-slate-900/90 backdrop-blur-xl p-3.5 shadow-2xl">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
            {BLUEFOX_LIVE_LLM_OPTIONS.map((opt) => {
              const selected = llmModel === opt.value;
              return (
                <button
                  key={opt.value}
                  type="button"
                  onClick={() => {
                    setLlmModel(opt.value);
                    llmModelRef.current = opt.value;
                    saveBluefoxLiveConfig({ llmModel: opt.value });
                    setShowModelPanel(false);
                  }}
                  className={cn(
                    'rounded-xl border px-3.5 py-2.5 text-left transition-all cursor-pointer',
                    selected
                      ? 'bg-blue-600/30 border-blue-400/70 text-white shadow-sm'
                      : 'bg-slate-950/70 border-white/10 text-slate-200 hover:bg-white/10'
                  )}
                >
                  <div className="text-xs font-semibold truncate">{opt.label}</div>
                  <div className="text-[10px] font-mono uppercase tracking-wider text-sky-300/90 truncate mt-0.5">
                    {opt.powerBy}
                  </div>
                </button>
              );
            })}
          </div>
        </div>
      )}

      {/* Notifikasi ramah non-teknis khusus untuk aksi user non-admin (izin mic, ucapan kosong, atau kuota) */}
      {!isAdminBadge &&
        (errorMessage || errorDetail) &&
        (errorDetail?.stage === 'MIC_PERMISSION' ||
          errorDetail?.stage === 'MIC_UNSUPPORTED' ||
          errorDetail?.stage === 'STT_EMPTY' ||
          errorDetail?.stage === 'USAGE_LIMIT') && (
          <div className="relative z-20 mx-4 sm:mx-auto sm:max-w-md w-[calc(100%-2rem)] mt-1 px-4 py-3 rounded-2xl bg-slate-900/90 border border-white/15 backdrop-blur-xl shadow-xl">
            <div className="flex items-start justify-between gap-3">
              <div className="flex-1 min-w-0">
                <p className="text-xs sm:text-sm font-medium text-white leading-relaxed">
                  {errorMessage}
                </p>
                {liveState === 'IDLE' && errorDetail?.stage !== 'USAGE_LIMIT' && (
                  <button
                    type="button"
                    onClick={handleStartLiveSession}
                    className="mt-1.5 inline-flex items-center gap-1.5 text-xs font-medium text-sky-300 hover:underline cursor-pointer"
                  >
                    <RotateCcw size={13} />
                    <span>Coba Lagi</span>
                  </button>
                )}
              </div>
              <button
                type="button"
                onClick={clearError}
                className="text-white/75 hover:text-white hover:bg-white/10 p-1 rounded-lg cursor-pointer shrink-0"
                aria-label="Tutup pemberitahuan"
              >
                <X size={15} />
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
                ? 'Sela dan langsung berbicara'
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
              ) : isMuted ? (
                <MicOff className="w-7 h-7 sm:w-8 sm:h-8 text-white" />
              ) : (
                <Mic className="w-7 h-7 sm:w-8 sm:h-8 text-white" />
              )}
            </div>
          </button>
        </div>

        {/* Status Ringkas */}
        <div className="mt-3 text-center max-w-md px-2">
          <p className="text-base sm:text-lg font-medium text-white tracking-tight">
            {isStartingSession ? 'Menghubungkan...' : stateTitle}
          </p>
          <p className="mt-1 text-xs text-white/65">
            {liveState === 'SPEAKING'
              ? 'Tekan orb untuk menyela dan langsung berbicara'
              : liveState === 'IDLE'
              ? 'Tekan orb untuk mulai berbicara'
              : 'Jeda 1.5 detik akan mengirim suara otomatis'}
          </p>

          {liveState === 'LISTENING' && silenceProgress > 0.05 && !isMuted && (
            <div className="mt-3 mx-auto w-32 h-1 rounded-full bg-white/10 overflow-hidden">
              <div
                className="h-full bg-white transition-all duration-75"
                style={{ width: `${Math.round(silenceProgress * 100)}%` }}
              />
            </div>
          )}
        </div>

        {/* Panel Transkrip & Riwayat Pesan (message_bluefox) */}
        {showTranscript && (dbMessages.length > 0 || liveTranscriptPreview || liveResponsePreview) && (
          <div className="mt-4 w-full max-w-xl flex-1 min-h-0 max-h-48 sm:max-h-56 rounded-2xl bg-white/[0.06] border border-white/10 backdrop-blur-xl p-3.5 sm:p-4 overflow-y-auto shadow-2xl space-y-3">
            {dbMessages.length > 0 ? (
              dbMessages.map((row) => (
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
              ))
            ) : (
              <div className="space-y-2 text-xs">
                {liveTranscriptPreview && (
                  <div>
                    <span className="font-semibold text-sky-300">Anda: </span>
                    <span className="text-slate-100">{liveTranscriptPreview}</span>
                  </div>
                )}
                {liveResponsePreview && (
                  <div>
                    <span className="font-semibold text-cyan-300">Bluefox: </span>
                    <span className="text-slate-100">{liveResponsePreview}</span>
                  </div>
                )}
              </div>
            )}
            <div ref={transcriptEndRef} />
          </div>
        )}
      </main>

      {/* Bar Kontrol Bagian Bawah (Semua Icon Putih) + Bar Status Kecil Khusus Admin */}
      <footer className="relative z-10 pb-3 sm:pb-5 pt-2 px-4 flex flex-col items-center gap-3">
        <div className="inline-flex items-center gap-4 sm:gap-5 px-5 py-3 rounded-full bg-white/[0.08] border border-white/15 backdrop-blur-2xl shadow-[0_12px_40px_rgba(0,0,0,0.45)]">
          <button
            type="button"
            onClick={handleToggleMicMute}
            disabled={liveState === 'IDLE' && !isMuted && !isStartingSession && !isSessionActiveRef.current}
            className={cn(
              'w-12 h-12 sm:w-14 sm:h-14 rounded-full flex items-center justify-center border transition-all cursor-pointer active:scale-95 text-white',
              liveState === 'IDLE' && !isMuted && !isSessionActiveRef.current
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

        {/* Bar Panah Kecil di Bawah (Khusus Admin Badge): klik sekali untuk layar penuh melihat error atau status 200 OK */}
        {isAdminBadge && (
          <button
            type="button"
            onClick={() => setIsErrorFullscreen(true)}
            className={cn(
              'inline-flex items-center gap-2 rounded-full border px-3.5 py-1 text-[11px] font-mono backdrop-blur-xl transition-all cursor-pointer active:scale-95',
              errorMessage || errorDetail
                ? 'bg-rose-950/85 border-rose-500/50 text-rose-100 hover:bg-rose-900/90 shadow-lg shadow-rose-950/40'
                : 'bg-white/[0.06] border-white/15 text-emerald-200 hover:bg-white/10'
            )}
            aria-label={
              errorMessage || errorDetail
                ? 'Buka detail error layar penuh'
                : 'Buka status koneksi 200 OK layar penuh'
            }
          >
            <span
              className={cn(
                'h-1.5 w-1.5 rounded-full shrink-0',
                errorMessage || errorDetail ? 'bg-rose-400 animate-pulse' : 'bg-emerald-400'
              )}
            />
            <span className="font-semibold">
              {errorMessage || errorDetail
                ? `HTTP ${errorDetail?.status ?? 'ERR'} - ${errorDetail?.stage || 'ERROR'}`
                : '200 OK'}
            </span>
            <ChevronUp size={14} className="text-white/80 shrink-0" />
          </button>
        )}
      </footer>

      {/* Panel Full-Layar Error & Status (Khusus Admin Badge): klik tanda panah di atas untuk kembali ke bar kecil di bawah */}
      {isAdminBadge && isErrorFullscreen && (
        <div
          className="fixed inset-0 z-[60] flex flex-col bg-slate-950/98 backdrop-blur-2xl text-white"
          style={{
            height: '100dvh',
            paddingTop: 'env(safe-area-inset-top)',
            paddingBottom: 'env(safe-area-inset-bottom)',
          }}
          role="dialog"
          aria-modal="true"
          aria-label="Status dan Detail Error Bluefox Live"
        >
          <div className="flex items-center justify-between px-5 py-3.5 border-b border-white/10 bg-slate-900/70">
            <div className="flex items-center gap-2.5 min-w-0">
              <span
                className={cn(
                  'h-2.5 w-2.5 rounded-full shrink-0',
                  errorMessage || errorDetail ? 'bg-rose-400' : 'bg-emerald-400'
                )}
              />
              <span className="text-sm font-semibold truncate">
                {errorMessage || errorDetail
                  ? 'Detail Error Bluefox Live'
                  : 'Status Bluefox Live (200 OK)'}
              </span>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              {(errorMessage || errorDetail) && (
                <button
                  type="button"
                  onClick={clearError}
                  className="rounded-lg border border-white/15 bg-white/10 hover:bg-white/15 px-2.5 py-1.5 text-xs font-medium text-white cursor-pointer"
                >
                  Reset ke 200 OK
                </button>
              )}
              <button
                type="button"
                onClick={() => setIsErrorFullscreen(false)}
                className="min-h-[36px] min-w-[36px] rounded-full border border-white/15 bg-white/10 hover:bg-white/20 flex items-center justify-center text-white cursor-pointer active:scale-95"
                aria-label="Kecilkan ke bar panah di bawah"
              >
                <ChevronDown size={20} className="text-white" />
              </button>
            </div>
          </div>

          <div className="flex-1 overflow-y-auto p-5 sm:p-6 space-y-4">
            {!(errorMessage || errorDetail) ? (
              <div className="max-w-3xl mx-auto rounded-2xl border border-emerald-500/35 bg-emerald-950/35 p-5 space-y-3">
                <div className="inline-flex items-center gap-2 rounded-md bg-emerald-500/20 border border-emerald-400/30 px-2.5 py-1 text-xs font-mono font-semibold text-emerald-200">
                  HTTP 200 OK
                </div>
                <p className="text-sm text-white leading-relaxed">
                  Tidak ada error yang tercatat pada sesi ini. Semua respons layanan berada pada kondisi normal (200 OK).
                </p>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 pt-2 text-xs font-mono text-slate-300">
                  <div className="rounded-xl bg-black/35 border border-white/10 p-3">
                    <div className="text-slate-400 text-[11px]">Session ID</div>
                    <div className="mt-0.5 break-all text-white">{sessionId || '-'}</div>
                  </div>
                  <div className="rounded-xl bg-black/35 border border-white/10 p-3">
                    <div className="text-slate-400 text-[11px]">Model Aktif</div>
                    <div className="mt-0.5 text-white">
                      {llmModel} / {DEFAULT_BLUEFOX_LIVE_STT_MODEL} / {DEFAULT_BLUEFOX_LIVE_TTS_MODEL}
                    </div>
                  </div>
                </div>
              </div>
            ) : (
              <div className="max-w-4xl mx-auto space-y-4">
                <div className="rounded-2xl border border-rose-500/45 bg-rose-950/60 p-5 space-y-3">
                  <div className="flex flex-wrap items-center gap-2 text-xs font-semibold uppercase tracking-wide">
                    <span className="inline-flex items-center gap-1.5 rounded-md bg-rose-500/30 border border-rose-400/30 px-2.5 py-1 text-white">
                      <AlertTriangle size={13} className="text-white" />
                      <span>HTTP {errorDetail?.status ?? 'ERR'}</span>
                    </span>
                    <span className="rounded-md bg-white/10 border border-white/10 px-2.5 py-1 text-white font-mono">
                      {errorDetail?.stage || 'ERROR'}
                    </span>
                    {errorDetail?.saved_to_db && (
                      <span className="rounded-md bg-emerald-500/20 border border-emerald-400/30 px-2.5 py-1 text-white">
                        Tersimpan di DB
                      </span>
                    )}
                    {errorDetail?.timestamp && (
                      <span className="text-[11px] font-mono font-normal lowercase text-rose-200/80 ml-auto">
                        {errorDetail.timestamp}
                      </span>
                    )}
                  </div>

                  <p className="text-sm sm:text-base font-medium text-white leading-relaxed">
                    {errorMessage}
                  </p>

                  {(errorDetail?.transcript || errorDetail?.response_text) && (
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 pt-1 text-xs">
                      {errorDetail?.transcript && (
                        <div className="rounded-xl bg-black/35 border border-white/10 p-3">
                          <div className="text-rose-200/75 font-semibold mb-1">Transkrip</div>
                          <div className="text-white">{errorDetail.transcript}</div>
                        </div>
                      )}
                      {errorDetail?.response_text && (
                        <div className="rounded-xl bg-black/35 border border-white/10 p-3">
                          <div className="text-rose-200/75 font-semibold mb-1">Respons Teks</div>
                          <div className="text-white">{errorDetail.response_text}</div>
                        </div>
                      )}
                    </div>
                  )}

                  {liveState === 'IDLE' && errorDetail?.stage !== 'USAGE_LIMIT' && (
                    <button
                      type="button"
                      onClick={() => {
                        setIsErrorFullscreen(false);
                        handleStartLiveSession();
                      }}
                      className="inline-flex items-center gap-1.5 rounded-lg bg-white/15 hover:bg-white/25 px-3 py-1.5 text-xs font-medium text-white cursor-pointer"
                    >
                      <RotateCcw size={13} className="text-white" />
                      <span>Coba Lagi</span>
                    </button>
                  )}
                </div>

                {(errorDetail?.parsed !== undefined || errorDetail?.raw) && (
                  <div className="rounded-2xl border border-white/10 bg-black/60 p-4">
                    <div className="text-[11px] font-mono uppercase tracking-wider text-slate-400 mb-2">
                      Payload / Respons Mentah
                    </div>
                    <pre className="max-h-[55dvh] overflow-auto font-mono text-xs text-rose-100 whitespace-pre-wrap break-all leading-relaxed">
                      {errorDetail?.parsed !== undefined
                        ? JSON.stringify(errorDetail.parsed, null, 2)
                        : errorDetail?.raw}
                    </pre>
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
};

export default BluefoxLiveModal;
