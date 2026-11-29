import JSZip from 'jszip';
import { AudioSecondStatus, ExtractedFrameData, MediaAttachment } from '../types';
import { supabase, supabaseKey } from './supabase';

export const MAX_VIDEO_DURATION_SECONDS = 120; // 2 menit
export const MAX_AUDIO_DURATION_SECONDS = 180; // 3 menit
export const WHISPER_TRANSCRIPTION_FUNCTION_NAME = 'mp3-transcriptions-bluefox';
export const WHISPER_TRANSCRIPTION_EDGE_URL =
  'https://jjlanjshpyklqayjzxyy.supabase.co/functions/v1/mp3-transcriptions-bluefox';
export const WHISPER_MODEL_ID = 'whisper-large-v3-turbo';

const LAMEJS_CDN_URL = 'https://cdn.jsdelivr.net/npm/lamejs@1.2.1/lamejs.min.js';
const MIN_JPG_BYTES = 100 * 1024;
const MAX_JPG_BYTES = 300 * 1024;
const AUDIO_RMS_THRESHOLD = 0.008;

const VIDEO_EXTS = ['.mp4', '.mov', '.avi', '.mkv', '.webm', '.flv', '.wmv', '.3gp', '.m4v', '.ogv'];
const AUDIO_EXTS = ['.mp3', '.wav', '.m4a', '.ogg', '.aac', '.flac', '.wma', '.opus', '.aiff', '.weba'];

export interface MediaExtractCallbacks {
  onAudioTimelineReady?: (timeline: AudioSecondStatus[]) => void;
}

export class MediaDurationExceededError extends Error {
  duration: number;
  maxDuration: number;
  mediaKind: 'video' | 'audio';

  constructor(mediaKind: 'video' | 'audio', duration: number, maxDuration: number) {
    const label = mediaKind === 'video' ? 'video' : 'audio';
    const maxMins = Math.round(maxDuration / 60);
    super(
      `Durasi ${label} (${duration.toFixed(1)} detik) melebihi batas maksimal ${maxMins} menit (${maxDuration} detik).`
    );
    this.name = 'MediaDurationExceededError';
    this.duration = duration;
    this.maxDuration = maxDuration;
    this.mediaKind = mediaKind;
  }
}

export function detectVideoOrAudioKind(file: File): 'video' | 'audio' | null {
  const lower = file.name.toLowerCase();
  if (file.type.startsWith('video/') || VIDEO_EXTS.some((ext) => lower.endsWith(ext))) {
    return 'video';
  }
  if (file.type.startsWith('audio/') || AUDIO_EXTS.some((ext) => lower.endsWith(ext))) {
    return 'audio';
  }
  return null;
}

