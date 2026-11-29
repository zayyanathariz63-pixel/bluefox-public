import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  AudioLines,
  Check,
  Globe,
  Loader2,
  MessageSquare,
  Mic,
  MicOff,
  PhoneOff,
  RefreshCw,
  RotateCcw,
  SlidersHorizontal,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import { supabase, supabaseKey } from '../lib/supabase';
import { cn } from '../lib/utils';

export type BluefoxLiveState = 'IDLE' | 'LISTENING' | 'PROCESSING' | 'SPEAKING';
export type BluefoxLiveLanguage = 'id' | 'en';

export interface BluefoxLiveMessage {
  id: string;
  role: 'user' | 'assistant';
  text: string;
  timestamp: number;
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
}

const BLUEFOX_TTS_EDGE_URL = 'https://jjlanjshpyklqayjzxyy.supabase.co/functions/v1/bluefox-tts';
const OPENROUTER_MODELS_URL = 'https://openrouter.ai/api/v1/models';
const BLUEFOX_LIVE_LLM_MODEL = 'agnes-2.5-flash';
const BLUEFOX_LIVE_TTS_MODEL = 'heygen/heygen-voice-1-turbo:free';

const DEFAULT_HEYGEN_VOICES: LiveVoiceOption[] = [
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

const SILENT_WAV_DATA_URI =
  'data:audio/wav;base64,UklGRigAAABXQVZFZm10IBIAAAABAAEARKwAAIhYAQACABAAAABkYXRhAgAAAAEA';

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

  if (!mimeType && len >= 4) {
    if (bytes[0] === 0x52 && bytes[1] === 0x49 && bytes[2] === 0x46 && bytes[3] === 0x46) {
      mimeType = 'audio/wav';
    } else if (
      (bytes[0] === 0x49 && bytes[1] === 0x44 && bytes[2] === 0x33) ||
      (bytes[0] === 0xff && (bytes[1] & 0xe0) === 0xe0)
    ) {
      mimeType = 'audio/mpeg';
    } else if (bytes[0] === 0x4f && bytes[1] === 0x67 && bytes[2] === 0x67 && bytes[3] === 0x53) {
      mimeType = 'audio/ogg';
    } else if (bytes[0] === 0x66 && bytes[1] === 0x4c && bytes[2] === 0x61 && bytes[3] === 0x43) {
      mimeType = 'audio/flac';
    } else if (bytes[0] === 0x1a && bytes[1] === 0x45 && bytes[2] === 0xdf && bytes[3] === 0xa3) {
      mimeType = 'audio/webm';
    } else if (
      len >= 8 &&
      bytes[4] === 0x66 &&
      bytes[5] === 0x74 &&
      bytes[6] === 0x79 &&
      bytes[7] === 0x70
    ) {
      mimeType = 'audio/mp4';
    }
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
  view.setUint16(20, 1, true); // PCM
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
}) => {
  const [liveState, setLiveState] = useState<BluefoxLiveState>('IDLE');
  const [processingSubStatus, setProcessingSubStatus] = useState<string>('Berpikir...');
  const [sessionId, setSessionId] = useState<string | null>(null);
  const [messages, setMessages] = useState<BluefoxLiveMessage[]>([]);
  const [isMuted, setIsMuted] = useState<boolean>(false);
  const [isAiAudioMuted, setIsAiAudioMuted] = useState<boolean>(false);
  const [showTranscript, setShowTranscript] = useState<boolean>(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [audioLevel, setAudioLevel] = useState<number>(0);
  const [voiceActive, setVoiceActive] = useState<boolean>(false);
  const [silenceProgress, setSilenceProgress] = useState<number>(0);
  const [callSeconds, setCallSeconds] = useState<number>(0);
  const [isStartingSession, setIsStartingSession] = useState<boolean>(false);

  // Pilihan Suara Karakter (heygen/heygen-voice-1-turbo:free) & Bahasa (Indonesia / Inggris)
  const [selectedVoiceId, setSelectedVoiceId] = useState<string>(() => {
    try {
      return localStorage.getItem('bluefox_live_voice_id') || 'nadine';
    } catch {
      return 'nadine';
    }
  });
  const [selectedLanguage, setSelectedLanguage] = useState<BluefoxLiveLanguage>(() => {
    try {
      const saved = localStorage.getItem('bluefox_live_language');
      return saved === 'en' ? 'en' : 'id';
    } catch {
      return 'id';
    }
  });
  const [voiceOptions, setVoiceOptions] = useState<LiveVoiceOption[]>(DEFAULT_HEYGEN_VOICES);
  const [openRouterTtsModelId, setOpenRouterTtsModelId] = useState<string>(BLUEFOX_LIVE_TTS_MODEL);
  const [openRouterCatalogStatus, setOpenRouterCatalogStatus] = useState<'idle' | 'loading' | 'loaded' | 'error'>('idle');
  const [openRouterModelSummary, setOpenRouterModelSummary] = useState<string>('');
  const [isVoiceSettingsOpen, setIsVoiceSettingsOpen] = useState<boolean>(false);

  // Refs untuk mencegah stale closure di callback Web Audio / MediaRecorder / Audio
  const liveStateRef = useRef<BluefoxLiveState>('IDLE');
  const sessionIdRef = useRef<string | null>(null);
  const isSessionActiveRef = useRef<boolean>(false);
  const isMutedRef = useRef<boolean>(false);
  const isAiAudioMutedRef = useRef<boolean>(false);
  const selectedVoiceRef = useRef<string>(selectedVoiceId);
  const selectedLanguageRef = useRef<BluefoxLiveLanguage>(selectedLanguage);
  const openRouterTtsModelIdRef = useRef<string>(openRouterTtsModelId);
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

  useEffect(() => {
    selectedVoiceRef.current = selectedVoiceId;
    try {
      localStorage.setItem('bluefox_live_voice_id', selectedVoiceId);
    } catch {}
  }, [selectedVoiceId]);

  useEffect(() => {
    selectedLanguageRef.current = selectedLanguage;
    try {
      localStorage.setItem('bluefox_live_language', selectedLanguage);
    } catch {}
  }, [selectedLanguage]);

  useEffect(() => {
    openRouterTtsModelIdRef.current = openRouterTtsModelId;
  }, [openRouterTtsModelId]);

  const fetchOpenRouterVoiceCatalog = useCallback(async () => {
    setOpenRouterCatalogStatus('loading');
    const controller = new AbortController();
    const tid = window.setTimeout(() => controller.abort(), 12000);
    try {
      const res = await fetch(OPENROUTER_MODELS_URL, {
        method: 'GET',
        signal: controller.signal,
      });
      if (!res.ok) {
        throw new Error(`OpenRouter HTTP ${res.status}`);
      }
      const json = await res.json();
      const modelsList: any[] = Array.isArray(json?.data) ? json.data : [];
      const heygenModel =
        modelsList.find((m) => m?.id === BLUEFOX_LIVE_TTS_MODEL) ||
        modelsList.find((m) => typeof m?.id === 'string' && m.id.includes('heygen-voice-1-turbo'));

      if (heygenModel) {
        const resolvedId = heygenModel.id || BLUEFOX_LIVE_TTS_MODEL;
        setOpenRouterTtsModelId(resolvedId);

        const rawDesc = typeof heygenModel.description === 'string' ? heygenModel.description : '';
        const nameLabel = typeof heygenModel.name === 'string' ? heygenModel.name : resolvedId;
        setOpenRouterModelSummary(`${nameLabel} (${resolvedId})`);

        // Cek jika OpenRouter menyertakan daftar voice/preset di metadata atau deskripsi
        const discoveredVoices: string[] = [];
        if (Array.isArray(heygenModel.voices)) {
          for (const v of heygenModel.voices) {
            const vid = typeof v === 'string' ? v : v?.id || v?.name;
            if (vid) discoveredVoices.push(String(vid).toLowerCase());
          }
        } else if (rawDesc) {
          for (const preset of DEFAULT_HEYGEN_VOICES) {
            if (rawDesc.toLowerCase().includes(preset.id)) {
              discoveredVoices.push(preset.id);
            }
          }
        }

        if (discoveredVoices.length > 0) {
          const merged: LiveVoiceOption[] = [...DEFAULT_HEYGEN_VOICES];
          for (const vid of discoveredVoices) {
            if (!merged.some((item) => item.id === vid)) {
              merged.push({
                id: vid,
                label: vid.charAt(0).toUpperCase() + vid.slice(1),
                character: 'Karakter Suara OpenRouter',
              });
            }
          }
          setVoiceOptions(merged);
        }
        setOpenRouterCatalogStatus('loaded');
      } else {
        setOpenRouterTtsModelId(BLUEFOX_LIVE_TTS_MODEL);
        setOpenRouterModelSummary(BLUEFOX_LIVE_TTS_MODEL);
        setOpenRouterCatalogStatus('loaded');
      }
    } catch {
      setOpenRouterTtsModelId(BLUEFOX_LIVE_TTS_MODEL);
      setOpenRouterCatalogStatus('error');
    } finally {
      window.clearTimeout(tid);
    }
  }, []);

  useEffect(() => {
    if (isOpen && openRouterCatalogStatus === 'idle') {
      fetchOpenRouterVoiceCatalog();
    }
  }, [fetchOpenRouterVoiceCatalog, isOpen, openRouterCatalogStatus]);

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
  }, [messages, showTranscript]);

  // Rotasi teks status saat PROCESSING agar informatif ("Mendengarkan...", "Berpikir...", "Menyiapkan suara...")
  useEffect(() => {
    if (processingStageTimerRef.current) {
      window.clearInterval(processingStageTimerRef.current);
      processingStageTimerRef.current = null;
    }
    if (liveState === 'PROCESSING') {
      const stages = ['Mendengarkan...', 'Berpikir...', 'Menyiapkan suara...'];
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

  const endSessionRemote = useCallback(async (targetSessionId: string | null) => {
    if (!targetSessionId) return;
    try {
      const token = await resolveSupabaseAuthToken();
      const anonKey =
        supabaseKey ||
        (import.meta as any)?.env?.VITE_SUPABASE_ANON_KEY ||
        'sb_publishable_zXY2aPqOnPt7j1QKdoZFxQ_x6rOon0U';

      const controller = new AbortController();
      const timeoutId = window.setTimeout(() => controller.abort(), SUPABASE_EDGE_TIMEOUT_MS);

      await fetch(BLUEFOX_TTS_EDGE_URL, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          apikey: anonKey,
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          action: 'end_session',
          session_id: targetSessionId,
          status: 'ended',
        }),
        signal: controller.signal,
        keepalive: true,
      }).finally(() => {
        window.clearTimeout(timeoutId);
      });
    } catch {
      // Penutupan sesi remote bersifat best-effort agar UI tetap responsif
    }
  }, []);

  // Pastikan stream mikrofon & AudioContext/AnalyserNode selalu bersih saat modal ditutup
  useEffect(() => {
    if (!isOpen) {
      const prevSession = sessionIdRef.current;
      isSessionActiveRef.current = false;
      releaseMediaResources();
      if (prevSession) {
        endSessionRemote(prevSession);
        sessionIdRef.current = null;
        setSessionId(null);
      }
      setLiveStateSync('IDLE');
      setErrorMessage(null);
    }
  }, [endSessionRemote, isOpen, releaseMediaResources, setLiveStateSync]);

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
            setErrorMessage('Gagal memutar audio balasan dari Bluefox Live. Kembali mendengarkan...');
            startListeningTurnRef.current();
          }
        };

        await audio.play();
      };

      try {
        // Jika server mengembalikan URL langsung (https:// atau http://)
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

        // Pastikan AudioContext siap & sudah di-resume agar pemutaran bebas blokir autoplay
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
            // Coba bungkus sebagai WAV PCM16 jika ternyata raw PCM tanpa header
            try {
              const wavBytes = wrapPcm16ToWavBytes(audioBytes, effectiveRate, 1);
              decodedBuffer = await audioCtx.decodeAudioData(wavBytes.slice().buffer);
              audioBytes = wavBytes;
              detectedMime = 'audio/wav';
            } catch {
              // Fallback terakhir: konstruksi AudioBuffer langsung dari Int16 PCM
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

        // Fallback ke HTMLAudioElement jika decodeAudioData tidak tersedia untuk codec tertentu
        const fallbackBytes =
          containerMime || !isExplicitRawPcm
            ? audioBytes
            : wrapPcm16ToWavBytes(audioBytes, effectiveRate, 1);
        const fallbackMime = containerMime || detectedMime || 'audio/mpeg';
        const blob = new Blob([fallbackBytes], { type: fallbackMime });
        const objectUrl = URL.createObjectURL(blob);
        await playViaHtmlAudio(objectUrl, true);
      } catch (playErr: any) {
        const errMsg = playErr?.message || 'Pemutaran audio diblokir oleh browser.';
        setErrorMessage(`Audio balasan tidak dapat diputar: ${errMsg}`);
        if (isSessionActiveRef.current) {
          startListeningTurnRef.current();
        }
      }
    },
    [setLiveStateSync, stopAudioPlayback]
  );

  const sendAudioTurnToEdge = useCallback(
    async (audioBlob: Blob, activeSessionId: string) => {
      if (!isSessionActiveRef.current) return;

      if (!audioBlob || audioBlob.size < 400) {
        if (isSessionActiveRef.current) {
          startListeningTurnRef.current();
        }
        return;
      }

      setLiveStateSync('PROCESSING');
      setErrorMessage(null);

      const controller = new AbortController();
      activeFetchAbortRef.current = controller;
      let timedOut = false;
      const timeoutId = window.setTimeout(() => {
        timedOut = true;
        controller.abort();
      }, SUPABASE_EDGE_TIMEOUT_MS);

      try {
        const token = await resolveSupabaseAuthToken();
        const anonKey =
          supabaseKey ||
          (import.meta as any)?.env?.VITE_SUPABASE_ANON_KEY ||
          'sb_publishable_zXY2aPqOnPt7j1QKdoZFxQ_x6rOon0U';

        const ext = getFileExtensionFromMime(audioBlob.type);
        const activeTtsModel = openRouterTtsModelIdRef.current || BLUEFOX_LIVE_TTS_MODEL;
        const activeVoice = selectedVoiceRef.current || 'nadine';
        const activeLang = selectedLanguageRef.current || 'id';

        const formData = new FormData();
        formData.append('audio', audioBlob, `bluefox-live-${Date.now()}.${ext}`);
        formData.append('session_id', activeSessionId);
        formData.append('model', BLUEFOX_LIVE_LLM_MODEL);
        formData.append('llm_model', BLUEFOX_LIVE_LLM_MODEL);
        formData.append('tts_model', activeTtsModel);
        formData.append('ai_model', activeTtsModel);
        formData.append('voice', activeVoice);
        formData.append('voice_id', activeVoice);
        formData.append('language', activeLang);
        formData.append('language_name', activeLang === 'en' ? 'English' : 'Indonesia');
        if (userId) {
          formData.append('user_id', userId);
        }

        const response = await fetch(BLUEFOX_TTS_EDGE_URL, {
          method: 'POST',
          headers: {
            apikey: anonKey,
            Authorization: `Bearer ${token}`,
          },
          body: formData,
          signal: controller.signal,
        });

        const contentType = (response.headers.get('content-type') || '').toLowerCase();

        // Jika Edge Function mengembalikan audio biner langsung
        if (contentType.startsWith('audio/') || contentType.includes('application/octet-stream')) {
          if (!response.ok) {
            throw new Error(`Edge Function bluefox-tts mengembalikan status HTTP ${response.status}.`);
          }
          const arrayBuf = await response.arrayBuffer();
          if (!isSessionActiveRef.current) return;
          if (arrayBuf.byteLength > 0) {
            await playAssistantAudio(new Uint8Array(arrayBuf), { mimeType: contentType });
            return;
          }
          if (isSessionActiveRef.current) {
            startListeningTurnRef.current();
          }
          return;
        }

        const rawText = await response.text();
        let data: any = {};
        try {
          data = rawText ? JSON.parse(rawText) : {};
        } catch {
          throw new Error(`Respons server tidak valid (${response.status}).`);
        }

        if (!response.ok || data?.success === false) {
          const msg =
            data?.error ||
            data?.message ||
            `Edge Function bluefox-tts mengembalikan status HTTP ${response.status}.`;
          throw new Error(msg);
        }

        if (!isSessionActiveRef.current) return;

        if (data?.session_id && data.session_id !== sessionIdRef.current) {
          sessionIdRef.current = data.session_id;
          setSessionId(data.session_id);
        }

        const transcriptText = typeof data?.transcript === 'string' ? data.transcript.trim() : '';
        const replyText = typeof data?.response_text === 'string' ? data.response_text.trim() : '';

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
          data?.audio_mime || data?.mime_type || data?.audio_format || data?.format || ''
        );

        if (transcriptText || replyText) {
          const nowTs = Date.now();
          setMessages((prev) => {
            const next = [...prev];
            if (transcriptText) {
              next.push({
                id: `user-${nowTs}-${Math.random().toString(36).slice(2, 6)}`,
                role: 'user',
                text: transcriptText,
                timestamp: nowTs,
              });
            }
            if (replyText) {
              next.push({
                id: `ai-${nowTs + 1}-${Math.random().toString(36).slice(2, 6)}`,
                role: 'assistant',
                text: replyText,
                timestamp: nowTs + 1,
              });
            }
            return next;
          });
        }

        if (audioPayload) {
          await playAssistantAudio(audioPayload, {
            sampleRate: Number.isFinite(sampleRateHint) && sampleRateHint > 0 ? sampleRateHint : undefined,
            mimeType: mimeHint || undefined,
          });
        } else {
          // Jika Edge Function tidak mengembalikan audio, kembali ke LISTENING
          if (!transcriptText && !replyText) {
            setErrorMessage('Suara tidak terdengar jelas. Silakan bicara kembali.');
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
          ? 'Permintaan ke Supabase Edge Function melebihi batas waktu (150 detik). Silakan coba berbicara lagi.'
          : err?.message || 'Gagal berkomunikasi dengan layanan Bluefox Live.';
        setErrorMessage(msg);
        setLiveStateSync('LISTENING');
        startListeningTurnRef.current();
      } finally {
        window.clearTimeout(timeoutId);
        if (activeFetchAbortRef.current === controller) {
          activeFetchAbortRef.current = null;
        }
      }
    },
    [playAssistantAudio, setLiveStateSync, userId]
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
            // Hentikan rekaman otomatis setelah 1.5 detik diam pasca bicara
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
        // Denyut ritmis halus saat AI berbicara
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
      setErrorMessage(recErr?.message || 'Gagal memulai perekaman mikrofon.');
      setLiveStateSync('IDLE');
    }
  }, [sendAudioTurnToEdge, setLiveStateSync, startVadAndAudioMeterLoop, stopActiveRecorder]);

  useEffect(() => {
    startListeningTurnRef.current = startListeningTurn;
  }, [startListeningTurn]);

  const handleStartLiveSession = async () => {
    if (isStartingSession || liveStateRef.current !== 'IDLE') return;

    setErrorMessage(null);
    setIsStartingSession(true);

    try {
      // 1. Minta izin mikrofon pengguna terlebih dahulu
      if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
        throw new Error('Browser Anda tidak mendukung akses mikrofon (WebRTC/getUserMedia).');
      }

      const stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true,
        },
      });
      mediaStreamRef.current = stream;

      // Terapkan status mute awal jika tombol mute ditekan sebelum mulai
      stream.getAudioTracks().forEach((track) => {
        track.enabled = !isMutedRef.current;
      });

      // 2. Siapkan AudioContext & AnalyserNode untuk visualisasi & deteksi diam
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

      // Unlock elemen Audio pada gesture klik pengguna agar pemutaran fallback lancar di Android/iOS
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

      // 3. Catat sesi baru ke tabel bluefox-senssion melalui Edge Function bluefox-tts
      const token = await resolveSupabaseAuthToken();
      const anonKey =
        supabaseKey ||
        (import.meta as any)?.env?.VITE_SUPABASE_ANON_KEY ||
        'sb_publishable_zXY2aPqOnPt7j1QKdoZFxQ_x6rOon0U';

      const controller = new AbortController();
      activeFetchAbortRef.current = controller;
      let timedOut = false;
      const timeoutId = window.setTimeout(() => {
        timedOut = true;
        controller.abort();
      }, SUPABASE_EDGE_TIMEOUT_MS);

      let startedSessionId: string | null = null;
      try {
        const res = await fetch(BLUEFOX_TTS_EDGE_URL, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            apikey: anonKey,
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify({
            action: 'start_session',
            user_id: userId || null,
            user_name: userName || null,
            model: BLUEFOX_LIVE_LLM_MODEL,
            llm_model: BLUEFOX_LIVE_LLM_MODEL,
            tts_model: openRouterTtsModelIdRef.current || BLUEFOX_LIVE_TTS_MODEL,
            ai_model: openRouterTtsModelIdRef.current || BLUEFOX_LIVE_TTS_MODEL,
            voice: selectedVoiceRef.current || 'nadine',
            voice_id: selectedVoiceRef.current || 'nadine',
            language: selectedLanguageRef.current || 'id',
            language_name: selectedLanguageRef.current === 'en' ? 'English' : 'Indonesia',
          }),
          signal: controller.signal,
        });

        const text = await res.text();
        let data: any = {};
        try {
          data = text ? JSON.parse(text) : {};
        } catch {
          throw new Error(`Respons inisialisasi sesi tidak valid (${res.status}).`);
        }

        if (!res.ok || data?.success === false) {
          throw new Error(
            data?.error ||
              data?.message ||
              `Gagal memulai sesi Bluefox Live (HTTP ${res.status}).`
          );
        }

        startedSessionId = data?.session_id || data?.id || data?.session?.id || null;
        if (!startedSessionId) {
          throw new Error('Server tidak mengembalikan session_id untuk Bluefox Live.');
        }
      } catch (fetchErr: any) {
        if (timedOut) {
          throw new Error('Koneksi inisialisasi sesi ke Supabase melebihi batas waktu (150 detik).');
        }
        throw fetchErr;
      } finally {
        window.clearTimeout(timeoutId);
        if (activeFetchAbortRef.current === controller) {
          activeFetchAbortRef.current = null;
        }
      }

      sessionIdRef.current = startedSessionId;
      setSessionId(startedSessionId);
      setMessages([]);
      isSessionActiveRef.current = true;
      startListeningTurn();
    } catch (err: any) {
      releaseMediaResources();
      isSessionActiveRef.current = false;
      sessionIdRef.current = null;
      setSessionId(null);
      setLiveStateSync('IDLE');

      if (err?.name === 'NotAllowedError' || err?.name === 'PermissionDeniedError') {
        setErrorMessage(
          'Izin mikrofon ditolak. Aktifkan izin mikrofon di pengaturan browser Anda lalu coba lagi.'
        );
      } else if (err?.name === 'NotFoundError' || err?.name === 'DevicesNotFoundError') {
        setErrorMessage('Perangkat mikrofon tidak ditemukan di perangkat Anda.');
      } else {
        setErrorMessage(err?.message || 'Tidak dapat memulai sesi Bluefox Live.');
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
      // Matikan atau nyalakan kembali suara AI tanpa menghentikan percakapan
      setIsAiAudioMuted((prev) => !prev);
      return;
    }

    if (liveState === 'LISTENING') {
      // Jika pengguna sudah berbicara dan menekan Orb, kirim giliran langsung tanpa menunggu 1.5 detik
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

  const handleEndCall = async () => {
    const activeSid = sessionIdRef.current;
    isSessionActiveRef.current = false;
    releaseMediaResources();
    setIsAiAudioMuted(false);
    setLiveStateSync('IDLE');
    sessionIdRef.current = null;
    setSessionId(null);

    if (activeSid) {
      await endSessionRemote(activeSid);
    }
    onClose();
  };

  if (!isOpen) return null;

  const latestMessage = messages.length > 0 ? messages[messages.length - 1] : null;

  // Perhitungan skala Orb dinamis sesuai state & volume real-time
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
      ? 'Memproses STT, Agnes 2.5, dan suara di Supabase'
      : isAiAudioMuted
      ? 'Ketuk Orb untuk menyalakan kembali suara AI'
      : 'Ketuk Orb untuk mematikan suara AI, atau sela di bawah';

  const activeVoiceOption = voiceOptions.find((v) => v.id === selectedVoiceId) || voiceOptions[0];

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
      {/* Keyframes khusus untuk animasi Orb Bluefox Live */}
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
      <header className="relative z-10 flex items-center justify-between px-4 sm:px-6 py-3.5 sm:py-4">
        <div className="flex items-center gap-3 min-w-0">
          <div className="w-10 h-10 rounded-2xl bg-white/5 border border-white/10 backdrop-blur-md flex items-center justify-center text-sky-300 shrink-0">
            <AudioLines size={19} />
          </div>
          <div className="min-w-0">
            <h2 className="text-sm sm:text-base font-semibold tracking-tight text-white truncate">
              Bluefox Live
            </h2>
            <div className="flex items-center gap-2 text-xs text-slate-300/80">
              <span>{liveState === 'IDLE' ? 'Siap terhubung' : 'Sesi aktif'}</span>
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
          <button
            type="button"
            onClick={() => setIsVoiceSettingsOpen(true)}
            className="min-h-[44px] px-3 sm:px-3.5 rounded-full bg-white/5 hover:bg-white/15 border border-white/10 backdrop-blur-md flex items-center gap-2 text-xs font-medium text-slate-200 transition-colors cursor-pointer active:scale-95"
            aria-label="Pilih karakter suara dan bahasa"
            title="Pilih karakter suara dan bahasa"
          >
            <SlidersHorizontal size={15} className="text-sky-300 shrink-0" />
            <span className="truncate max-w-[110px] sm:max-w-[160px]">
              {activeVoiceOption?.label || selectedVoiceId} · {selectedLanguage === 'en' ? 'EN' : 'ID'}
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

      {/* Banner Error jika terjadi kegagalan izin mikrofon atau Edge Function */}
      {errorMessage && (
        <div className="relative z-20 mx-4 sm:mx-auto sm:max-w-md mt-1 px-4 py-3 rounded-2xl bg-rose-950/75 border border-rose-500/40 backdrop-blur-xl flex items-start gap-3 shadow-lg">
          <AlertCircle size={18} className="text-rose-400 shrink-0 mt-0.5" />
          <div className="flex-1 min-w-0">
            <p className="text-xs sm:text-sm text-rose-100 leading-relaxed">{errorMessage}</p>
            {liveState === 'IDLE' && (
              <button
                type="button"
                onClick={handleStartLiveSession}
                className="mt-2 inline-flex items-center gap-1.5 text-xs font-medium text-sky-300 hover:text-sky-200 cursor-pointer"
              >
                <RotateCcw size={13} />
                <span>Coba Hubungkan Lagi</span>
              </button>
            )}
          </div>
          <button
            type="button"
            onClick={() => setErrorMessage(null)}
            className="text-rose-300/70 hover:text-rose-100 p-1 cursor-pointer"
            aria-label="Tutup pesan error"
          >
            <X size={15} />
          </button>
        </div>
      )}

      {/* Bagian Tengah Utama: Voice Visualizer Orb + Status + Teks Singkat */}
      <main className="relative z-10 flex-1 flex flex-col items-center justify-center px-5 py-4 overflow-hidden">
        {/* Voice Visualizer Orb */}
        <div className="relative flex items-center justify-center my-2 sm:my-4">
          {/* Gelombang ekspansi saat LISTENING atau SPEAKING (tidak dibisukan) */}
          {((liveState === 'SPEAKING' && !isAiAudioMuted) ||
            (liveState === 'LISTENING' && voiceActive)) && (
            <>
              <span
                className={cn(
                  'absolute w-48 h-48 sm:w-56 sm:h-56 rounded-full border pointer-events-none',
                  liveState === 'SPEAKING' ? 'border-cyan-300/40' : 'border-sky-400/35'
                )}
                style={{ animation: 'bluefoxWaveRipple 1.8s cubic-bezier(0.16,1,0.3,1) infinite' }}
              />
              <span
                className={cn(
                  'absolute w-48 h-48 sm:w-56 sm:h-56 rounded-full border pointer-events-none',
                  liveState === 'SPEAKING' ? 'border-indigo-300/35' : 'border-blue-400/30'
                )}
                style={{
                  animation: 'bluefoxWaveRipple 1.8s cubic-bezier(0.16,1,0.3,1) infinite',
                  animationDelay: '0.7s',
                }}
              />
            </>
          )}

          {/* Cincin Orbital Berputar Saat PROCESSING */}
          {liveState === 'PROCESSING' && (
            <svg
              viewBox="0 0 220 220"
              className="absolute w-52 h-52 sm:w-64 sm:h-64 pointer-events-none"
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

          {/* Tombol Orb Interaktif */}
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
              'relative w-40 h-40 sm:w-48 sm:h-48 rounded-full flex items-center justify-center transition-transform duration-100 focus:outline-none focus-visible:ring-4 focus-visible:ring-sky-400/50',
              liveState === 'PROCESSING' || isStartingSession ? 'cursor-wait' : 'cursor-pointer'
            )}
            style={{
              transform: `scale(${orbScale.toFixed(3)})`,
              animation: liveState === 'IDLE' ? 'bluefoxIdlePulse 3.6s ease-in-out infinite' : 'none',
            }}
          >
            {/* Lapisan luar glassmorphism */}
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

            {/* Inti Cahaya Dalam Orb */}
            <div
              className={cn(
                'relative w-24 h-24 sm:w-28 sm:h-28 rounded-full flex items-center justify-center border border-white/20 transition-all duration-300',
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
                <Loader2 className="w-8 h-8 sm:w-9 sm:h-9 text-white animate-spin" />
              ) : liveState === 'SPEAKING' ? (
                isAiAudioMuted ? (
                  <VolumeX className="w-8 h-8 sm:w-9 sm:h-9 text-slate-200" />
                ) : (
                  <Volume2 className="w-8 h-8 sm:w-9 sm:h-9 text-white" />
                )
              ) : isMuted && liveState === 'LISTENING' ? (
                <MicOff className="w-8 h-8 sm:w-9 sm:h-9 text-slate-200" />
              ) : (
                <Mic className="w-8 h-8 sm:w-9 sm:h-9 text-white" />
              )}
            </div>
          </button>
        </div>

        {/* Indikator Status Percakapan */}
        <div className="mt-5 sm:mt-7 text-center max-w-md px-2">
          <p className="text-base sm:text-lg font-medium text-white tracking-tight">
            {isStartingSession ? 'Menghubungkan sesi...' : stateTitle}
          </p>
          <p className="mt-1.5 text-xs sm:text-sm text-slate-300/75 leading-relaxed">
            {stateHint}
          </p>

          {/* Tombol Sela & Bicara opsional saat AI berbicara */}
          {liveState === 'SPEAKING' && (
            <button
              type="button"
              onClick={handleInterruptSpeaking}
              className="mt-3.5 inline-flex items-center gap-1.5 px-4 py-2 rounded-full bg-white/10 hover:bg-white/15 border border-white/15 text-xs font-medium text-slate-100 transition-all cursor-pointer active:scale-95"
            >
              <Mic size={14} className="text-sky-300" />
              <span>Sela & Bicara</span>
            </button>
          )}

          {/* Indikator progres jeda diam VAD 1.5 detik */}
          {liveState === 'LISTENING' && silenceProgress > 0.05 && !isMuted && (
            <div className="mt-3 mx-auto w-32 h-1 rounded-full bg-white/10 overflow-hidden">
              <div
                className="h-full bg-sky-400 transition-all duration-75"
                style={{ width: `${Math.round(silenceProgress * 100)}%` }}
              />
            </div>
          )}

          {/* Tombol Mulai Bicara saat IDLE */}
          {liveState === 'IDLE' && (
            <button
              type="button"
              onClick={handleStartLiveSession}
              disabled={isStartingSession}
              className="mt-4 inline-flex items-center gap-2 px-5 py-2.5 rounded-full bg-gradient-to-r from-blue-500 to-indigo-500 hover:from-blue-400 hover:to-indigo-400 text-white text-sm font-medium shadow-lg shadow-blue-600/30 transition-all cursor-pointer active:scale-95 disabled:opacity-60"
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

        {/* Panel Teks / Riwayat Pesan (Toggleable) */}
        {showTranscript ? (
          <div className="mt-5 w-full max-w-xl flex-1 min-h-0 max-h-56 sm:max-h-64 rounded-2xl bg-white/[0.06] border border-white/10 backdrop-blur-xl p-3.5 sm:p-4 overflow-y-auto shadow-2xl">
            {messages.length === 0 ? (
              <div className="h-full min-h-[96px] flex items-center justify-center text-xs sm:text-sm text-slate-400 text-center">
                Transkrip percakapan akan tampil di sini secara langsung.
              </div>
            ) : (
              <div className="space-y-3">
                {messages.map((msg) => (
                  <div
                    key={msg.id}
                    className={cn(
                      'flex flex-col gap-1',
                      msg.role === 'user' ? 'items-end' : 'items-start'
                    )}
                  >
                    <span className="text-[11px] font-medium text-slate-400 px-1">
                      {msg.role === 'user' ? 'Anda' : 'Bluefox'}
                    </span>
                    <div
                      className={cn(
                        'max-w-[85%] rounded-2xl px-3.5 py-2 text-xs sm:text-sm leading-relaxed',
                        msg.role === 'user'
                          ? 'bg-blue-600/40 border border-blue-400/30 text-white'
                          : 'bg-white/10 border border-white/10 text-slate-100'
                      )}
                    >
                      {msg.text}
                    </div>
                  </div>
                ))}
                <div ref={transcriptEndRef} />
              </div>
            )}
          </div>
        ) : (
          latestMessage && (
            <div className="mt-5 max-w-lg px-4 py-2.5 rounded-2xl bg-white/[0.05] border border-white/10 backdrop-blur-md text-center">
              <p className="text-xs sm:text-sm text-slate-200/90 line-clamp-2 leading-relaxed">
                <span className="font-semibold text-sky-300 mr-1.5">
                  {latestMessage.role === 'user' ? 'Anda:' : 'Bluefox:'}
                </span>
                {latestMessage.text}
              </p>
            </div>
          )
        )}
      </main>

      {/* Bar Kontrol Bagian Bawah (Gaya Kapsul / Lingkaran Glassmorphism - Thumb Zone Friendly) */}
      <footer className="relative z-10 pb-6 sm:pb-8 pt-2 px-4 flex flex-col items-center">
        <div className="inline-flex items-center gap-4 sm:gap-5 px-5 py-3 rounded-full bg-white/[0.07] border border-white/15 backdrop-blur-2xl shadow-[0_12px_40px_rgba(0,0,0,0.45)]">
          {/* 1. Tombol Mute / Unmute Mikrofon */}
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

          {/* 2. Tombol Toggle Teks / Riwayat Pesan */}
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

          {/* 3. Tombol End Call (Telepon Ditutup Berwarna Merah) */}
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

      {/* Modal Pilihan Suara Karakter (OpenRouter heygen/heygen-voice-1-turbo:free) & Bahasa */}
      {isVoiceSettingsOpen && (
        <div
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-950/75 backdrop-blur-md p-0 sm:p-4"
          onClick={() => setIsVoiceSettingsOpen(false)}
        >
          <div
            className="w-full sm:max-w-lg max-h-[85dvh] flex flex-col rounded-t-3xl sm:rounded-3xl bg-slate-900/95 border border-white/15 text-slate-100 shadow-2xl overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Header Modal Suara */}
            <div className="flex items-center justify-between px-5 py-4 border-b border-white/10">
              <div className="min-w-0">
                <h3 className="text-base font-semibold text-white">Suara Karakter & Bahasa</h3>
                <p className="text-xs text-slate-400 mt-0.5 truncate">
                  LLM: {BLUEFOX_LIVE_LLM_MODEL} · TTS: {openRouterTtsModelId}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setIsVoiceSettingsOpen(false)}
                className="min-h-[40px] min-w-[40px] rounded-full bg-white/5 hover:bg-white/15 flex items-center justify-center text-slate-300 cursor-pointer"
                aria-label="Tutup pengaturan suara"
              >
                <X size={18} />
              </button>
            </div>

            <div className="p-5 space-y-5 overflow-y-auto">
              {/* Pilihan Bahasa (Indonesia / Inggris) */}
              <div>
                <div className="flex items-center gap-2 text-xs font-medium text-slate-300 mb-2.5">
                  <Globe size={14} className="text-sky-400" />
                  <span>Bahasa Percakapan</span>
                </div>
                <div className="grid grid-cols-2 gap-2.5">
                  <button
                    type="button"
                    onClick={() => setSelectedLanguage('id')}
                    className={cn(
                      'py-2.5 px-3 rounded-xl border text-xs sm:text-sm font-medium flex items-center justify-between transition-all cursor-pointer',
                      selectedLanguage === 'id'
                        ? 'bg-blue-600/35 border-sky-400/60 text-white'
                        : 'bg-white/5 border-white/10 text-slate-300 hover:bg-white/10'
                    )}
                  >
                    <span>Indonesia</span>
                    {selectedLanguage === 'id' && <Check size={15} className="text-sky-300" />}
                  </button>
                  <button
                    type="button"
                    onClick={() => setSelectedLanguage('en')}
                    className={cn(
                      'py-2.5 px-3 rounded-xl border text-xs sm:text-sm font-medium flex items-center justify-between transition-all cursor-pointer',
                      selectedLanguage === 'en'
                        ? 'bg-blue-600/35 border-sky-400/60 text-white'
                        : 'bg-white/5 border-white/10 text-slate-300 hover:bg-white/10'
                    )}
                  >
                    <span>Inggris (English)</span>
                    {selectedLanguage === 'en' && <Check size={15} className="text-sky-300" />}
                  </button>
                </div>
              </div>

              {/* Status Fetch OpenRouter Model ID */}
              <div className="rounded-2xl bg-white/[0.04] border border-white/10 p-3.5 flex items-center justify-between gap-3">
                <div className="min-w-0">
                  <p className="text-xs font-medium text-slate-200">Katalog Model OpenRouter</p>
                  <p className="text-[11px] font-mono text-sky-300/90 truncate mt-0.5">
                    {openRouterModelSummary || openRouterTtsModelId}
                  </p>
                  <p className="text-[11px] text-slate-400 mt-0.5">
                    {openRouterCatalogStatus === 'loading'
                      ? 'Mengambil daftar model suara dari OpenRouter...'
                      : openRouterCatalogStatus === 'loaded'
                      ? `${voiceOptions.length} karakter suara tersedia dari HeyGen Voice Turbo`
                      : 'Menggunakan daftar ID suara standar OpenRouter'}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={fetchOpenRouterVoiceCatalog}
                  disabled={openRouterCatalogStatus === 'loading'}
                  className="min-h-[38px] px-3 rounded-xl bg-white/10 hover:bg-white/15 border border-white/10 text-xs font-medium text-slate-200 flex items-center gap-1.5 shrink-0 cursor-pointer disabled:opacity-50"
                >
                  <RefreshCw
                    size={13}
                    className={openRouterCatalogStatus === 'loading' ? 'animate-spin' : ''}
                  />
                  <span>Muat Ulang</span>
                </button>
              </div>

              {/* Pilihan Karakter Suara */}
              <div>
                <p className="text-xs font-medium text-slate-300 mb-2.5">
                  Karakter Suara ({voiceOptions.length} ID)
                </p>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  {voiceOptions.map((voice) => {
                    const isSelected = selectedVoiceId === voice.id;
                    return (
                      <button
                        key={voice.id}
                        type="button"
                        onClick={() => setSelectedVoiceId(voice.id)}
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