function formatClock(totalSeconds: number): string {
  const s = Math.max(0, Math.floor(totalSeconds));
  const mins = Math.floor(s / 60);
  const secs = s % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

function padFrameIndex(num: number): string {
  return String(num).padStart(4, '0');
}

function sanitizeBaseName(name: string): string {
  const stripped = name.replace(/\.[^/.]+$/, '');
  const safe = stripped.replace(/[^a-zA-Z0-9_-]+/g, '_').replace(/^_+|_+$/g, '');
  return safe || 'media_bundle';
}

export function readMediaDuration(file: File, kind: 'video' | 'audio'): Promise<number> {
  return new Promise((resolve, reject) => {
    const objUrl = URL.createObjectURL(file);
    const el = document.createElement(kind === 'video' ? 'video' : 'audio');
    el.preload = 'metadata';
    if (kind === 'video') {
      (el as HTMLVideoElement).muted = true;
      (el as HTMLVideoElement).playsInline = true;
    }

    let settled = false;
    const timer = setTimeout(() => {
      if (!settled) {
        settled = true;
        cleanup();
        reject(new Error('Waktu membaca metadata media habis. Pastikan berkas valid.'));
      }
    }, 15000);

    const cleanup = () => {
      clearTimeout(timer);
      el.removeEventListener('loadedmetadata', onLoaded);
      el.removeEventListener('error', onError);
      URL.revokeObjectURL(objUrl);
      el.removeAttribute('src');
      el.load();
    };

    const onLoaded = () => {
      if (settled) return;
      settled = true;
      const dur = el.duration;
      cleanup();
      if (!Number.isFinite(dur) || dur <= 0) {
        reject(new Error('Durasi berkas media tidak valid atau bernilai nol.'));
        return;
      }
      resolve(dur);
    };

    const onError = () => {
      if (settled) return;
      settled = true;
      cleanup();
      reject(new Error('Format media tidak didukung oleh browser ini.'));
    };

    el.addEventListener('loadedmetadata', onLoaded);
    el.addEventListener('error', onError);
    el.src = objUrl;
    el.load();
  });
}

let lameJsLoaderPromise: Promise<any> | null = null;

async function ensureLameJsLoaded(): Promise<any | null> {
  if (typeof window === 'undefined') return null;
  const w = window as any;
  if (w.lamejs && typeof w.lamejs.Mp3Encoder === 'function') {
    return w.lamejs;
  }

  if (!lameJsLoaderPromise) {
    lameJsLoaderPromise = new Promise((resolve) => {
      const existingScript = document.querySelector(`script[src="${LAMEJS_CDN_URL}"]`) as HTMLScriptElement | null;
      if (existingScript) {
        const checkTimer = setTimeout(() => {
          resolve(w.lamejs && typeof w.lamejs.Mp3Encoder === 'function' ? w.lamejs : null);
        }, 3500);
        existingScript.addEventListener('load', () => {
          clearTimeout(checkTimer);
          resolve(w.lamejs && typeof w.lamejs.Mp3Encoder === 'function' ? w.lamejs : null);
        });
        existingScript.addEventListener('error', () => {
          clearTimeout(checkTimer);
          resolve(null);
        });
        return;
      }

      const script = document.createElement('script');
      script.src = LAMEJS_CDN_URL;
      script.async = true;
      const timeout = setTimeout(() => resolve(null), 8000);
      script.onload = () => {
        clearTimeout(timeout);
        resolve(w.lamejs && typeof w.lamejs.Mp3Encoder === 'function' ? w.lamejs : null);
      };
      script.onerror = () => {
        clearTimeout(timeout);
        resolve(null);
      };
      document.head.appendChild(script);
    });
  }

  const lib = await lameJsLoaderPromise;
  if (!lib) {
    lameJsLoaderPromise = null;
  }
  return lib;
}

async function decodeAudioBuffer(file: File): Promise<AudioBuffer | null> {
  const AudioCtx = window.AudioContext || (window as any).webkitAudioContext;
  if (!AudioCtx) return null;
  let audioCtx: AudioContext | null = null;
  try {
    audioCtx = new AudioCtx();
    const arrayBuf = await file.arrayBuffer();
    return await audioCtx.decodeAudioData(arrayBuf);
  } catch {
    return null;
  } finally {
    if (audioCtx && typeof audioCtx.close === 'function') {
      audioCtx.close().catch(() => {});
    }
  }
}

async function resampleAudioBufferToMono(
  audioBuffer: AudioBuffer,
  targetRate = 16000
): Promise<{ samples: Float32Array; sampleRate: number }> {
  const outRate = Math.min(audioBuffer.sampleRate, targetRate);
  const targetLength = Math.max(1, Math.floor((audioBuffer.length * outRate) / audioBuffer.sampleRate));

  const OfflineCtx = window.OfflineAudioContext || (window as any).webkitOfflineAudioContext;
  if (OfflineCtx) {
    try {
      const offlineCtx = new OfflineCtx(1, targetLength, outRate);
      const src = offlineCtx.createBufferSource();
      src.buffer = audioBuffer;
      src.connect(offlineCtx.destination);
      src.start(0);
      const rendered = await offlineCtx.startRendering();
      return {
        samples: rendered.getChannelData(0),
        sampleRate: rendered.sampleRate,
      };
    } catch {
      // Fall back to manual linear resampling below
    }
  }

  const numChannels = audioBuffer.numberOfChannels;
  const origLength = audioBuffer.length;
  const ratio = audioBuffer.sampleRate / outRate;
  const channels: Float32Array[] = [];
  for (let c = 0; c < numChannels; c++) {
    channels.push(audioBuffer.getChannelData(c));
  }

  const mono = new Float32Array(targetLength);
  for (let i = 0; i < targetLength; i++) {
    const srcIdx = Math.min(origLength - 1, Math.floor(i * ratio));
    let mixed = 0;
    for (let c = 0; c < numChannels; c++) {
      mixed += channels[c][srcIdx];
    }
    mono[i] = mixed / numChannels;
  }
  return { samples: mono, sampleRate: outRate };
}

function float32ToInt16(floatSamples: Float32Array): Int16Array {
  const pcm = new Int16Array(floatSamples.length);
  for (let i = 0; i < floatSamples.length; i++) {
    const clamped = Math.max(-1, Math.min(1, floatSamples[i]));
    pcm[i] = clamped < 0 ? Math.round(clamped * 0x8000) : Math.round(clamped * 0x7fff);
  }
  return pcm;
}

function encodeInt16ToWavBlob(pcm: Int16Array, sampleRate: number): Blob {
  const byteLen = pcm.length * 2;
  const buffer = new ArrayBuffer(44 + byteLen);
  const view = new DataView(buffer);

  const writeStr = (offset: number, str: string) => {
    for (let k = 0; k < str.length; k++) {
      view.setUint8(offset + k, str.charCodeAt(k));
    }
  };

  writeStr(0, 'RIFF');
  view.setUint32(4, 36 + byteLen, true);
  writeStr(8, 'WAVE');
  writeStr(12, 'fmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, 1, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * 2, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  writeStr(36, 'data');
  view.setUint32(40, byteLen, true);

  let offset = 44;
  for (let i = 0; i < pcm.length; i++) {
    view.setInt16(offset, pcm[i], true);
    offset += 2;
  }

  return new Blob([buffer], { type: 'audio/wav' });
}

async function encodeFloatSamplesToMp3OrWav(
  samples: Float32Array,
  sampleRate: number,
  kbps = 128
): Promise<{ blob: Blob; format: 'audio/mpeg' | 'audio/wav'; ext: 'mp3' | 'wav' }> {
  const pcm = float32ToInt16(samples);
  const lamejs = await ensureLameJsLoaded();

  if (lamejs && typeof lamejs.Mp3Encoder === 'function') {
    try {
      const mp3Encoder = new lamejs.Mp3Encoder(1, sampleRate, kbps);
      const blockSize = 1152;
      const mp3Chunks: BlobPart[] = [];

      for (let i = 0; i < pcm.length; i += blockSize) {
        const slice = pcm.subarray(i, i + blockSize);
        const mp3buf = mp3Encoder.encodeBuffer(slice);
        if (mp3buf && mp3buf.length > 0) {
          mp3Chunks.push(new Uint8Array(mp3buf));
        }
      }

      const endBuf = mp3Encoder.flush();
      if (endBuf && endBuf.length > 0) {
        mp3Chunks.push(new Uint8Array(endBuf));
      }

      if (mp3Chunks.length > 0) {
        return {
          blob: new Blob(mp3Chunks, { type: 'audio/mpeg' }),
          format: 'audio/mpeg',
          ext: 'mp3',
        };
      }
    } catch (mp3Err) {
      console.warn('lamejs encoding fallback to WAV:', mp3Err);
    }
  }

  return {
    blob: encodeInt16ToWavBlob(pcm, sampleRate),
    format: 'audio/wav',
    ext: 'wav',
  };
}

async function encodeAudioBufferToMp3OrWav(
  audioBuffer: AudioBuffer,
  targetRate = 16000
): Promise<{ blob: Blob; format: 'audio/mpeg' | 'audio/wav'; ext: 'mp3' | 'wav'; sampleRate: number }> {
  const { samples, sampleRate } = await resampleAudioBufferToMono(audioBuffer, targetRate);
  const encoded = await encodeFloatSamplesToMp3OrWav(samples, sampleRate, 128);
  return { ...encoded, sampleRate };
}

function computePerSecondAudioTimeline(
  audioBuffer: AudioBuffer | null,
  maxSec: number
): AudioSecondStatus[] {
  const timeline: AudioSecondStatus[] = [];

  if (!audioBuffer) {
    for (let sec = 0; sec <= maxSec; sec++) {
      timeline.push({
        detik: sec,
        timestamp: formatClock(sec),
        status: 'NO AUDIO',
        status_audio_point: 'NO AUDIO',
        rms_level: 0,
      });
    }
    return timeline;
  }

  const sampleRate = audioBuffer.sampleRate;
  const numChannels = audioBuffer.numberOfChannels;
  const channels: Float32Array[] = [];
  for (let c = 0; c < numChannels; c++) {
    channels.push(audioBuffer.getChannelData(c));
  }
  const totalSamples = channels[0]?.length || 0;

  for (let sec = 0; sec <= maxSec; sec++) {
    let startSample = Math.floor(sec * sampleRate);
    let endSample = Math.min(totalSamples, Math.floor((sec + 1) * sampleRate));

    if (startSample >= totalSamples && sec === maxSec && totalSamples > 0) {
      startSample = Math.max(0, totalSamples - Math.floor(sampleRate * 0.25));
      endSample = totalSamples;
    }

    if (startSample >= totalSamples || endSample <= startSample) {
      timeline.push({
        detik: sec,
        timestamp: formatClock(sec),
        status: 'NO AUDIO',
        status_audio_point: 'NO AUDIO',
        rms_level: 0,
      });
      continue;
    }

    let sumSq = 0;
    const step = Math.max(1, Math.floor((endSample - startSample) / 2000));
    let count = 0;
    for (let i = startSample; i < endSample; i += step) {
      let val = 0;
      for (let c = 0; c < numChannels; c++) {
        val += channels[c][i];
      }
      val /= numChannels;
      sumSq += val * val;
      count++;
    }
    const rms = count > 0 ? Math.sqrt(sumSq / count) : 0;
    const roundedRms = Math.round(rms * 10000) / 10000;
    const isYesAudio = rms >= AUDIO_RMS_THRESHOLD;

    timeline.push({
      detik: sec,
      timestamp: formatClock(sec),
      status: isYesAudio ? 'YES AUDIO' : 'NO AUDIO',
      status_audio_point: isYesAudio ? 'YES AUDIO' : 'NO AUDIO',
      rms_level: roundedRms,
    });
  }

  return timeline;
}

async function sliceYesAudioToMp3OrWav(
  audioBuffer: AudioBuffer,
  timeline: AudioSecondStatus[],
  targetRate = 16000
): Promise<{ blob: Blob; format: 'audio/mpeg' | 'audio/wav'; ext: 'mp3' | 'wav'; yesSeconds: number } | null> {
  const yesEntries = timeline.filter((t) => t.status === 'YES AUDIO');
  if (yesEntries.length === 0) {
    return null;
  }

  const { samples, sampleRate } = await resampleAudioBufferToMono(audioBuffer, targetRate);
  const totalSamples = samples.length;
  const chunks: Float32Array[] = [];
  let totalLen = 0;

  for (const item of yesEntries) {
    const start = Math.max(0, Math.floor(item.detik * sampleRate));
    const end = Math.min(totalSamples, Math.floor((item.detik + 1) * sampleRate));
    if (end > start) {
      const slice = samples.subarray(start, end);
      chunks.push(slice);
      totalLen += slice.length;
    }
  }

  if (totalLen === 0) {
    return null;
  }

  const concatenated = new Float32Array(totalLen);
  let offset = 0;
  for (const ch of chunks) {
    concatenated.set(ch, offset);
    offset += ch.length;
  }

  const encoded = await encodeFloatSamplesToMp3OrWav(concatenated, sampleRate, 128);
  return {
    ...encoded,
    yesSeconds: yesEntries.length,
  };
}

function extractTranscriptFromResponse(data: any): string {
  if (!data) return '';
  if (typeof data === 'string') {
    const trimmed = data.trim();
    if (trimmed.startsWith('{')) {
      try {
        const parsed = JSON.parse(trimmed);
        return extractTranscriptFromResponse(parsed);
      } catch {
        return trimmed;
      }
    }
    return trimmed;
  }
  const candidate =
    data.text ||
    data.transcription ||
    data.transcript ||
    data.result ||
    data.output ||
    data?.data?.text ||
    data?.data?.transcription ||
    '';
  return typeof candidate === 'string' ? candidate.trim() : '';
}

export async function transcribeWithBluefoxWhisper(
  audioBlob: Blob,
  fileName: string
): Promise<{ text: string; status: 'done' | 'error'; error?: string }> {
  const formData = new FormData();
  formData.append('file', audioBlob, fileName);
  formData.append('model', WHISPER_MODEL_ID);

  let transcribedText = '';
  let lastError = '';

  // Cara 1: @supabase/supabase-js supabase.functions.invoke
  try {
    const { data, error } = await supabase.functions.invoke(WHISPER_TRANSCRIPTION_FUNCTION_NAME, {
      body: formData,
    });
    if (!error && data) {
      transcribedText = extractTranscriptFromResponse(data);
    } else if (error) {
      lastError = error.message || 'Edge Function invoke error';
      console.warn('supabase.functions.invoke mp3-transcriptions-bluefox info:', error);
    }
  } catch (invokeErr: any) {
    lastError = invokeErr?.message || 'Invoke exception';
    console.warn('Gagal lewat functions.invoke mp3-transcriptions-bluefox, mencoba direct fetch:', invokeErr);
  }

  // Cara 2: Fallback direct fetch ke URL Edge Function dengan Bearer session/anon key
  if (!transcribedText) {
    try {
      let authToken = supabaseKey;
      try {
        const { data: sessionData } = await supabase.auth.getSession();
        if (sessionData?.session?.access_token) {
          authToken = sessionData.session.access_token;
        }
      } catch {}

      const response = await fetch(WHISPER_TRANSCRIPTION_EDGE_URL, {
        method: 'POST',
        headers: {
          apikey: supabaseKey,
          Authorization: `Bearer ${authToken}`,
        },
        body: formData,
      });

      if (!response.ok) {
        const errBody = await response.text().catch(() => '');
        return {
          text: '',
          status: 'error',
          error: `Transkripsi gagal (${response.status}): ${errBody || response.statusText}`,
        };
      }

      const rawText = await response.text();
      try {
        const parsed = JSON.parse(rawText);
        transcribedText = extractTranscriptFromResponse(parsed);
      } catch {
        transcribedText = rawText.trim();
      }
    } catch (fetchErr: any) {
      return {
        text: '',
        status: 'error',
        error: fetchErr?.message || lastError || 'Gagal menghubungi server transkripsi Whisper.',
      };
    }
  }

  return {
    text: transcribedText.trim(),
    status: 'done',
  };
}

function blobToDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result as string);
    reader.onerror = reject;
    reader.readAsDataURL(blob);
  });
}

function seekVideoElement(videoEl: HTMLVideoElement, timeSec: number): Promise<void> {
  return new Promise((resolve, reject) => {
    let settled = false;
    const target = Math.max(0, timeSec);

    const timer = setTimeout(() => {
      if (!settled) {
        settled = true;
        videoEl.removeEventListener('seeked', onSeeked);
        resolve();
      }
    }, 3000);

    const onSeeked = () => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      videoEl.removeEventListener('seeked', onSeeked);
      requestAnimationFrame(() => resolve());
    };

    if (Math.abs(videoEl.currentTime - target) < 0.015 && videoEl.readyState >= 2) {
      clearTimeout(timer);
      settled = true;
      requestAnimationFrame(() => resolve());
      return;
    }

    videoEl.addEventListener('seeked', onSeeked);
    try {
      videoEl.currentTime = target;
    } catch (err) {
      clearTimeout(timer);
      videoEl.removeEventListener('seeked', onSeeked);
      reject(err);
    }
  });
}

function canvasToJpegBlob(canvas: HTMLCanvasElement, quality: number): Promise<Blob> {
  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (blob) => {
        if (!blob) {
          reject(new Error('Gagal mengonversi frame canvas ke JPEG.'));
          return;
        }
        resolve(blob);
      },
      'image/jpeg',
      quality
    );
  });
}

async function captureFrameWithTargetSize(
  videoEl: HTMLVideoElement,
  canvas: HTMLCanvasElement,
  ctx: CanvasRenderingContext2D
): Promise<Blob> {
  const vw = videoEl.videoWidth || 1280;
  const vh = videoEl.videoHeight || 720;
  const dimensionCaps = [1280, 960, 720, 540];
  let bestBlob: Blob | null = null;

  for (let d = 0; d < dimensionCaps.length; d++) {
    const maxDim = dimensionCaps[d];
    const scale = Math.min(1, maxDim / Math.max(vw, vh));
    const targetW = Math.max(2, Math.round(vw * scale));
    const targetH = Math.max(2, Math.round(vh * scale));

    canvas.width = targetW;
    canvas.height = targetH;
    ctx.drawImage(videoEl, 0, 0, targetW, targetH);

    let blob = await canvasToJpegBlob(canvas, 0.8);

    if (blob.size > MAX_JPG_BYTES) {
      const lowQualities = [0.68, 0.56, 0.44, 0.34, 0.24];
      for (const q of lowQualities) {
        blob = await canvasToJpegBlob(canvas, q);
        if (blob.size <= MAX_JPG_BYTES) break;
      }
    } else if (blob.size < MIN_JPG_BYTES && d === 0) {
      const highQualities = [0.9, 0.95, 0.98];
      for (const q of highQualities) {
        const candidate = await canvasToJpegBlob(canvas, q);
        blob = candidate;
        if (candidate.size >= MIN_JPG_BYTES && candidate.size <= MAX_JPG_BYTES) break;
        if (candidate.size > MAX_JPG_BYTES) {
          blob = await canvasToJpegBlob(canvas, q - 0.05);
          break;
        }
      }
    }

    bestBlob = blob;
    if (blob.size <= MAX_JPG_BYTES) break;
  }

  if (!bestBlob) {
    throw new Error('Gagal menghasilkan frame JPEG.');
  }
  return bestBlob;
}

export async function finalizeZipWithPrompt(
  attachment: MediaAttachment,
  promptJson: Record<string, any>
): Promise<{ zipBlob: Blob | null; zipSize: number }> {
  if (!attachment.zipBlob) {
    return { zipBlob: null, zipSize: 0 };
  }
  try {
    const zip = await JSZip.loadAsync(attachment.zipBlob);
    zip.file('prompt_user.json', JSON.stringify(promptJson, null, 2));
    const updatedBlob = await zip.generateAsync({
      type: 'blob',
      compression: 'DEFLATE',
      compressionOptions: { level: 6 },
    });
    return {
      zipBlob: updatedBlob,
      zipSize: updatedBlob.size,
    };
  } catch {
    return {
      zipBlob: attachment.zipBlob,
      zipSize: attachment.zipSize || attachment.zipBlob.size,
    };
  }
}

export async function extractVideoToAttachment(
  file: File,
  knownDuration: number,
  onProgress: (percent: number, status: string, subStatus?: string) => void,
  callbacks?: MediaExtractCallbacks
): Promise<MediaAttachment> {
  if (knownDuration > MAX_VIDEO_DURATION_SECONDS) {
    throw new MediaDurationExceededError('video', knownDuration, MAX_VIDEO_DURATION_SECONDS);
  }

  const videoUrl = URL.createObjectURL(file);
  const videoEl = document.createElement('video');
  videoEl.muted = true;
  videoEl.playsInline = true;
  videoEl.preload = 'auto';
  videoEl.src = videoUrl;

  await new Promise<void>((resolve, reject) => {
    let settled = false;
    const timer = setTimeout(() => {
      if (!settled) {
        settled = true;
        resolve();
      }
    }, 10000);
    const onReady = () => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      videoEl.removeEventListener('loadeddata', onReady);
      videoEl.removeEventListener('error', onErr);
      resolve();
    };
    const onErr = () => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      videoEl.removeEventListener('loadeddata', onReady);
      videoEl.removeEventListener('error', onErr);
      reject(new Error('Gagal menyiapkan pemutar video untuk ekstraksi.'));
    };
    videoEl.addEventListener('loadeddata', onReady);
    videoEl.addEventListener('error', onErr);
    videoEl.load();
  });

  const zip = new JSZip();
  const baseName = sanitizeBaseName(file.name);
  const maxSec = Math.floor(knownDuration);

  // PRIORITAS 1: Dekode trek audio & konversi ke MP3 menggunakan lamejs (fallback ke WAV jika lamejs gagal)
  onProgress(6, 'Prioritas 1: Mengonversi audio video ke MP3...', 'Mendekode trek audio dengan AudioContext');
  const decodedAudio = await decodeAudioBuffer(file);
  const hasAudioTrack = Boolean(decodedAudio);

  let audioZipPath: string | null = null;
  let audioFormat: string | null = null;
  let audioSampleRate: number | null = null;

  if (decodedAudio) {
    onProgress(11, 'Prioritas 1: Meng-encode audio ke MP3 (lamejs)...', 'Mengonversi PCM ke .mp3 di browser');
    const encodedFull = await encodeAudioBufferToMp3OrWav(decodedAudio, 16000);
    audioZipPath = `audio/audio_track.${encodedFull.ext}`;
    audioFormat = encodedFull.format;
    audioSampleRate = encodedFull.sampleRate;
    zip.file(audioZipPath, encodedFull.blob);
  }

  // PRIORITAS 2: Deteksi YES AUDIO & NO AUDIO per detik (RMS)
  onProgress(16, 'Prioritas 2: Mendeteksi YES AUDIO & NO AUDIO per detik...', 'Menganalisis amplitudo RMS per 1 detik');
  const audioTimeline = computePerSecondAudioTimeline(decodedAudio, maxSec);
  const yesAudioCount = audioTimeline.filter((t) => t.status === 'YES AUDIO').length;
  const noAudioCount = audioTimeline.filter((t) => t.status === 'NO AUDIO').length;
  callbacks?.onAudioTimelineReady?.(audioTimeline);

  // PRIORITAS 3: Ekstraksi Frame JPG Per Detik (target 100 KB - 300 KB)
  const canvas = document.createElement('canvas');
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Konteks canvas 2D tidak tersedia.');
  }

  const framesFolder = zip.folder('frames');
  const extractedFrames: ExtractedFrameData[] = [];
  const totalSteps = maxSec + 1;

  for (let sec = 0; sec <= maxSec; sec++) {
    const safeSeek = Math.min(sec, Math.max(0, knownDuration - 0.04));
    await seekVideoElement(videoEl, safeSeek);

    const jpgBlob = await captureFrameWithTargetSize(videoEl, canvas, ctx);
    const frameDataUrl = await blobToDataUrl(jpgBlob);
    const frameName = `frame_${padFrameIndex(sec + 1)}.jpg`;
    const kb = Math.round((jpgBlob.size / 1024) * 10) / 10;

    if (framesFolder) {
      framesFolder.file(frameName, jpgBlob);
    }

    extractedFrames.push({
      detik: sec,
      timestamp: formatClock(sec),
      nama_file_gambar: frameName,
      ukuran_kb: kb,
      dataUrl: frameDataUrl,
    });

    const pct = 20 + ((sec + 1) / totalSteps) * 52;
    onProgress(
      Math.round(pct),
      `Prioritas 3: Mengekstrak frame ${sec + 1} dari ${totalSteps}...`,
      `${frameName} (${kb} KB) • ${audioTimeline[sec]?.status || 'NO AUDIO'}`
    );
  }

  videoEl.removeAttribute('src');
  videoEl.load();

  // PRIORITAS 5 (Khusus Video): Ekstrak HANYA segmen YES AUDIO & kirim ke Whisper (whisper-large-v3-turbo)
  let transcriptionText = '';
  let transcriptionStatus: 'done' | 'skipped' | 'error' = 'skipped';
  let transcriptionError: string | undefined;

  if (decodedAudio && yesAudioCount > 0) {
    onProgress(
      76,
      'Mentranskripsi segmen YES AUDIO via Whisper...',
      `Mengirim ${yesAudioCount} detik segmen bersuara (${WHISPER_MODEL_ID})`
    );
    const yesSegment = await sliceYesAudioToMp3OrWav(decodedAudio, audioTimeline, 16000);
    if (yesSegment) {
      zip.file(`audio/yes_audio_only.${yesSegment.ext}`, yesSegment.blob);
      const txResult = await transcribeWithBluefoxWhisper(
        yesSegment.blob,
        `${baseName}_yes_audio.${yesSegment.ext}`
      );
      if (txResult.status === 'done') {
        transcriptionText = txResult.text;
        transcriptionStatus = 'done';
      } else {
        transcriptionStatus = 'error';
        transcriptionError = txResult.error;
      }
    }
  } else {
    onProgress(
      76,
      'Melewati transkripsi suara...',
      hasAudioTrack ? 'Semua detik berstatus NO AUDIO' : 'Video tidak memiliki trek audio yang dapat didekode'
    );
  }

  const audioPayloadJson = {
    file_name: 'audio.json',
    source_file: file.name,
    media_type: 'video',
    has_audio: hasAudioTrack,
    audio_zip_path: audioZipPath,
    format: audioFormat,
    sample_rate: audioSampleRate,
    duration_seconds: Math.round(knownDuration * 100) / 100,
    yes_audio_seconds: yesAudioCount,
    no_audio_seconds: noAudioCount,
    whisper_model: WHISPER_MODEL_ID,
    transcription_status: transcriptionStatus,
    transcription_text: transcriptionText || null,
    timeline_audio: audioTimeline,
  };

  const imagesPayloadJson = {
    file_name: 'gambar.json',
    source_file: file.name,
    media_type: 'video',
    fps: 1,
    total_frames: extractedFrames.length,
    target_size_kb: '100-300',
    frames: extractedFrames.map((f) => ({
      detik: f.detik,
      timestamp: f.timestamp,
      nama_file_gambar: `frames/${f.nama_file_gambar}`,
      ukuran_kb: f.ukuran_kb,
    })),
  };

  const promptPayloadJson = {
    file_name: 'prompt_user.json',
    source_file: file.name,
    media_type: 'video',
    duration_seconds: Math.round(knownDuration * 100) / 100,
    total_frames: extractedFrames.length,
    has_audio: hasAudioTrack,
    yes_audio_seconds: yesAudioCount,
    no_audio_seconds: noAudioCount,
    transcription_text: transcriptionText || '',
    prompt_user: '',
  };

  const timestampsPayload = {
    source_file: file.name,
    media_type: 'video',
    duration_seconds: Math.round(knownDuration * 100) / 100,
    fps: 1,
    has_audio: hasAudioTrack,
    audio_file: audioZipPath,
    total_frames: extractedFrames.length,
    yes_audio_seconds: yesAudioCount,
    no_audio_seconds: noAudioCount,
    transcription_text: transcriptionText || '',
    timeline: extractedFrames.map((f, idx) => ({
      detik: f.detik,
      timestamp: f.timestamp,
      nama_file_gambar: `frames/${f.nama_file_gambar}`,
      ukuran_gambar_kb: f.ukuran_kb,
      status: audioTimeline[idx]?.status || 'NO AUDIO',
      status_audio_point: audioTimeline[idx]?.status_audio_point || 'NO AUDIO',
      rms_level: audioTimeline[idx]?.rms_level || 0,
    })),
  };

  if (transcriptionText) {
    zip.file('transcription.txt', transcriptionText);
  }
  zip.file('audio.json', JSON.stringify(audioPayloadJson, null, 2));
  zip.file('gambar.json', JSON.stringify(imagesPayloadJson, null, 2));
  zip.file('timestamps.json', JSON.stringify(timestampsPayload, null, 2));

  onProgress(86, 'Mengemas frame JPG, MP3, & transkrip ke JSZip...', 'Membuat arsip .zip di browser');

  const zipBlob = await zip.generateAsync(
    {
      type: 'blob',
      compression: 'DEFLATE',
      compressionOptions: { level: 6 },
    },
    (meta) => {
      const zipPct = 86 + meta.percent * 0.13;
      onProgress(Math.round(zipPct), 'Mengemas frame JPG, MP3, & transkrip ke JSZip...', `${Math.round(meta.percent)}%`);
    }
  );

  const zipFileName = `${baseName}_bundle.zip`;

  onProgress(100, 'Ekstraksi video & transkripsi selesai.', 'Menyiapkan arsip ZIP ke Supabase Storage');

  return {
    id: `video-${Date.now()}-${Math.random().toString(36).substring(2, 8)}`,
    url: videoUrl,
    type: 'video',
    name: file.name,
    size: file.size,
    duration: knownDuration,
    extractedFrames,
    audioTimeline,
    yesAudioCount,
    noAudioCount,
    transcriptionText: transcriptionText || undefined,
    transcriptionStatus,
    transcriptionError,
    audioPayloadJson,
    imagesPayloadJson,
    promptPayloadJson,
    zipFileName,
    zipBlob,
    zipSize: zipBlob.size,
    storageBucket: 'temp-media',
    uploadStatus: 'uploading',
  };
}

export async function extractAudioToAttachment(
  file: File,
  knownDuration: number,
  onProgress: (percent: number, status: string, subStatus?: string) => void,
  callbacks?: MediaExtractCallbacks
): Promise<MediaAttachment> {
  if (knownDuration > MAX_AUDIO_DURATION_SECONDS) {
    throw new MediaDurationExceededError('audio', knownDuration, MAX_AUDIO_DURATION_SECONDS);
  }

  onProgress(12, 'Prioritas 1: Menyiapkan sumber audio...', file.name);
  const audioUrl = URL.createObjectURL(file);
  const baseName = sanitizeBaseName(file.name);
  const maxSec = Math.floor(knownDuration);
  const lowerName = file.name.toLowerCase();
  const isAlreadyMp3 = lowerName.endsWith('.mp3') || file.type === 'audio/mpeg' || file.type === 'audio/mp3';

  const decodedAudio = await decodeAudioBuffer(file);

  // Prioritas 1: Jika sudah MP3 gunakan langsung, jika belum konversi via lamejs (atau fallback ke file asli)
  let primaryAudioBlob: Blob = file;
  let primaryExt = (file.name.split('.').pop() || 'mp3').toLowerCase();
  let primaryFormat = file.type || `audio/${primaryExt}`;

  if (!isAlreadyMp3 && decodedAudio) {
    onProgress(24, 'Prioritas 1: Mengonversi audio ke MP3 (lamejs)...', file.name);
    const encoded = await encodeAudioBufferToMp3OrWav(decodedAudio, 16000);
    if (encoded.ext === 'mp3') {
      primaryAudioBlob = encoded.blob;
      primaryExt = 'mp3';
      primaryFormat = 'audio/mpeg';
    }
  }

  // Prioritas 2: Deteksi YES AUDIO & NO AUDIO per detik
  onProgress(38, 'Prioritas 2: Mendeteksi YES AUDIO & NO AUDIO per detik...', 'Menganalisis gelombang suara per detik');
  const audioTimeline = computePerSecondAudioTimeline(decodedAudio, maxSec);
  const yesAudioCount = audioTimeline.filter((t) => t.status === 'YES AUDIO').length;
  const noAudioCount = audioTimeline.filter((t) => t.status === 'NO AUDIO').length;
  callbacks?.onAudioTimelineReady?.(audioTimeline);

  // Prioritas 5: Kirim file audio ke Whisper via Edge Function mp3-transcriptions-bluefox
  onProgress(
    55,
    'Mentranskripsi audio dengan Whisper...',
    `Mengirim ke ${WHISPER_TRANSCRIPTION_FUNCTION_NAME} (${WHISPER_MODEL_ID})`
  );

  const txResult = await transcribeWithBluefoxWhisper(
    primaryAudioBlob,
    `${baseName}.${primaryExt}`
  );

  const transcriptionText = txResult.text;
  const transcriptionStatus: 'done' | 'error' = txResult.status;
  const transcriptionError = txResult.error;

  const zip = new JSZip();
  const audioZipPath = `audio/${baseName}.${primaryExt}`;
  zip.file(audioZipPath, primaryAudioBlob);

  if (transcriptionText) {
    zip.file('transcription.txt', transcriptionText);
  }

  const audioPayloadJson = {
    file_name: 'audio.json',
    source_file: file.name,
    media_type: 'audio',
    has_audio: true,
    audio_zip_path: audioZipPath,
    format: primaryFormat,
    duration_seconds: Math.round(knownDuration * 100) / 100,
    yes_audio_seconds: yesAudioCount,
    no_audio_seconds: noAudioCount,
    whisper_model: WHISPER_MODEL_ID,
    transcription_status: transcriptionStatus,
    transcription_text: transcriptionText || null,
    timeline_audio: audioTimeline,
  };

  const imagesPayloadJson = {
    file_name: 'gambar.json',
    source_file: file.name,
    media_type: 'audio',
    fps: 0,
    total_frames: 0,
    frames: [],
  };

  const promptPayloadJson = {
    file_name: 'prompt_user.json',
    source_file: file.name,
    media_type: 'audio',
    duration_seconds: Math.round(knownDuration * 100) / 100,
    total_frames: 0,
    has_audio: true,
    yes_audio_seconds: yesAudioCount,
    no_audio_seconds: noAudioCount,
    transcription_text: transcriptionText || '',
    prompt_user: '',
  };

  const timestampsPayload = {
    source_file: file.name,
    media_type: 'audio',
    duration_seconds: Math.round(knownDuration * 100) / 100,
    fps: 0,
    has_audio: true,
    audio_file: audioZipPath,
    total_frames: 0,
    yes_audio_seconds: yesAudioCount,
    no_audio_seconds: noAudioCount,
    transcription_text: transcriptionText || '',
    timeline: audioTimeline.map((pt) => ({
      detik: pt.detik,
      timestamp: pt.timestamp,
      nama_file_gambar: null,
      status: pt.status,
      status_audio_point: pt.status_audio_point,
      rms_level: pt.rms_level,
    })),
  };

  zip.folder('frames');
  zip.file('audio.json', JSON.stringify(audioPayloadJson, null, 2));
  zip.file('gambar.json', JSON.stringify(imagesPayloadJson, null, 2));
  zip.file('timestamps.json', JSON.stringify(timestampsPayload, null, 2));

  onProgress(82, 'Mengemas audio & transkrip ke JSZip...', 'Membuat arsip .zip di memori browser');

  const zipBlob = await zip.generateAsync({
    type: 'blob',
    compression: 'DEFLATE',
    compressionOptions: { level: 6 },
  });

  const zipFileName = `${baseName}_bundle.zip`;

  onProgress(
    100,
    transcriptionText ? 'Audio ditranskripsi & dikemas ke ZIP.' : 'Ekstraksi audio ke JSZip selesai.',
    transcriptionText ? 'Teks transkrip siap dimasukkan ke kolom prompt' : 'Memulai unggah arsip ZIP ke Supabase Storage'
  );

  return {
    id: `audio-${Date.now()}-${Math.random().toString(36).substring(2, 8)}`,
    url: audioUrl,
    type: 'audio',
    name: file.name,
    size: file.size,
    duration: knownDuration,
    extractedFrames: [],
    audioTimeline,
    yesAudioCount,
    noAudioCount,
    transcriptionText: transcriptionText || undefined,
    transcriptionStatus,
    transcriptionError,
    audioPayloadJson,
    imagesPayloadJson,
    promptPayloadJson,
    zipFileName,
    zipBlob,
    zipSize: zipBlob.size,
    storageBucket: 'temp-media',
    uploadStatus: 'uploading',
  };
}
