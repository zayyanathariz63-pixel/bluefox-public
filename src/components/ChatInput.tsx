import { useState, useRef, useEffect, useMemo } from 'react';
import { Send, Loader2, Square, Link2, MoreHorizontal, Mic, Upload, X, Eye, AlertTriangle, Clock, Film, Music, FileText, Globe, ExternalLink, Square as StopCircle, Image as ImageIcon, Video as VideoIcon, Code2, Sparkles, Clipboard, Play, FileCode, ChevronDown, Check, Cpu, Volume2, VolumeX, AudioLines, Lock } from 'lucide-react';
import { cn } from '../lib/utils';
import { AudioSecondStatus, Connector, MediaAttachment } from '../types';
import { AnimatePresence, motion } from 'motion/react';
import { useLanguage } from '../lib/i18n';
import { TriggerCommandModal } from './TriggerCommandModal';
import { filterTriggerCommands, TRIGGER_COMMANDS, TriggerCommand } from '../lib/commands';
import { McpCommandModal } from './McpCommandModal';
import { MCP_COMMANDS, McpToolCommand, callFunctionCallingEdge } from '../lib/mcpTools';
import { getEnv } from '../lib/env';
import {
  compressImageFileToJpg,
  processVideoForBluefox,
  processPdfForBluefox,
  PdfProgressStep,
} from '../lib/mediaProcessor';
import { MOTION_PRESETS, MOTION_MODELS, formatMotionModelName } from '../lib/motion';
import { getAppStyle, AppStyle } from '../lib/styleManager';
import { startRecording, stopAndSendRecording, cancelRecording, attachAudioVolumeListener, stopAudioVolumeListener } from '../lib/voiceRecorder';
import { isUserAdmin } from '../lib/accountManager';
import { MediaExtractProgressModal } from './MediaExtractProgressModal';
import {
  detectVideoOrAudioKind,
  readMediaDuration,
  extractAudioToAttachment,
  MAX_VIDEO_DURATION_SECONDS,
  MAX_AUDIO_DURATION_SECONDS,
} from '../lib/mediaExtractor';
import { ChatInputIceAnimation, ChatInputIceAnimationHandle } from './ChatInputIceAnimation';

interface ChatInputProps {
  onSend: (message: string, media?: MediaAttachment[], motionModel?: string) => void;
  onSubmitManualMotion?: (code: string, note?: string) => void;
  isLoading: boolean;
  onStop?: () => void;
  connectors: Connector[];
  onToggleConnector: (id: string) => void;
  onShowAllConnectors: () => void;
  onAutoEnableVision?: () => void;
  onDisableVision?: () => void;
  isVisionActive?: boolean;
  disabled?: boolean;
  onOpenMotionManual?: () => void;
  onOpenMotionPanel?: () => void;
  onOpenBluefoxLive?: () => void;
  appStyle?: AppStyle;
  selectedMotionModel?: string;
  onSelectMotionModel?: (modelId: string) => void;
  user?: any;
  sessionId?: string;
}

interface CustomErrorModal {
  isOpen: boolean;
  title: string;
  message: string;
  fileName?: string;
  durationInfo?: string;
  maxLimitInfo?: string;
}

interface DetectedDomain {
  domain: string;
  url: string;
}

export function ChatInput({ 
  onSend, 
  isLoading, 
  onStop, 
  connectors, 
  onToggleConnector, 
  onShowAllConnectors,
  onAutoEnableVision,
  onDisableVision,
  isVisionActive,
  disabled,
  onOpenMotionManual,
  onOpenMotionPanel,
  onOpenBluefoxLive,
  appStyle: propAppStyle,
  selectedMotionModel: propSelectedMotionModel,
  onSelectMotionModel,
  user,
  sessionId
}: ChatInputProps) {
  const { lang, t } = useLanguage();
  const [currentStyle, setCurrentStyle] = useState<AppStyle>(() => propAppStyle || getAppStyle());

  useEffect(() => {
    if (propAppStyle) {
      setCurrentStyle(propAppStyle);
    }
  }, [propAppStyle]);

  useEffect(() => {
    const handleStyleChange = () => {
      setCurrentStyle(getAppStyle());
    };
    window.addEventListener('tmpa_app_style_changed', handleStyleChange);
    window.addEventListener('storage', handleStyleChange);
    return () => {
      window.removeEventListener('tmpa_app_style_changed', handleStyleChange);
      window.removeEventListener('storage', handleStyleChange);
    };
  }, []);

  const isBlueRilis = currentStyle === 'blue_rilis';
  const isMotionAdmin = isUserAdmin(user);
  const isWinter = isMotionAdmin && currentStyle === 'winter_2026_bluefox';
  const canShowBluefoxLive = Boolean(onOpenBluefoxLive);

  // KEBUTUHAN 4 & 5: Auto-recovery jika refresh cepat setelah send atau draft < 15 menit
  const [input, setInput] = useState<string>(() => {
    if (typeof window === 'undefined') return '';
    try {
      // 1. Cek jika user reload terlalu cepat setelah kirim pesan (< 3 menit & respons belum selesai)
      const lastSentRaw = localStorage.getItem('tmpa_recent_sent_prompt');
      if (lastSentRaw) {
        const lastSent = JSON.parse(lastSentRaw);
        if (lastSent && lastSent.text && (Date.now() - lastSent.timestamp <= 3 * 60 * 1000) && !lastSent.completed) {
          return lastSent.text;
        }
      }

      // 2. Cek draft prompt yang sedang diketik (tersimpan jika tidak lebih dari 15 menit)
      const draftRaw = localStorage.getItem('tmpa_input_prompt_draft');
      if (draftRaw) {
        const draft = JSON.parse(draftRaw);
        if (draft && draft.text && (Date.now() - draft.timestamp <= 15 * 60 * 1000)) {
          return draft.text;
        } else {
          localStorage.removeItem('tmpa_input_prompt_draft');
        }
      }
    } catch {}
    return '';
  });

  const [isPopupOpen, setIsPopupOpen] = useState(false);
  const [isRecording, setIsRecording] = useState(false);
  const [isTranscribing, setIsTranscribing] = useState(false);
  const [audioLevel, setAudioLevel] = useState<number>(0);
  const [recordingDuration, setRecordingDuration] = useState(0);
  const [recordingText, setRecordingText] = useState('');
  const [attachedMediaList, setAttachedMediaList] = useState<MediaAttachment[]>([]);
  const [isProcessingMedia, setIsProcessingMedia] = useState(false);
  const [extractProgress, setExtractProgress] = useState<{
    isOpen: boolean;
    progress: number;
    status: string;
    subStatus?: string;
    fileName?: string;
    audioTimeline?: AudioSecondStatus[];
    pdfSteps?: PdfProgressStep[];
  }>({ isOpen: false, progress: 0, status: '' });
  const [timelinePreviewMedia, setTimelinePreviewMedia] = useState<MediaAttachment | null>(null);
  const [errorModal, setErrorModal] = useState<CustomErrorModal | null>(null);
  const [domainConfirmTarget, setDomainConfirmTarget] = useState<DetectedDomain | null>(null);
  const [actionToast, setActionToast] = useState<string | null>(null);

  // Trigger Command (@) state
  const [isCommandModalOpen, setIsCommandModalOpen] = useState(false);
  const [commandQuery, setCommandQuery] = useState('');
  const [filteredCommands, setFilteredCommands] = useState<TriggerCommand[]>(TRIGGER_COMMANDS);
  const [commandSelectedIndex, setCommandSelectedIndex] = useState(0);

  // Trigger MCP Command (/) state
  const [isMcpModalOpen, setIsMcpModalOpen] = useState(false);
  const [mcpQuery, setMcpQuery] = useState('');
  const [filteredMcpCommands, setFilteredMcpCommands] = useState<McpToolCommand[]>(MCP_COMMANDS);
  const [mcpSelectedIndex, setMcpSelectedIndex] = useState(0);
  const [isCallingMcpEdge, setIsCallingMcpEdge] = useState(false);

  // Bluefox Motion (@motion) Mode & Model State
  const [isMotionActive, setIsMotionActive] = useState(false);
  const [motionModeType, setMotionModeType] = useState<'prompt' | 'code'>('prompt');
  const [selectedMotionModel, setSelectedMotionModel] = useState<string>(() => {
    const saved = propSelectedMotionModel || (typeof window !== 'undefined' ? localStorage.getItem('tmpa_motion_model') : null);
    if (!saved) return 'agnes-2.5-flash';
    return saved;
  });
  const [isMotionModelOpen, setIsMotionModelOpen] = useState(false);
  const motionModelDropdownRef = useRef<HTMLDivElement>(null);

  // Tombol pilihan model HANYA muncul untuk admin ketika user ketik @motion atau mode @motion aktif
  const showMotionModelPicker = isMotionAdmin && (isMotionActive || input.toLowerCase().includes('@motion'));

  useEffect(() => {
    if (propSelectedMotionModel) {
      setSelectedMotionModel(propSelectedMotionModel);
    }
  }, [propSelectedMotionModel]);

  // Tutup dropdown model saat klik di luar
  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (motionModelDropdownRef.current && !motionModelDropdownRef.current.contains(e.target as Node)) {
        setIsMotionModelOpen(false);
      }
    };
    if (isMotionModelOpen) {
      document.addEventListener('mousedown', handleClickOutside);
    }
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
    };
  }, [isMotionModelOpen]);

  const handleSelectMotionModel = (modelId: string) => {
    setSelectedMotionModel(modelId);
    try {
      localStorage.setItem('tmpa_motion_model', modelId);
    } catch {}
    if (onSelectMotionModel) {
      onSelectMotionModel(modelId);
    }
    setIsMotionActive(true);
    setIsMotionModelOpen(false);
  };

  const recognitionRef = useRef<any>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const popupRef = useRef<HTMLDivElement>(null);
  const inputFormRef = useRef<HTMLFormElement>(null);
  const inputContentRef = useRef<HTMLDivElement>(null);
  const iceAnimRef = useRef<ChatInputIceAnimationHandle>(null);

  const isManuallyStoppedRef = useRef(false);
  const sessionFinalsRef = useRef<string>('');
  const sessionInterimsRef = useRef<string>('');

  // Real-time domain detection from input text (Google AI Mode style)
  const detectedDomains = useMemo<DetectedDomain[]>(() => {
    if (!input || input.trim().length < 4) return [];
    
    // Ignore internal @ commands
    if (input.startsWith('@') && !input.includes(' ')) return [];

    const urlRegex = /(https?:\/\/[^\s]+)/gi;
    const domainRegex = /\b(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+(?:com|org|net|edu|gov|io|ai|me|co|app|dev|tech|site|online|xyz|info|biz|tv|cc|my\.id|ac\.id|go\.id|co\.id|sch\.id|or\.id|biz\.id|web\.id|id)\b(?:\/[^\s]*)?/gi;

    const list: DetectedDomain[] = [];
    const seen = new Set<string>();

    let match;
    // 1. Check full URLs with protocol
    while ((match = urlRegex.exec(input)) !== null) {
      try {
        const full = match[0];
        const parsed = new URL(full);
        const host = parsed.hostname.toLowerCase().replace(/^www\./, '');
        if (host && !seen.has(host)) {
          seen.add(host);
          list.push({
            domain: host,
            url: full
          });
        }
      } catch {}
    }

    // 2. Check plain domain names
    while ((match = domainRegex.exec(input)) !== null) {
      const full = match[0];
      const matchIndex = match.index;
      // Skip email address parts
      if (matchIndex > 0 && input[matchIndex - 1] === '@') continue;

      const rawDomain = full.split('/')[0].toLowerCase();
      const cleanHost = rawDomain.replace(/^www\./, '');
      if (cleanHost && !seen.has(cleanHost)) {
        seen.add(cleanHost);
        const targetUrl = full.startsWith('http://') || full.startsWith('https://') ? full : `https://${full}`;
        list.push({
          domain: cleanHost,
          url: targetUrl
        });
      }
    }

    return list.slice(0, 3); // Max 3 domains
  }, [input]);

  // Timer durasi perekaman suara
  useEffect(() => {
    let interval: any = null;
    if (isRecording) {
      setRecordingDuration(0);
      interval = setInterval(() => {
        setRecordingDuration((prev) => prev + 1);
      }, 1000);
    } else {
      setRecordingDuration(0);
    }
    return () => {
      if (interval) clearInterval(interval);
    };
  }, [isRecording]);

  const formatRecordingTime = (sec: number) => {
    const m = Math.floor(sec / 60);
    const s = sec % 60;
    return `${m.toString().padStart(2, '0')}:${s.toString().padStart(2, '0')}`;
  };

  // 1. Memulai Perekaman Suara (Audio Waveform Aktif dengan Level Volume)
  const handleStartVoice = async () => {
    if (isRecording || isTranscribing || isLoading || disabled) return;
    try {
      const stream = await startRecording();
      attachAudioVolumeListener(stream, (vol) => {
        setAudioLevel(vol);
      });
      setIsRecording(true);
      setIsTranscribing(false);
    } catch (err: any) {
      console.error("Microphone access error:", err);
      setErrorModal({
        isOpen: true,
        title: lang === 'id' ? "Izin Mikrofon Diperlukan" : "Microphone Access Required",
        message: lang === 'id'
          ? "Tidak dapat mengakses mikrofon. Pastikan Anda telah memberikan izin mikrofon di pengaturan browser Anda."
          : "Cannot access microphone. Please ensure microphone permissions are granted in your browser settings."
      });
      setAudioLevel(0);
      setIsRecording(false);
      setIsTranscribing(false);
    }
  };

  // 2. Berhenti & Mengirim Audio ke Supabase Edge Function bluefox-stt-transcribe
  const handleSendVoice = async () => {
    if (!isRecording) return;
    setAudioLevel(0);
    setIsRecording(false);
    setIsTranscribing(true);

    try {
      const transcribedText = await stopAndSendRecording();
      if (transcribedText) {
        setInput((prev) => (prev ? `${prev} ${transcribedText}` : transcribedText));
      }
    } catch (err: any) {
      console.error("Gagal mentranskripsi audio via Supabase:", err);
      setErrorModal({
        isOpen: true,
        title: lang === 'id' ? "Gagal Mentranskripsi Suara" : "Transcription Failed",
        message: err?.message || (lang === 'id'
          ? "Terjadi kendala saat memproses audio di Supabase Edge Function."
          : "An error occurred while transcribing audio via Supabase Edge Function.")
      });
    } finally {
      setAudioLevel(0);
      setIsTranscribing(false);
      setTimeout(() => {
        if (textareaRef.current) {
          textareaRef.current.focus();
        }
      }, 120);
    }
  };

  // 3. Batalkan Rekaman Tanpa Mengirim
  const handleCancelVoice = () => {
    cancelRecording();
    setAudioLevel(0);
    setIsRecording(false);
    setIsTranscribing(false);
  };

  // Deteksi berkas PDF & Video: Video memiliki frame gambar tanpa batas & memblokir upload gambar manual tambahan
  const hasPdfAttached = attachedMediaList.some(m => 
    m.name.toLowerCase().endsWith('.pdf') || 
    Boolean(m.id?.startsWith('pdf-slide-')) || 
    m.pageCount !== undefined
  );
  const hasVideoAttached = attachedMediaList.some(m =>
    m.type === 'video' || Boolean(m.id?.startsWith('video-frame-'))
  );
  const currentMaxFiles = hasPdfAttached ? 20 : 10;

  // Trigger File Picker
  const handleUploadClick = () => {
    if (fileInputRef.current) {
      fileInputRef.current.value = '';
      fileInputRef.current.click();
    }
  };

  // Handle Multi-file upload
  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files;
    if (!files || files.length === 0) return;

    const fileArray = Array.from(files);

    // Cek jika video sudah dilampirkan atau ada video dalam batch ini -> blokir upload gambar manual tambahan
    const hasVideoInBatch = fileArray.some(f => detectVideoOrAudioKind(f) === 'video');
    const hasStandaloneImageInBatch = fileArray.some(f => {
      const lower = f.name.toLowerCase();
      return (
        f.type === 'image/webp' ||
        f.type === 'image/png' ||
        f.type === 'image/gif' ||
        f.type === 'image/jpeg' ||
        ['.webp', '.png', '.gif', '.jpeg', '.jpg'].some(ext => lower.endsWith(ext))
      );
    });

    if ((hasVideoAttached || hasVideoInBatch) && hasStandaloneImageInBatch) {
      setErrorModal({
        isOpen: true,
        title: "Upload Gambar Dinonaktifkan",
        message: "Khusus mode video, semua frame gambar hasil ekstraksi langsung dilampirkan tanpa batas jumlah, sehingga Anda tidak bisa mengunggah gambar tambahan lagi.",
      });
      if (fileInputRef.current) fileInputRef.current.value = '';
      return;
    }

    // 1. Cek Kuota File: Khusus video & frame video TIDAK dibatasi jumlahnya
    const hasPdfInFiles = fileArray.some(f => f.name.toLowerCase().endsWith('.pdf') || f.type === 'application/pdf');
    const isPdfUpload = hasPdfInFiles || hasPdfAttached;
    const maxFiles = isPdfUpload ? 20 : 10;

    if (!hasVideoInBatch && !hasVideoAttached && attachedMediaList.length + fileArray.length > maxFiles && !hasPdfInFiles) {
      setErrorModal({
        isOpen: true,
        title: `Batas Maksimal ${maxFiles} File Terlampaui`,
        message: isPdfUpload
          ? "Untuk berkas PDF, Anda dapat mengunggah hingga maksimal 20 gambar slide per sesi."
          : "Anda hanya dapat mengunggah maksimal 10 file secara bersamaan (atau hingga 20 gambar khusus slide berkas PDF).",
        maxLimitInfo: `Saat ini: ${attachedMediaList.length} terunggah, mencoba menambah: ${fileArray.length} file.`
      });
      if (fileInputRef.current) fileInputRef.current.value = '';
      return;
    }

    setIsProcessingMedia(true);
    const newAttachments: MediaAttachment[] = [];

    // Format Gambar yang diizinkan (WebP, PNG, GIF/Gift, JPEG/JPG)
    const allowedImageExts = ['.webp', '.png', '.gif', '.jpeg', '.jpg'];
    const isImageFile = (file: File, lower: string) => {
      if (allowedImageExts.some(ext => lower.endsWith(ext))) return true;
      if (file.type === 'image/webp' || file.type === 'image/png' || file.type === 'image/gif' || file.type === 'image/jpeg') return true;
      return false;
    };

    // Format PDF (Membutuhkan library pemroses / pembaca)
    const isPdfFile = (file: File, lower: string) => {
      return lower.endsWith('.pdf') || file.type === 'application/pdf';
    };

    // Format Data & Teks spesifik (txt, MD, Json, Yml, Yaml)
    const allowedDataAndTextExts = ['.txt', '.md', '.markdown', '.json', '.yml', '.yaml'];

    // Semua format file kode program yang didukung untuk dibaca
    const allowedCodeExts = [
      // Web / Frontend / JS / TS
      '.js', '.jsx', '.ts', '.tsx', '.mjs', '.cjs', '.vue', '.svelte',
      // Python & Jupyter
      '.py', '.pyw', '.ipynb',
      // Web styles & markup
      '.html', '.htm', '.css', '.scss', '.sass', '.less',
      // C / C++ / C#
      '.c', '.cpp', '.cc', '.cxx', '.h', '.hpp', '.cs',
      // Java / Kotlin / Scala / JVM
      '.java', '.kt', '.kts', '.scala', '.groovy', '.clj',
      // Systems & Backend
      '.go', '.rs', '.php', '.rb',
      // Mobile
      '.swift', '.dart',
      // Shell / CLI / Scripts
      '.sh', '.bash', '.zsh', '.ps1', '.bat', '.cmd',
      // Database & API
      '.sql', '.sqlite', '.prisma', '.graphql', '.gql',
      // Data formats & Configs kode
      '.toml', '.ini', '.env', '.xml', '.csv', '.tsv', '.log', '.diff', '.patch', '.conf', '.cfg',
      // Bahasa Pemrograman Lainnya
      '.r', '.lua', '.pl', '.perl', '.sol', '.proto', '.asm', '.s', '.zig', '.nim', '.ex', '.exs', '.erl', '.hs', '.v', '.sv'
    ];

    const isCodeOrTextFile = (file: File, lower: string) => {
      if (allowedDataAndTextExts.some(ext => lower.endsWith(ext))) return true;
      if (allowedCodeExts.some(ext => lower.endsWith(ext))) return true;
      if (file.type === 'text/plain' || file.type === 'application/json' || file.type === 'text/markdown') return true;
      return false;
    };

    try {
      for (const file of fileArray) {
        const lowerName = file.name.toLowerCase();
        const fileId = `media-${Date.now()}-${Math.random().toString(36).substring(2, 9)}`;

        // 0. Cek apakah berkas adalah Video (maks 2 menit / 120s) atau Audio (maks 3 menit / 180s)
        const avKind = detectVideoOrAudioKind(file);
        if (avKind === 'video' || avKind === 'audio') {
          try {
            const duration = await readMediaDuration(file, avKind);
            const maxSecs = avKind === 'video' ? MAX_VIDEO_DURATION_SECONDS : MAX_AUDIO_DURATION_SECONDS;
            const maxMins = avKind === 'video' ? 2 : 3;

            if (duration > maxSecs) {
              setErrorModal({
                isOpen: true,
                title: avKind === 'video' ? 'Durasi Video Melebihi Batas' : 'Durasi Audio Melebihi Batas',
                message: `Berkas ${avKind} "${file.name}" memiliki durasi lebih dari batas maksimal ${maxMins} menit (${maxSecs} detik). Silakan pilih berkas yang lebih singkat.`,
                fileName: file.name,
                durationInfo: `Durasi terdeteksi: ${duration.toFixed(1)} detik`,
                maxLimitInfo: `Batas maksimal ${avKind}: ${maxMins} menit (${maxSecs} detik)`,
              });
              continue;
            }

            // Langsung jalankan ekstraksi & tahan popup sampai Whisper selesai
            setExtractProgress({
              isOpen: true,
              progress: 8,
              status: avKind === 'video' ? 'Mengambil 2 frame awal video...' : 'Memulai pemrosesan audio...',
              subStatus: avKind === 'video' ? 'Kompresi JPG < 200 KB & transkrip Whisper' : 'Menyiapkan proses di perangkat',
              fileName: file.name,
              audioTimeline: undefined,
            });

            const extractCallbacks = {
              onAudioTimelineReady: (timeline: AudioSecondStatus[]) => {
                setExtractProgress((prev) => ({
                  ...prev,
                  audioTimeline: timeline,
                }));
              },
            };

            let extractedAttachment: MediaAttachment;

            if (avKind === 'video') {
              const videoUrl = URL.createObjectURL(file);
              const whisperApiKey = getEnv('VITE_NEOSANTARA_API_KEY', '');
              const videoData = await processVideoForBluefox({
                videoFile: file,
                whisperApiKey,
                onStatus: (statusText, progressPercent) => {
                  setExtractProgress((prev) => ({
                    ...prev,
                    isOpen: true,
                    progress: progressPercent ?? prev.progress,
                    status: statusText,
                    subStatus: '2 frame awal JPG (< 200 KB) & Whisper',
                    fileName: file.name,
                  }));
                },
              });

              extractedAttachment = {
                id: `video-${Date.now()}-${Math.random().toString(36).substring(2, 8)}`,
                url: videoUrl,
                type: 'video',
                mediaType: 'video',
                name: file.name,
                size: file.size,
                duration,
                extractedFrames: videoData.frames.map((frame, idx) => ({
                  detik: frame.second ?? idx,
                  timestamp: `00:${String(frame.second ?? idx).padStart(2, '0')}`,
                  nama_file_gambar: frame.file_name,
                  ukuran_kb: frame.size_kb,
                  dataUrl: frame.base64,
                })),
                transcriptionText: videoData.transcript || undefined,
                transcriptionStatus: videoData.transcript ? 'done' : 'skipped',
              };
            } else {
              extractedAttachment = await extractAudioToAttachment(
                file,
                duration,
                (pct, st, sub) => {
                  setExtractProgress((prev) => ({
                    ...prev,
                    isOpen: true,
                    progress: pct,
                    status: st,
                    subStatus: sub,
                    fileName: file.name,
                  }));
                },
                extractCallbacks
              );
            }

            // Untuk Video maupun Audio: teks dari Whisper langsung ditaruh di input prompt
            if (extractedAttachment.transcriptionText) {
              const txText = extractedAttachment.transcriptionText;
              setInput((prev) => {
                if (!prev || !prev.trim()) return txText;
                return `${prev.trim()}\n\n${txText}`;
              });
              setActionToast(
                avKind === 'video'
                  ? `Transkrip Whisper & ${extractedAttachment.extractedFrames?.length || 0} frame JPG (< 200 KB) dilampirkan.`
                  : `Transkrip Whisper dari "${file.name}" dimasukkan ke kolom prompt.`
              );
              setTimeout(() => setActionToast(null), 4500);
              if (textareaRef.current) {
                setTimeout(() => {
                  if (textareaRef.current) {
                    textareaRef.current.style.height = 'auto';
                    textareaRef.current.style.height = `${Math.min(textareaRef.current.scrollHeight, 200)}px`;
                    textareaRef.current.focus();
                  }
                }, 50);
              }
            } else if (extractedAttachment.transcriptionStatus === 'error' && extractedAttachment.transcriptionError) {
              setActionToast(`Info transkripsi: ${extractedAttachment.transcriptionError}`);
              setTimeout(() => setActionToast(null), 4500);
            }

            // Lampirkan video/audio + 2 frame gambar video JPG (< 200 KB)
            newAttachments.push(extractedAttachment);
            if (avKind === 'video' && extractedAttachment.extractedFrames && extractedAttachment.extractedFrames.length > 0) {
              const videoBaseId = extractedAttachment.id || `video-${Date.now()}`;
              extractedAttachment.extractedFrames.forEach((frame, idx) => {
                newAttachments.push({
                  id: `video-frame-${videoBaseId}-${idx}`,
                  url: frame.dataUrl,
                  type: 'image',
                  mediaType: 'video',
                  name: `${frame.nama_file_gambar} (${frame.timestamp})`,
                  size: Math.round(frame.ukuran_kb * 1024),
                  sizeKb: frame.ukuran_kb,
                });
              });
            }
          } catch (avErr: any) {
            setErrorModal({
              isOpen: true,
              title: avKind === 'video' ? 'Gagal Memproses Video' : 'Gagal Memproses Audio',
              message: avErr?.message || `Berkas "${file.name}" tidak dapat diproses.`,
              fileName: file.name,
            });
          } finally {
            setExtractProgress({ isOpen: false, progress: 0, status: '', audioTimeline: undefined });
          }
          continue;
        }

        const isImage = isImageFile(file, lowerName);
        const isPdf = isPdfFile(file, lowerName);
        const isCodeOrText = isCodeOrTextFile(file, lowerName);

        // Jika bukan gambar, bukan PDF, bukan video/audio, dan bukan file kode/teks yang diizinkan -> TOLAK
        if (!isImage && !isPdf && !isCodeOrText) {
          setErrorModal({
            isOpen: true,
            title: "Format File Tidak Didukung",
            message: `File "${file.name}" ditolak. Format yang diizinkan:\n• Video (maks. 2 menit) & Audio (maks. 3 menit)\n• Gambar: WebP, PNG, GIF, JPG\n• Dokumen: PDF, TXT, MD\n• Data: JSON, YAML, YML\n• Kode: Semua format file kode program (.js, .ts, .py, .java, .cpp, .html, .css, .sql, dll)`,
            fileName: file.name
          });
          continue;
        }

        // 1. Pemrosesan PDF: Ambil teks utuh (pdfjs-dist) & render maksimal 2 halaman pertama ke JPG < 200 KB
        if (isPdf) {
          try {
            setExtractProgress({
              isOpen: true,
              progress: 10,
              status: 'Menyiapkan dokumen PDF...',
              subStatus: 'Ekstrak teks & konversi halaman awal ke JPG (< 200 KB)',
              fileName: file.name,
              audioTimeline: undefined,
              pdfSteps: [
                { id: 'extract-text', label: 'Ekstrak Teks Dokumen', detail: 'Menyiapkan...', status: 'PROCESSING' },
                { id: 'page-1', label: 'Halaman 1 -> JPG', detail: 'Menunggu', status: 'PENDING' },
                { id: 'page-2', label: 'Halaman 2 -> JPG', detail: 'Menunggu', status: 'PENDING' },
              ],
            });

            // Beri jeda 1 frame agar popup roket ter-render jelas sebelum worker PDF berjalan
            await new Promise((resolve) => setTimeout(resolve, 70));

            const pdfData = await processPdfForBluefox({
              pdfFile: file,
              onStatus: (statusText, progressPercent, steps) => {
                setExtractProgress((prev) => ({
                  ...prev,
                  isOpen: true,
                  progress: progressPercent ?? prev.progress,
                  status: statusText,
                  subStatus: 'Ekstrak teks & 2 halaman JPG < 200 KB',
                  fileName: file.name,
                  ...(steps ? { pdfSteps: steps } : {}),
                }));
              },
            });

            // Tahan sejenak di 100% agar progres popup terlihat selesai sebelum tertutup
            await new Promise((resolve) => setTimeout(resolve, 420));

            if (pdfData.frames.length > 0) {
              pdfData.frames.forEach((frame, idx) => {
                const pageNum = frame.page ?? idx + 1;
                newAttachments.push({
                  id: `pdf-slide-${Date.now()}-${pageNum}-${Math.random().toString(36).substring(2, 7)}`,
                  url: frame.base64,
                  type: 'image',
                  mediaType: 'pdf',
                  name: `${pdfData.pdf_name.replace(/\.pdf$/i, '')} (Halaman ${pageNum} dari ${pdfData.total_pages}).jpg`,
                  size: Math.round(frame.size_kb * 1024),
                  sizeKb: frame.size_kb,
                  pageCount: pdfData.total_pages,
                  pageNumber: pageNum,
                  pdfName: pdfData.pdf_name,
                  pdfText: idx === 0 ? pdfData.pdf_text : undefined,
                });
              });
            } else {
              newAttachments.push({
                id: fileId,
                url: '',
                type: 'document',
                mediaType: 'pdf',
                name: pdfData.pdf_name,
                size: file.size,
                pdfName: pdfData.pdf_name,
                pdfText: pdfData.pdf_text,
                textContent: pdfData.pdf_text || `[Dokumen PDF: ${pdfData.pdf_name}]`,
                pageCount: pdfData.total_pages,
              });
            }

            setActionToast(
              pdfData.pdf_text.trim()
                ? `PDF "${file.name}" siap (${pdfData.total_pages} hal, ${pdfData.frames.length} gambar < 200 KB).`
                : `PDF scan "${file.name}" siap (${pdfData.frames.length} gambar halaman awal untuk Vision).`
            );
            setTimeout(() => setActionToast(null), 4000);
          } catch (err: any) {
            console.warn("Gagal memproses file PDF:", err);
            setErrorModal({
              isOpen: true,
              title: "Gagal Mengonversi PDF ke JPG",
              message: err?.message
                ? `File PDF "${file.name}" gagal diproses: ${err.message}`
                : `File PDF "${file.name}" tidak dapat diproses. Pastikan file valid dan tidak dikunci sandi.`,
              fileName: file.name
            });
            continue;
          } finally {
            setExtractProgress({ isOpen: false, progress: 0, status: '', audioTimeline: undefined, pdfSteps: undefined });
          }
          continue;
        }
        // 2. Pemrosesan File TXT & MD: Dikonversi langsung ke teks di input prompt (TANPA VISION)
        const isTxtOrMd = lowerName.endsWith('.txt') || lowerName.endsWith('.md') || lowerName.endsWith('.markdown');
        // 3. Pemrosesan File JSON, YML, & YAML: Dikonversi ke format khusus blok kode di input prompt (TANPA VISION)
        const isJsonOrYaml = lowerName.endsWith('.json') || lowerName.endsWith('.yml') || lowerName.endsWith('.yaml');

        if (isTxtOrMd || isJsonOrYaml) {
          // Analisis Berkas Teks & Data: Mode Vision WAJIB nonaktif
          if (onDisableVision) {
            onDisableVision();
          }
          try {
            localStorage.setItem('tmpa_vision_active', 'false');
          } catch {}
          try {
            let textContent = await new Promise<string>((resolve, reject) => {
              const reader = new FileReader();
              reader.onload = () => resolve(reader.result as string);
              reader.onerror = reject;
              reader.readAsText(file);
            });

            if (!textContent || textContent.trim().length === 0) {
              setErrorModal({
                isOpen: true,
                title: "Berkas Kosong",
                message: `Berkas "${file.name}" tidak memiliki isi teks untuk dibaca (0 karakter).`,
                fileName: file.name
              });
              continue;
            }

            if (textContent.length > 50000) {
              setErrorModal({
                isOpen: true,
                title: "Isi File Terlalu Panjang (Maks. 50.000 Karakter)",
                message: `File "${file.name}" memiliki ${textContent.length.toLocaleString()} karakter (melebihi batas 50.000 karakter).`,
                fileName: file.name,
                maxLimitInfo: `Total karakter: ${textContent.length.toLocaleString()} • Batas: 50.000 karakter`
              });
              continue;
            }

            if (isTxtOrMd) {
              // TXT dan MD: Dikonversi langsung ke teks di input prompt (tanpa vision)
              const cleanText = textContent.trim();
              setInput(prev => {
                if (!prev || !prev.trim()) {
                  return cleanText;
                }
                return `${prev}\n\n${cleanText}`;
              });
              setActionToast(`Teks dari "${file.name}" dimasukkan ke input prompt (tanpa Vision).`);
              setTimeout(() => setActionToast(null), 3500);
            } else {
              // JSON, YML, YAML: Diubah ke format khusus ke input prompt
              let formatted = textContent.trim();
              let langTag = 'yaml';
              if (lowerName.endsWith('.json')) {
                langTag = 'json';
                try {
                  const parsed = JSON.parse(formatted);
                  formatted = JSON.stringify(parsed, null, 2);
                } catch {}
              }

              const specialBlock = `\`\`\`${langTag}:${file.name}\n${formatted}\n\`\`\``;
              setInput(prev => {
                if (!prev || !prev.trim()) {
                  return specialBlock;
                }
                return `${prev}\n\n${specialBlock}`;
              });
              setActionToast(`File "${file.name}" diubah ke format khusus ${langTag.toUpperCase()} di input prompt.`);
              setTimeout(() => setActionToast(null), 3500);
            }

            if (textareaRef.current) {
              setTimeout(() => {
                if (textareaRef.current) {
                  textareaRef.current.style.height = 'auto';
                  textareaRef.current.style.height = `${Math.min(textareaRef.current.scrollHeight, 200)}px`;
                  textareaRef.current.focus();
                }
              }, 50);
            }

            // Tidak masuk ke newAttachments dan tidak mengaktifkan Vision
            continue;
          } catch (err: any) {
            setErrorModal({
              isOpen: true,
              title: "Gagal Membaca Berkas",
              message: `Gagal membaca isi berkas "${file.name}".`,
              fileName: file.name
            });
            continue;
          }
        }
        // 4. Pemrosesan File Kode Program Lainnya (.js, .py, .java, .sql, dll)
        else if (isCodeOrText) {
          try {
            let textContent = '';
            try {
              textContent = await new Promise<string>((resolve, reject) => {
                const reader = new FileReader();
                reader.onload = () => resolve(reader.result as string);
                reader.onerror = reject;
                reader.readAsText(file);
              });
            } catch {
              textContent = `[File: ${file.name}]`;
            }

            if (!textContent || textContent.trim().length === 0) {
              setErrorModal({
                isOpen: true,
                title: "Berkas Teks Kosong",
                message: `Berkas "${file.name}" tidak memiliki isi teks untuk dibaca (0 karakter). Harap unggah berkas yang berisi teks.`,
                fileName: file.name
              });
              continue;
            }

            if (textContent && textContent.length > 50000) {
              setErrorModal({
                isOpen: true,
                title: "Isi File Terlalu Panjang (Maks. 50.000 Karakter)",
                message: `File "${file.name}" memiliki ${textContent.length.toLocaleString()} karakter (melebihi batas 50.000 karakter). Harap unggah kode atau teks yang lebih ringkas.`,
                fileName: file.name,
                maxLimitInfo: `Total karakter: ${textContent.length.toLocaleString()} • Batas: 50.000 karakter`
              });
              continue;
            }

            // Masukkan kode program langsung ke prompt sebagai blok kode
            const ext = lowerName.split('.').pop() || '';
            const codeBlock = `\`\`\`${ext}:${file.name}\n${textContent.trim()}\n\`\`\``;
            setInput(prev => {
              if (!prev || !prev.trim()) {
                return codeBlock;
              }
              return `${prev}\n\n${codeBlock}`;
            });
            setActionToast(`Kode dari "${file.name}" disisipkan ke input prompt.`);
            setTimeout(() => setActionToast(null), 3500);

            if (textareaRef.current) {
              setTimeout(() => {
                if (textareaRef.current) {
                  textareaRef.current.style.height = 'auto';
                  textareaRef.current.style.height = `${Math.min(textareaRef.current.scrollHeight, 200)}px`;
                  textareaRef.current.focus();
                }
              }, 50);
            }
            continue;
          } catch (err: any) {
            setErrorModal({
              isOpen: true,
              title: "Gagal Membaca Berkas",
              message: `Gagal membaca isi berkas "${file.name}".`,
              fileName: file.name
            });
            continue;
          }
        }
        // 3. Pemrosesan Gambar Vision (Kompresi otomatis ke JPG < 200 KB)
        else if (isImage) {
          try {
            const compressed = await compressImageFileToJpg(file, newAttachments.length);
            newAttachments.push({
              id: fileId,
              url: compressed.base64,
              type: 'image',
              mediaType: 'image',
              name: compressed.file_name,
              size: Math.round(compressed.size_kb * 1024),
              sizeKb: compressed.size_kb,
            });
          } catch (err: any) {
            setErrorModal({
              isOpen: true,
              title: "Gagal Memproses Gambar",
              message: err?.message || `Gagal membaca file gambar "${file.name}".`,
              fileName: file.name
            });
            continue;
          }
        }
      }

      if (newAttachments.length > 0) {
        const containsVideoFrames = newAttachments.some(
          a => a.type === 'video' || Boolean(a.id?.startsWith('video-frame-'))
        );
        setAttachedMediaList(prev => {
          const combined = [...prev, ...newAttachments];
          // Khusus video & frame gambar video: tidak ada batas jumlah gambar
          return (containsVideoFrames || hasVideoAttached) ? combined : combined.slice(0, 20);
        });
        // Otomatis aktifkan mode Vision jika ada gambar atau frame video hasil ekstraksi
        const hasVisionMedia = newAttachments.some(
          a => a.type === 'image' || (a.type === 'video' && Boolean(a.extractedFrames && a.extractedFrames.length > 0))
        );
        if (hasVisionMedia && onAutoEnableVision) {
          onAutoEnableVision();
        }
      }
    } catch (unexpectedErr: any) {
      console.error("[FRONTEND FILE PROCESS ERROR]:", unexpectedErr);
      setErrorModal({
        isOpen: true,
        title: "Kendala Pemrosesan File",
        message: unexpectedErr?.message || "Terjadi kesalahan saat memproses lampiran file.",
      });
    } finally {
      setIsProcessingMedia(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const handleRemoveSingleMedia = (indexToRemove: number) => {
    const target = attachedMediaList[indexToRemove];
    const updated = attachedMediaList.filter((item, idx) => {
      if (idx === indexToRemove) return false;
      // Jika user menghapus file video utama, bersihkan juga seluruh frame gambar video tersebut
      if (target?.type === 'video' && target.id && item.id?.startsWith(`video-frame-${target.id}-`)) {
        return false;
      }
      return true;
    });
    setAttachedMediaList(updated);
    if (fileInputRef.current) fileInputRef.current.value = '';
    // Jika semua foto/video telah ditutup, matikan mode Vision otomatis
    if (updated.length === 0 && onDisableVision) {
      onDisableVision();
    }
  };

  const handleClearAllMedia = () => {
    setAttachedMediaList([]);
    if (fileInputRef.current) fileInputRef.current.value = '';
    // Matikan mode Vision otomatis saat semua foto ditutup
    if (onDisableVision) {
      onDisableVision();
    }
  };

  useEffect(() => {
    if (textareaRef.current) {
      textareaRef.current.style.height = 'auto';
      textareaRef.current.style.height = `${Math.min(textareaRef.current.scrollHeight, 200)}px`;
    }
  }, [input]);

  useEffect(() => {
    function handleClickOutside(event: MouseEvent) {
      if (popupRef.current && !popupRef.current.contains(event.target as Node)) {
        setIsPopupOpen(false);
      }
    }
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, []);

  // Global Keyboard Shortcuts untuk PC: Ctrl+P (Prompt), Ctrl+C (Code Manual), Ctrl+X (Tutup @motion)
  useEffect(() => {
    const handleGlobalKeyDown = (e: KeyboardEvent) => {
      const isCtrlOrMeta = e.ctrlKey || e.metaKey;
      if (!isCtrlOrMeta) return;

      // 1. Ctrl + P: Buka mode input prompt @motion
      if (e.key.toLowerCase() === 'p') {
        e.preventDefault();
        setIsMotionActive(true);
        setMotionModeType('prompt');
        setInput(prev => prev.replace(/@motion\s*/gi, ''));
        if (textareaRef.current) {
          textareaRef.current.focus();
        }
        return;
      }

      // 2. Ctrl + X: Tutup / batalkan mode @motion
      if (e.key.toLowerCase() === 'x') {
        const selection = window.getSelection()?.toString();
        // Hanya cegah default jika tidak ada teks yang sedang di-cut normal
        if (isMotionActive && (!selection || selection.length === 0)) {
          e.preventDefault();
          setIsMotionActive(false);
          return;
        }
      }

      // 3. Ctrl + C: Buka mode code manual
      if (e.key.toLowerCase() === 'c' && isMotionAdmin) {
        const selection = window.getSelection()?.toString();
        // Hanya picu jika TIDAK ADA teks yang diblok/diseleksi (agar clipboard copy normal tetap berjalan lancar)
        if (!selection || selection.trim().length === 0) {
          e.preventDefault();
          setIsMotionActive(true);
          setMotionModeType('code');
          if (onOpenMotionManual) {
            onOpenMotionManual();
          }
          return;
        }
      }
    };

    window.addEventListener('keydown', handleGlobalKeyDown);
    return () => window.removeEventListener('keydown', handleGlobalKeyDown);
  }, [isMotionActive, onOpenMotionManual, isMotionAdmin]);

  const handleInputChange = (val: string) => {
    iceAnimRef.current?.notifyActivity();
    // 1. Simpan draft prompt ke localStorage (berlaku hingga 15 menit)
    try {
      if (val.trim()) {
        localStorage.setItem('tmpa_input_prompt_draft', JSON.stringify({
          text: val,
          timestamp: Date.now()
        }));
      } else {
        localStorage.removeItem('tmpa_input_prompt_draft');
      }
    } catch {}

    // KEBUTUHAN UTAMA: Jika user mengetik @motion
    if (val.toLowerCase().includes('@motion')) {
      if (!isMotionAdmin) {
        setActionToast(lang === 'id' ? 'Bluefox Motion dinonaktifkan sementara (khusus Administrator).' : 'Bluefox Motion is temporarily disabled (Admin only).');
        setTimeout(() => setActionToast(null), 3500);
        const cleaned = val.replace(/@motion\s*/gi, '');
        setInput(cleaned);
        setIsCommandModalOpen(false);
        setIsMcpModalOpen(false);
        return;
      }
      setIsMotionActive(true);
      setMotionModeType('prompt');
      const cleaned = val.replace(/@motion\s*/gi, '');
      setInput(cleaned);
      setIsCommandModalOpen(false);
      setIsMcpModalOpen(false);
      return;
    }

    // KEBUTUHAN UTAMA: Jika user mengetik @image
    if (val.toLowerCase().includes('@image') && !isMotionAdmin) {
      setActionToast(lang === 'id' ? 'Perintah @image dinonaktifkan untuk non-admin (khusus Administrator).' : 'The @image command is disabled for non-admin (Admin only).');
      setTimeout(() => setActionToast(null), 3500);
      const cleaned = val.replace(/@image\s*/gi, '');
      setInput(cleaned);
      setIsCommandModalOpen(false);
      return;
    }

    setInput(val);

    // KEBUTUHAN MCP: Jika user tulis / atau /google workspace (HANYA MUNCUL UNTUK PENGGUNA DENGAN BADGE ADMIN)
    const slashIndex = val.lastIndexOf('/');
    if (slashIndex !== -1) {
      if (!isMotionAdmin) {
        setIsMcpModalOpen(false);
        if (val.toLowerCase().includes('/google')) {
          setActionToast(lang === 'id' ? 'Perintah garis miring (Google Workspace) khusus untuk pengguna dengan badge Admin.' : 'Slash commands are reserved for users with Admin badge.');
          setTimeout(() => setActionToast(null), 3500);
        }
      } else {
        const textAfterSlash = val.slice(slashIndex);
        if (textAfterSlash.length <= 40) {
          const queryLower = textAfterSlash.toLowerCase();
          const matched = MCP_COMMANDS.filter(cmd => 
            cmd.name.toLowerCase().includes(queryLower) ||
            cmd.title.toLowerCase().includes(queryLower.replace('/', '')) ||
            cmd.description.toLowerCase().includes(queryLower.replace('/', ''))
          );

          setMcpQuery(textAfterSlash);
          setFilteredMcpCommands(matched.length > 0 ? matched : MCP_COMMANDS);
          setIsMcpModalOpen(true);
          setMcpSelectedIndex(0);
          setIsCommandModalOpen(false);

          // Jika user tulis garis miring (/), panggil Edge Function function-calling-bluefox
          if (user?.id) {
            setIsCallingMcpEdge(true);
            callFunctionCallingEdge({
              sessionId: sessionId || (typeof window !== 'undefined' ? localStorage.getItem('tmpa_last_active_session_id') : '') || 'active-session',
              userId: user.id,
              userMessage: val
            }).finally(() => {
              setIsCallingMcpEdge(false);
            });
          }

          return;
        }
      }
    } else {
      setIsMcpModalOpen(false);
    }

    // Trigger Command (@)
    const atIndex = val.lastIndexOf('@');
    if (atIndex !== -1) {
      const textAfterAt = val.slice(atIndex);
      // Only show menu if query starts with @ and hasn't exceeded a reasonable length
      if (textAfterAt.length <= 35) {
        const matched = filterTriggerCommands(textAfterAt);
        if (matched.length > 0) {
          setCommandQuery(textAfterAt);
          setFilteredCommands(matched);
          setIsCommandModalOpen(true);
          setCommandSelectedIndex(0);
          return;
        }
      }
    }
    setIsCommandModalOpen(false);
  };

  const handleSelectMcpCommand = (cmd: McpToolCommand) => {
    const slashIndex = input.lastIndexOf('/');
    let newInput = '';
    if (slashIndex !== -1) {
      newInput = input.slice(0, slashIndex) + cmd.name + ' ';
    } else {
      newInput = cmd.name + ' ';
    }
    setInput(newInput);
    setIsMcpModalOpen(false);
    if (textareaRef.current) {
      textareaRef.current.focus();
    }
  };

  const handleSelectCommand = (cmd: TriggerCommand) => {
    // Blokir jika non-admin memilih @image atau @motion (non-badge & Co-admin)
    if (
      !isMotionAdmin &&
      (cmd.name === '@image' ||
        cmd.name === '@motion' ||
        cmd.id === 'image-generation' ||
        cmd.id === 'motion')
    ) {
      setActionToast(lang === 'id' ? `Perintah ${cmd.name} dinonaktifkan untuk non-admin (khusus Admin).` : `Command ${cmd.name} is disabled for non-admin (Admin only).`);
      setTimeout(() => setActionToast(null), 3500);
      setIsCommandModalOpen(false);
      return;
    }

    if (cmd.name === '@motion') {
      setIsMotionActive(true);
      setMotionModeType('prompt');
      const atIndex = input.lastIndexOf('@');
      let cleaned = atIndex !== -1 ? input.slice(0, atIndex) : '';
      cleaned = cleaned.replace(/@motion\s*/gi, '');
      setInput(cleaned);
      setIsCommandModalOpen(false);
      if (textareaRef.current) {
        textareaRef.current.focus();
      }
      return;
    }

    const atIndex = input.lastIndexOf('@');
    let newInput = '';
    if (atIndex !== -1) {
      newInput = input.slice(0, atIndex) + cmd.name + (cmd.hasParameter ? ' ' : '');
    } else {
      newInput = cmd.name + (cmd.hasParameter ? ' ' : '');
    }
    setInput(newInput);
    setIsCommandModalOpen(false);
    if (textareaRef.current) {
      textareaRef.current.focus();
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const rawTrimmed = input.trim();

    // Jika non-admin (non-badge / Co-admin / Taster) mengetikkan @image atau @motion, tolak pengiriman
    if (!isMotionAdmin && (rawTrimmed.toLowerCase().includes('@image') || rawTrimmed.toLowerCase().includes('@motion'))) {
      setActionToast(lang === 'id' ? 'Perintah @image dan @motion dinonaktifkan untuk non-admin (khusus Admin).' : 'Commands @image and @motion are disabled for non-admin (Admin only).');
      setTimeout(() => setActionToast(null), 3500);
      return;
    }

    // Jika mode @motion sedang aktif, tambahkan @motion agar backend & AI menangkapnya
    let textToSend = rawTrimmed;
    if (isMotionActive) {
      textToSend = rawTrimmed ? `@motion ${rawTrimmed}` : `@motion`;
    }

    if ((textToSend || attachedMediaList.length > 0) && !isLoading) {
      // KEBUTUHAN 4 & 5: Simpan prompt yang baru dikirim ke local storage dengan completed: false
      // Jika refresh terjadi terlalu cepat, prompt dapat dipulihkan
      try {
        localStorage.setItem('tmpa_recent_sent_prompt', JSON.stringify({
          text: textToSend,
          timestamp: Date.now(),
          completed: false
        }));
        localStorage.removeItem('tmpa_input_prompt_draft');
      } catch {}

      onSend(
        textToSend, 
        attachedMediaList.length > 0 ? attachedMediaList : undefined,
        selectedMotionModel
      );
      setInput('');
      setIsCommandModalOpen(false);
      setIsMcpModalOpen(false);
      setAttachedMediaList([]);
      setIsMotionActive(false);
      setIsMotionModelOpen(false);
      if (textareaRef.current) {
        textareaRef.current.style.height = 'auto';
      }
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    // Keyboard navigation untuk popup MCP (/)
    if (isMcpModalOpen && filteredMcpCommands.length > 0) {
      if (e.key === 'ArrowDown') {
        e.preventDefault();
        setMcpSelectedIndex(prev => (prev + 1) % filteredMcpCommands.length);
        return;
      }
      if (e.key === 'ArrowUp') {
        e.preventDefault();
        setMcpSelectedIndex(prev => (prev - 1 + filteredMcpCommands.length) % filteredMcpCommands.length);
        return;
      }
      if (e.key === 'Tab') {
        e.preventDefault();
        const selectedCmd = filteredMcpCommands[mcpSelectedIndex];
        if (selectedCmd) {
          handleSelectMcpCommand(selectedCmd);
        }
        return;
      }
      if (e.key === 'Enter' && !e.shiftKey) {
        const selectedCmd = filteredMcpCommands[mcpSelectedIndex];
        const parts = input.trim().split(/\s+/);
        if (selectedCmd && (parts.length <= 2 && input.startsWith('/'))) {
          e.preventDefault();
          handleSelectMcpCommand(selectedCmd);
          return;
        }
      }
      if (e.key === 'Escape') {
        e.preventDefault();
        setIsMcpModalOpen(false);
        return;
      }
    }

    // Keyboard navigation untuk trigger command (@)
    if (isCommandModalOpen && filteredCommands.length > 0) {
      if (e.key === 'ArrowDown') {
        e.preventDefault();
        setCommandSelectedIndex(prev => (prev + 1) % filteredCommands.length);
        return;
      }
      if (e.key === 'ArrowUp') {
        e.preventDefault();
        setCommandSelectedIndex(prev => (prev - 1 + filteredCommands.length) % filteredCommands.length);
        return;
      }
      if (e.key === 'Tab') {
        e.preventDefault();
        const selectedCmd = filteredCommands[commandSelectedIndex];
        if (selectedCmd) {
          handleSelectCommand(selectedCmd);
        }
        return;
      }
      if (e.key === 'Enter' && !e.shiftKey) {
        const selectedCmd = filteredCommands[commandSelectedIndex];
        // If user is just selecting command from list (input starts with @ and hasn't provided arguments)
        const parts = input.trim().split(/\s+/);
        if (selectedCmd && (parts.length <= 2 && input.startsWith('@'))) {
          e.preventDefault();
          handleSelectCommand(selectedCmd);
          return;
        }
      }
      if (e.key === 'Escape') {
        e.preventDefault();
        setIsCommandModalOpen(false);
        return;
      }
    }

    const isMobileTouchKeyboard =
      typeof window !== 'undefined' &&
      (Boolean(window.matchMedia?.('(pointer: coarse)')?.matches) ||
        window.innerWidth < 768 ||
        /Android|webOS|iPhone|iPad|iPod|BlackBerry|IEMobile|Opera Mini/i.test(navigator.userAgent || ''));

    if (e.key === 'Enter' && !e.shiftKey) {
      // Pada keyboard HP/mobile, klik tombol panah/Enter harus menambah baris baru, bukan langsung mengirim
      if (isMobileTouchKeyboard) {
        return;
      }
      e.preventDefault();
      handleSubmit(e);
    }
  };

  const activeConnectors = connectors.filter(c => c.isActive);

  return (
    <div className="w-full max-w-3xl mx-auto px-4 sm:px-8 pb-4 sm:pb-6 pt-1 select-none relative">
      {/* Hidden file input untuk format yang diizinkan (Video, Audio, Gambar, PDF, TXT, MD, JSON, YML, YAML, Kode Program) */}
      <input 
        ref={fileInputRef}
        type="file"
        multiple
        accept="video/*,audio/*,.mp4,.mov,.webm,.mkv,.avi,.3gp,.m4v,.mp3,.wav,.m4a,.ogg,.aac,.flac,.opus,.webp,.png,.gif,.jpg,.jpeg,image/webp,image/png,image/gif,image/jpeg,.pdf,application/pdf,.txt,.md,.markdown,.json,.yml,.yaml,.js,.jsx,.ts,.tsx,.py,.ipynb,.html,.css,.scss,.java,.kt,.c,.cpp,.h,.hpp,.cs,.go,.rs,.php,.rb,.sh,.bash,.zsh,.sql,.vue,.svelte,.xml,.toml,.ini,.env,.graphql,.proto,.sol,.dart,.swift,.lua,.r"
        onChange={handleFileChange}
        className="hidden"
      />

      {/* POPUP ROKET TERBANG & BAR PROGRES SAAT EKSTRAKSI VIDEO/AUDIO/PDF */}
      <MediaExtractProgressModal
        isOpen={extractProgress.isOpen}
        progress={extractProgress.progress}
        status={extractProgress.status}
        subStatus={extractProgress.subStatus}
        fileName={extractProgress.fileName}
        audioTimeline={extractProgress.audioTimeline}
        pdfSteps={extractProgress.pdfSteps}
      />

      {/* POPUP DETAIL TIMELINE YES/NO AUDIO & TRANSKRIP WHISPER */}
      <AnimatePresence>
        {timelinePreviewMedia && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4 sm:p-6">
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => setTimelinePreviewMedia(null)}
              className="fixed inset-0 bg-slate-900/70 backdrop-blur-sm"
            />
            <motion.div
              initial={{ opacity: 0, scale: 0.94, y: 14 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.94, y: 14 }}
              className="relative z-10 w-full max-w-lg bg-white border border-slate-200 rounded-3xl p-5 sm:p-6 shadow-2xl text-slate-900 overflow-hidden"
            >
              <div className="flex items-start justify-between gap-3 pb-3 border-b border-slate-100">
                <div className="min-w-0">
                  <h3 className="text-sm sm:text-base font-bold text-slate-900 truncate">
                    {timelinePreviewMedia.name}
                  </h3>
                  <p className="text-[11px] text-slate-500 mt-0.5 font-mono">
                    YES AUDIO: {timelinePreviewMedia.yesAudioCount ?? 0}s · NO AUDIO: {timelinePreviewMedia.noAudioCount ?? 0}s
                    {timelinePreviewMedia.type === 'video' && timelinePreviewMedia.extractedFrames
                      ? ` · ${timelinePreviewMedia.extractedFrames.length} Frame JPG`
                      : ''}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setTimelinePreviewMedia(null)}
                  className="p-1.5 rounded-xl text-slate-400 hover:text-slate-700 hover:bg-slate-100 cursor-pointer shrink-0"
                >
                  <X size={18} />
                </button>
              </div>

              {timelinePreviewMedia.transcriptionText && (
                <div className="mt-3 p-3 rounded-2xl bg-blue-50/70 border border-blue-200">
                  <div className="flex items-center justify-between gap-2 mb-1.5">
                    <span className="text-[11px] font-bold text-blue-800 uppercase tracking-wider">
                      Transkripsi Whisper (whisper-large-v3-turbo)
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        const txt = timelinePreviewMedia.transcriptionText || '';
                        setInput((prev) => (!prev.trim() ? txt : `${prev.trim()}\n\n${txt}`));
                        setTimelinePreviewMedia(null);
                        setActionToast('Transkripsi dimasukkan ke kolom prompt.');
                        setTimeout(() => setActionToast(null), 3000);
                      }}
                      className="text-[11px] font-semibold text-blue-700 hover:text-blue-900 bg-white border border-blue-200 px-2 py-0.5 rounded-lg cursor-pointer"
                    >
                      Masukkan ke Prompt
                    </button>
                  </div>
                  <p className="text-xs text-slate-800 whitespace-pre-wrap max-h-28 overflow-y-auto leading-relaxed">
                    {timelinePreviewMedia.transcriptionText}
                  </p>
                </div>
              )}

              {timelinePreviewMedia.audioTimeline && timelinePreviewMedia.audioTimeline.length > 0 && (
                <div className="mt-3">
                  <div className="text-[11px] font-bold uppercase tracking-wider text-slate-600 mb-1.5">
                    Status Audio Per Detik
                  </div>
                  <div className="max-h-56 overflow-y-auto rounded-2xl border border-slate-200 divide-y divide-slate-100 bg-slate-50/60">
                    {timelinePreviewMedia.audioTimeline.map((pt) => {
                      const isYes = pt.status === 'YES AUDIO';
                      return (
                        <div
                          key={pt.detik}
                          className="flex items-center justify-between px-3 py-1.5 text-xs font-mono tabular-nums"
                        >
                          <span className="text-slate-700">
                            Detik {pt.detik} <span className="text-slate-400">({pt.timestamp})</span>
                          </span>
                          <span
                            className={
                              isYes
                                ? 'inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-emerald-100 text-emerald-800 font-bold text-[10px]'
                                : 'inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-slate-200 text-slate-600 font-semibold text-[10px]'
                            }
                          >
                            {isYes ? <Volume2 size={11} /> : <VolumeX size={11} />}
                            {pt.status}
                          </span>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* POPUP PERINGATAN KUSTOM YANG ELEGAN (ANTI-BROWSER ALERT) */}
      <AnimatePresence>
        {errorModal && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4 sm:p-6">
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => setErrorModal(null)}
              className="fixed inset-0 bg-black/80 backdrop-blur-md"
            />
            
            <motion.div
              initial={{ opacity: 0, scale: 0.92, y: 20 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.92, y: 20 }}
              transition={{ type: "spring", damping: 26, stiffness: 320 }}
              className="relative w-full max-w-md bg-white border border-rose-200 rounded-3xl p-6 shadow-2xl z-10 overflow-hidden text-slate-900"
            >
              <div className="flex items-start gap-4">
                <div className="w-12 h-12 rounded-2xl bg-rose-50 border border-rose-200 flex items-center justify-center text-rose-600 shrink-0">
                  {errorModal.durationInfo ? <Film size={24} /> : <AlertTriangle size={24} />}
                </div>
                <div className="flex-1 min-w-0">
                  <h3 className="text-base sm:text-lg font-bold text-slate-900 tracking-tight">
                    {errorModal.title}
                  </h3>
                  <p className="text-xs sm:text-sm text-slate-600 mt-2 leading-relaxed">
                    {errorModal.message}
                  </p>

                  {errorModal.fileName && (
                    <div className="mt-2.5 px-3 py-1.5 rounded-xl bg-slate-50 border border-slate-200 text-[11px] text-slate-700 font-mono truncate">
                      File: {errorModal.fileName}
                    </div>
                  )}

                  {errorModal.durationInfo && (
                    <div className="mt-3 px-3 py-2 rounded-xl bg-rose-50 border border-rose-200 text-xs text-rose-700 font-mono flex items-center gap-2">
                      <Clock size={14} className="shrink-0 text-rose-600" />
                      <span>{errorModal.durationInfo}</span>
                    </div>
                  )}

                  {errorModal.maxLimitInfo && (
                    <div className="mt-3 px-3 py-2 rounded-xl bg-amber-50 border border-amber-200 text-xs text-amber-800 font-medium">
                      {errorModal.maxLimitInfo}
                    </div>
                  )}
                </div>
              </div>

              <div className="mt-6 flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setErrorModal(null)}
                  className="w-full sm:w-auto px-5 py-2.5 bg-rose-600 hover:bg-rose-700 text-white text-xs sm:text-sm font-semibold rounded-xl transition-all shadow-sm cursor-pointer flex items-center justify-center gap-1.5 active:scale-95"
                >
                  Mengerti & Tutup
                </button>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* POPUP KONFIRMASI REDIRECT KE WEBSITE EKSTERNAL (DOMAIN DETECTION) */}
      <AnimatePresence>
        {domainConfirmTarget && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4 sm:p-6 select-none">
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => setDomainConfirmTarget(null)}
              className="fixed inset-0 bg-slate-950/70 backdrop-blur-sm"
            />
            
            <motion.div
              initial={{ opacity: 0, scale: 0.93, y: 16 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.93, y: 16 }}
              transition={{ type: "spring", damping: 26, stiffness: 330 }}
              className="relative w-full max-w-md bg-white border border-slate-200 rounded-3xl p-6 sm:p-7 shadow-2xl z-10 text-slate-900 overflow-hidden"
            >
              <button
                type="button"
                onClick={() => setDomainConfirmTarget(null)}
                className="absolute top-4 right-4 p-2 rounded-xl text-slate-400 hover:text-slate-700 hover:bg-slate-100 transition-colors cursor-pointer"
                title="Batal"
              >
                <X size={18} />
              </button>

              <div className="flex items-start gap-4 mb-4">
                <div className="w-12 h-12 rounded-2xl bg-blue-50 border border-blue-200 text-blue-600 flex items-center justify-center shrink-0 shadow-xs">
                  <Globe size={24} />
                </div>
                <div className="flex-1 pr-6">
                  <span className="text-[11px] font-bold text-blue-600 uppercase tracking-wider bg-blue-50 border border-blue-200 px-2 py-0.5 rounded-full inline-block mb-1">
                    Tautan Terdeteksi
                  </span>
                  <h3 className="text-base sm:text-lg font-bold text-slate-900 tracking-tight">
                    Kunjungi Website
                  </h3>
                </div>
              </div>

              {/* Exact user request wording: "apakah kamu mau ke website tersebut?" */}
              <p className="text-sm text-slate-700 mb-4 leading-relaxed font-semibold">
                Apakah kamu mau ke website tersebut?
              </p>

              {/* Target Website preview card */}
              <div className="bg-slate-50 border border-slate-200 rounded-2xl p-3.5 mb-6 flex items-center gap-3">
                <div className="w-9 h-9 rounded-xl bg-white border border-slate-200 flex items-center justify-center overflow-hidden shrink-0 shadow-xs">
                  <img 
                    src={`https://www.google.com/s2/favicons?domain=${domainConfirmTarget.domain}&sz=64`} 
                    alt="" 
                    className="w-4 h-4 object-contain"
                    onError={(e) => { (e.target as HTMLElement).style.display = 'none'; }}
                  />
                </div>
                <div className="flex flex-col min-w-0 flex-1">
                  <span className="text-xs font-bold text-slate-900 truncate">
                    {domainConfirmTarget.domain}
                  </span>
                  <span className="text-[11px] text-blue-600 truncate font-mono">
                    {domainConfirmTarget.url}
                  </span>
                </div>
              </div>

              <div className="flex items-center justify-end gap-2.5">
                <button
                  type="button"
                  onClick={() => setDomainConfirmTarget(null)}
                  className="w-1/2 sm:w-auto px-5 py-2.5 bg-white hover:bg-slate-100 text-slate-700 text-xs sm:text-sm font-semibold rounded-xl border border-slate-200 transition-all shadow-xs cursor-pointer active:scale-95 text-center"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={() => {
                    if (typeof window !== 'undefined') {
                      window.open(domainConfirmTarget.url, '_blank', 'noopener,noreferrer');
                    }
                    setDomainConfirmTarget(null);
                  }}
                  className="w-1/2 sm:w-auto px-6 py-2.5 bg-blue-600 hover:bg-blue-700 text-white text-xs sm:text-sm font-bold rounded-xl transition-all shadow-md shadow-blue-500/25 flex items-center justify-center gap-2 cursor-pointer active:scale-95 text-center"
                >
                  <span>Redirect</span>
                  <ExternalLink size={14} />
                </button>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      <div className="relative" ref={popupRef}>
        {/* TRIGGER MCP COMMAND (/) FLOATING AUTOCOMPLETE MODAL */}
        <McpCommandModal
          isOpen={isMcpModalOpen}
          commands={filteredMcpCommands}
          selectedIndex={mcpSelectedIndex}
          onSelectCommand={handleSelectMcpCommand}
          onClose={() => setIsMcpModalOpen(false)}
          query={mcpQuery}
          isCallingEdge={isCallingMcpEdge}
        />

        {/* TRIGGER COMMAND (@) FLOATING AUTOCOMPLETE MODAL */}
        <TriggerCommandModal
          isOpen={isCommandModalOpen}
          commands={filteredCommands}
          selectedIndex={commandSelectedIndex}
          onSelectCommand={handleSelectCommand}
          onDisabledSelect={(cmd) => {
            setActionToast(lang === 'id' ? `Perintah ${cmd.name} dinonaktifkan untuk non-admin (khusus Administrator).` : `Command ${cmd.name} is disabled for non-admin.`);
            setTimeout(() => setActionToast(null), 3500);
            setIsCommandModalOpen(false);
          }}
          onClose={() => setIsCommandModalOpen(false)}
          query={commandQuery}
          isAdmin={isMotionAdmin}
        />

        {/* POPUP GABUNGAN: CONNECT & UPLOAD (SAAT TOMBOL CONNECT DI-KLIK) */}
        <AnimatePresence>
          {isPopupOpen && (
            <motion.div
              ref={popupRef}
              initial={{ opacity: 0, y: 10, scale: 0.95 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: 10, scale: 0.95 }}
              transition={{ duration: 0.15 }}
              className={cn(
                "absolute bottom-full left-0 mb-3 w-72 rounded-2xl shadow-2xl z-20 overflow-hidden flex flex-col backdrop-blur-xl border transition-colors",
                isBlueRilis 
                  ? "bg-[#090f1d]/95 border-blue-500/30 text-slate-100 shadow-[0_8px_32px_rgba(15,23,42,0.9)]" 
                  : isWinter
                    ? "winter-frost-panel border-[#73b4da] text-[#103247] shadow-[0_10px_30px_rgba(75,160,210,0.22)]"
                    : "bg-white border-slate-200 text-slate-900"
              )}
            >
              {/* Opsi 1: Upload File Lengkap (Foto, Video, Audio, Dokumen) */}
              <div className={cn(
                "p-2 border-b",
                isBlueRilis ? "border-blue-500/20 bg-slate-900/60" : isWinter ? "border-[#8cc4e4] bg-[#e0f2fd]/75" : "border-slate-100 bg-slate-50/70"
              )}>
                <button
                  type="button"
                  onClick={() => {
                    setIsPopupOpen(false);
                    handleUploadClick();
                  }}
                  disabled={attachedMediaList.length >= currentMaxFiles || isProcessingMedia}
                  className={cn(
                    "w-full flex items-center justify-between p-2.5 rounded-xl border transition-all text-left group cursor-pointer",
                    attachedMediaList.length >= currentMaxFiles
                      ? (isBlueRilis ? "opacity-50 cursor-not-allowed bg-slate-900/40 border-transparent text-slate-500" : "opacity-50 cursor-not-allowed bg-slate-100 border-transparent text-slate-400")
                      : (isBlueRilis ? "hover:bg-blue-900/40 border-blue-500/30 bg-blue-950/40 text-blue-200" : "hover:bg-blue-50 border-blue-200 bg-blue-50/50")
                  )}
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <div className="w-8 h-8 rounded-xl bg-blue-100 text-blue-600 group-hover:bg-blue-600 group-hover:text-white flex items-center justify-center transition-colors shrink-0 shadow-xs">
                      <Upload size={16} />
                    </div>
                    <div className="min-w-0">
                      <div className={cn(
                        "text-xs font-semibold transition-colors truncate",
                        isBlueRilis ? "text-slate-100 group-hover:text-blue-300" : "text-slate-900 group-hover:text-blue-700"
                      )}>
                        Pilih File dari Perangkat
                      </div>
                      <div className={cn(
                        "text-[10px] truncate",
                        isBlueRilis ? "text-slate-400" : "text-slate-500"
                      )}>
                        Video (maks. 2m), Audio (maks. 3m), PDF, Gambar, Kode
                      </div>
                    </div>
                  </div>
                  <span className={cn(
                    "text-[10px] font-bold border px-1.5 py-0.5 rounded-full shrink-0",
                    isBlueRilis ? "text-cyan-300 bg-cyan-950/60 border-cyan-500/30" : "text-cyan-700 bg-cyan-50 border-cyan-200"
                  )}>
                    File Pilihan
                  </span>
                </button>


                {/* Opsi 1.6: Bluefox Motion (Animasi @motion & Kode Manual) - Khusus Admin */}
                {isMotionAdmin ? (
                  <button
                    type="button"
                    onClick={() => {
                      setIsPopupOpen(false);
                      setIsMotionActive(true);
                      setMotionModeType('prompt');
                      textareaRef.current?.focus();
                    }}
                    className={cn(
                      "w-full mt-1.5 flex items-center justify-between p-2.5 rounded-xl border transition-all text-left group cursor-pointer",
                      isBlueRilis 
                        ? "border-blue-500/30 bg-blue-950/40 hover:bg-blue-900/40" 
                        : "border-blue-200/80 bg-blue-50/50 hover:bg-blue-50"
                    )}
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <div className="w-8 h-8 rounded-xl bg-blue-100 text-blue-600 group-hover:bg-blue-600 group-hover:text-white flex items-center justify-center transition-colors shrink-0 shadow-xs">
                        <Film size={16} />
                      </div>
                      <div className="min-w-0">
                        <div className={cn(
                          "text-xs font-semibold transition-colors truncate",
                          isBlueRilis ? "text-slate-100 group-hover:text-blue-300" : "text-slate-900 group-hover:text-blue-700"
                        )}>
                          Bluefox Motion
                        </div>
                        <div className={cn(
                          "text-[10px] truncate",
                          isBlueRilis ? "text-slate-400" : "text-slate-500"
                        )}>
                          Animasi @motion & Kode Manual
                        </div>
                      </div>
                    </div>
                    <span className="text-[10px] font-bold border px-1.5 py-0.5 rounded-full shrink-0 text-blue-700 bg-blue-50 border-blue-200">
                      Motion
                    </span>
                  </button>
                ) : (
                  <div className="w-full mt-1.5 flex items-center justify-between p-2.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/40 opacity-60 text-left select-none">
                    <div className="flex items-center gap-3 min-w-0">
                      <div className="w-8 h-8 rounded-xl bg-slate-200 dark:bg-slate-700 text-slate-500 flex items-center justify-center shrink-0">
                        <Film size={16} />
                      </div>
                      <div className="min-w-0">
                        <div className="text-xs font-semibold text-slate-600 dark:text-slate-400">
                          Bluefox Motion
                        </div>
                        <div className="text-[10px] text-slate-400">
                          Not available now (Khusus Admin)
                        </div>
                      </div>
                    </div>
                    <span className="text-[10px] font-bold border px-1.5 py-0.5 rounded-full shrink-0 text-amber-700 bg-amber-50 border-amber-200 dark:bg-amber-950 dark:border-amber-800 dark:text-amber-400">
                      Not available now
                    </span>
                  </div>
                )}
              </div>

              {/* Opsi 2: Daftar Konektor Aktif */}
              <div className={cn(
                "px-3 py-2 border-b flex items-center justify-between",
                isBlueRilis ? "bg-slate-900/80 border-blue-500/20" : "bg-slate-50 border-slate-100"
              )}>
                <span className={cn(
                  "text-[11px] font-semibold uppercase tracking-wider",
                  isBlueRilis ? "text-slate-400" : "text-slate-500"
                )}>Konektor Eksternal</span>
                <span className={cn(
                  "text-[10px] font-medium",
                  isBlueRilis ? "text-slate-400" : "text-slate-500"
                )}>{activeConnectors.length} Aktif</span>
              </div>

              <div className={cn(
                "max-h-[160px] overflow-y-auto w-full divide-y",
                isBlueRilis ? "divide-blue-500/10" : "divide-slate-100"
              )}>
                {activeConnectors.length === 0 ? (
                  <div className={cn(
                    "p-4 text-center text-xs",
                    isBlueRilis ? "text-slate-400" : "text-slate-500"
                  )}>
                    Belum ada konektor yang aktif.
                  </div>
                ) : (
                  activeConnectors.map(connector => (
                    <div key={connector.id} className={cn(
                      "flex items-center justify-between px-3 py-2 transition-colors",
                      isBlueRilis ? "hover:bg-slate-800/50" : "hover:bg-slate-50"
                    )}>
                      <div className="flex items-center gap-2 overflow-hidden">
                        <div className={cn(
                          "w-5 h-5 rounded border flex items-center justify-center text-[9px] font-bold shrink-0",
                          isBlueRilis ? "bg-slate-800 border-blue-500/30 text-blue-300" : "bg-slate-100 border-slate-200 text-slate-600"
                        )}>
                          {connector.name.substring(0, 2).toUpperCase()}
                        </div>
                        <span className={cn(
                          "text-xs font-medium truncate",
                          isBlueRilis ? "text-slate-200" : "text-slate-800"
                        )}>{connector.name}</span>
                      </div>
                      <button
                        type="button"
                        onClick={() => onToggleConnector(connector.id)}
                        className={cn(
                          "relative inline-flex h-4 w-7 items-center rounded-full transition-colors shrink-0 cursor-pointer",
                          connector.isActive ? "bg-blue-600" : (isBlueRilis ? "bg-slate-700" : "bg-slate-300")
                        )}
                      >
                        <span
                          className={cn(
                            "inline-block h-3 w-3 transform rounded-full bg-white transition-transform",
                            connector.isActive ? "translate-x-3.5" : "translate-x-0.5"
                          )}
                        />
                      </button>
                    </div>
                  ))
                )}
              </div>

              <button
                type="button"
                onClick={() => {
                  setIsPopupOpen(false);
                  onShowAllConnectors();
                }}
                className={cn(
                  "flex items-center justify-center gap-2 p-2.5 text-xs font-semibold transition-colors border-t cursor-pointer",
                  isBlueRilis 
                    ? "text-slate-300 hover:text-white hover:bg-slate-800/60 border-blue-500/20" 
                    : "text-slate-600 hover:text-slate-900 hover:bg-slate-50 border-slate-100"
                )}
              >
                <MoreHorizontal size={14} />
                Kelola Semua Konektor
              </button>
            </motion.div>
          )}
        </AnimatePresence>

        {/* PREVIEW MEDIA DI ATAS INPUT PROMPT (MAKS 5 FILE - HORIZONTAL SCROLL KE KIRI) */}
        <AnimatePresence>
          {attachedMediaList.length > 0 && (
            <motion.div
              initial={{ opacity: 0, y: 8, scale: 0.96 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: 8, scale: 0.96 }}
              className="mb-2 p-2.5 bg-white border border-slate-200 rounded-2xl shadow-sm overflow-hidden"
            >
              <div className="flex items-center justify-between pb-1.5 px-1 border-b border-slate-100 mb-1.5">
                <div className="flex items-center gap-2">
                  <span className="text-[11px] font-semibold text-slate-800">
                    File Terlampir ({attachedMediaList.length}{hasVideoAttached ? ' • Tanpa Batas Frame Video' : `/${currentMaxFiles}`})
                  </span>
                  {isVisionActive && (
                    <span className="p-1 rounded-full bg-cyan-50 text-cyan-700 border border-cyan-200 flex items-center justify-center shadow-2xs" title="Vision Aktif">
                      <Eye size={12} />
                    </span>
                  )}
                </div>
                {attachedMediaList.length > 1 && (
                  <button
                    type="button"
                    onClick={handleClearAllMedia}
                    className="text-[10px] text-slate-400 hover:text-rose-600 transition-colors cursor-pointer font-medium"
                  >
                    Hapus Semua
                  </button>
                )}
              </div>

              {/* Container Horizontal Scroll ke Kiri */}
              <div className="flex items-center justify-start gap-2 overflow-x-auto py-1 px-0.5 flex-nowrap scroll-smooth scrollbar-thin scrollbar-thumb-slate-200 scrollbar-track-transparent">
                {attachedMediaList.map((item, index) => {
                  const isImg = item.type === 'image';
                  const isVid = item.type === 'video';
                  const isAud = item.type === 'audio';
                  const isDoc = item.type === 'document' || item.type === 'file';

                  return (
                    <div
                      key={index}
                      className="relative group flex items-center gap-2 p-1.5 pr-2 rounded-xl bg-slate-50 border border-slate-200 w-[190px] sm:w-[210px] shrink-0 shadow-xs"
                    >
                      <div className="relative w-9 h-9 rounded-lg overflow-hidden bg-slate-200 shrink-0 border border-slate-200 flex items-center justify-center">
                        {isImg && (
                          <>
                            <img src={item.url} alt="Thumbnail" className="w-full h-full object-cover" />
                            <div className="absolute inset-0 bg-black/20 flex items-center justify-center pointer-events-none">
                              <ImageIcon size={12} className="text-white drop-shadow" />
                            </div>
                          </>
                        )}
                        {isVid && (
                          <>
                            <video src={item.url} className="w-full h-full object-cover" />
                            <div className="absolute inset-0 bg-black/20 flex items-center justify-center pointer-events-none">
                              <VideoIcon size={12} className="text-cyan-300 drop-shadow" />
                            </div>
                          </>
                        )}
                        {isAud && (
                          <div className="w-full h-full bg-blue-100 flex items-center justify-center text-blue-600">
                            <Music size={15} />
                          </div>
                        )}
                        {isDoc && (
                          <div className="w-full h-full bg-amber-100 flex items-center justify-center text-amber-700">
                            <FileText size={15} />
                          </div>
                        )}
                      </div>
                      
                      <div className="flex flex-col min-w-0 flex-1">
                        <span className="text-xs text-slate-800 font-medium truncate">
                          {item.name}
                        </span>
                        <span
                          className={cn(
                            "text-[10px] truncate",
                            isVid || isAud ? "text-emerald-600 font-medium" : "text-slate-500"
                          )}
                        >
                          {item.name.toLowerCase().endsWith('.pdf') && item.pageCount
                            ? `PDF • ${item.pageCount} Halaman`
                            : isVid
                            ? `Video • ${item.duration ? `${Math.round(item.duration)}s` : `${(item.size ? (item.size / 1024).toFixed(0) : 0)} KB`} • ${item.extractedFrames?.length || 0} Frame`
                            : isAud
                            ? `Audio • ${item.duration ? `${Math.round(item.duration)}s` : `${(item.size ? (item.size / 1024).toFixed(0) : 0)} KB`} • Siap`
                            : isDoc && item.textContent
                            ? `${item.name.split('.').pop()?.toUpperCase() || 'Dokumen'} • ${item.textContent.length.toLocaleString()} k`
                            : isImg
                            ? `Gambar • ${(item.size ? (item.size / 1024).toFixed(0) : 0)} KB`
                            : `Berkas • ${(item.size ? (item.size / 1024).toFixed(0) : 0)} KB`
                          }
                        </span>
                        {(isVid || isAud) && item.audioTimeline && item.audioTimeline.length > 0 && (
                          <button
                            type="button"
                            onClick={() => setTimelinePreviewMedia(item)}
                            className="mt-0.5 inline-flex items-center gap-1 text-[10px] font-mono text-blue-600 hover:text-blue-800 truncate text-left cursor-pointer"
                            title="Lihat daftar YES AUDIO / NO AUDIO & Transkrip"
                          >
                            <Volume2 size={10} className="shrink-0" />
                            <span className="truncate">
                              YES {item.yesAudioCount ?? 0}s / NO {item.noAudioCount ?? 0}s
                              {item.transcriptionText ? ' • Transkrip' : ''}
                            </span>
                          </button>
                        )}
                      </div>

                      <button
                        type="button"
                        onClick={() => handleRemoveSingleMedia(index)}
                        className="w-5 h-5 rounded-md bg-white hover:bg-rose-50 hover:text-rose-600 text-slate-400 flex items-center justify-center transition-all cursor-pointer border border-slate-200 hover:border-rose-200 shrink-0 shadow-xs"
                        title="Hapus file ini"
                      >
                        <X size={11} />
                      </button>
                    </div>
                  );
                })}
              </div>
            </motion.div>
          )}
        </AnimatePresence>

        {/* PREVIEW DOMAIN TERDETEKSI (GOOGLE AI SEARCH / AI MODE STYLE) */}
        <AnimatePresence>
          {detectedDomains.length > 0 && (
            <motion.div
              initial={{ opacity: 0, y: 6, scale: 0.98 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: 6, scale: 0.98 }}
              className="mb-2 p-2 bg-gradient-to-r from-blue-50/90 via-slate-50/90 to-cyan-50/90 border border-blue-200/80 rounded-2xl shadow-xs flex items-center justify-between gap-2 overflow-hidden backdrop-blur-sm"
            >
              <div className="flex items-center gap-2 min-w-0 flex-1 overflow-x-auto py-0.5 scrollbar-none">
                {detectedDomains.map((item, idx) => (
                  <button
                    key={idx}
                    type="button"
                    onClick={() => setDomainConfirmTarget(item)}
                    className="flex items-center gap-2 px-3 py-1.5 rounded-xl bg-white hover:bg-blue-50 border border-blue-200 text-slate-800 hover:text-blue-700 transition-all shadow-xs cursor-pointer group active:scale-95 shrink-0"
                    title={`Klik untuk mengunjungi ${item.domain}`}
                  >
                    <div className="w-5 h-5 rounded-md bg-slate-100 flex items-center justify-center overflow-hidden shrink-0 border border-slate-200">
                      <img 
                        src={`https://www.google.com/s2/favicons?domain=${item.domain}&sz=32`} 
                        alt="" 
                        className="w-3.5 h-3.5 object-contain"
                        onError={(e) => { (e.target as HTMLElement).style.display = 'none'; }}
                      />
                      <Globe size={13} className="text-blue-600 hidden group-hover:block" />
                    </div>
                    <span className="text-xs font-semibold tracking-tight truncate max-w-[150px] sm:max-w-[220px]">
                      {item.domain}
                    </span>
                    <span className="text-[10px] text-blue-600 bg-blue-100/70 font-semibold px-1.5 py-0.5 rounded-md hidden sm:inline flex items-center gap-1">
                      Kunjungi Web <ExternalLink size={10} className="inline ml-0.5" />
                    </span>
                  </button>
                ))}
              </div>
              <div className="text-[10px] text-slate-500 font-medium shrink-0 hidden md:block pl-1 pr-1 font-mono">
                Web Terdeteksi
              </div>
            </motion.div>
          )}
        </AnimatePresence>

        {/* BILAH DUA TOMBOL DI ATAS INPUT PROMPT: 'INPUT PROMPT' & 'CODE MANUAL' */}
        <AnimatePresence>
          {isMotionActive && (
            <motion.div
              initial={{ opacity: 0, y: 6, scale: 0.98 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: 6, scale: 0.98 }}
              className="mb-2 p-1.5 sm:p-2 bg-gradient-to-r from-blue-50/95 via-sky-50/90 to-indigo-50/95 border border-blue-200/90 rounded-2xl shadow-xs flex items-center justify-between gap-2 overflow-x-auto select-none"
            >
              {/* Tombol Pilihan: Input Prompt & Code Manual */}
              <div className="flex items-center gap-1.5 shrink-0">
                <button
                  type="button"
                  onClick={() => {
                    setMotionModeType('prompt');
                    textareaRef.current?.focus();
                  }}
                  className={cn(
                    "px-3 py-1.5 text-xs font-semibold rounded-xl flex items-center gap-1.5 transition-all cursor-pointer",
                    motionModeType === 'prompt'
                      ? "bg-blue-600 text-white shadow-xs shadow-blue-600/30"
                      : "bg-white/90 text-slate-700 hover:bg-white border border-slate-200/80"
                  )}
                  title="Gunakan AI Prompt untuk membuat animasi (Ctrl+P)"
                >
                  <Sparkles size={13} className={motionModeType === 'prompt' ? "text-white" : "text-blue-500"} />
                  <span>Input Prompt</span>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setMotionModeType('code');
                    if (onOpenMotionManual) {
                      onOpenMotionManual();
                    }
                  }}
                  className={cn(
                    "px-3 py-1.5 text-xs font-semibold rounded-xl flex items-center gap-1.5 transition-all cursor-pointer",
                    motionModeType === 'code'
                      ? "bg-blue-600 text-white shadow-xs shadow-blue-600/30"
                      : "bg-white/90 text-slate-700 hover:bg-white border border-slate-200/80"
                  )}
                  title="Tempel kode manual dan deteksi otomatis (Ctrl+C)"
                >
                  <Code2 size={13} className={motionModeType === 'code' ? "text-white" : "text-blue-500"} />
                  <span>Code Manual</span>
                </button>
              </div>

              {/* PC Keyboard Shortcut Tips & Tutup */}
              <div className="flex items-center gap-2 shrink-0 pl-1">
                <div className="hidden sm:flex items-center gap-2 text-[10px] text-slate-500 font-medium">
                  <span className="flex items-center gap-1">
                    <kbd className="px-1.5 py-0.5 rounded bg-white border border-slate-200 font-mono text-slate-700 shadow-2xs">Ctrl P</kbd>
                    Prompt
                  </span>
                  <span className="flex items-center gap-1">
                    <kbd className="px-1.5 py-0.5 rounded bg-white border border-slate-200 font-mono text-slate-700 shadow-2xs">Ctrl C</kbd>
                    Code
                  </span>
                  <span className="flex items-center gap-1">
                    <kbd className="px-1.5 py-0.5 rounded bg-white border border-slate-200 font-mono text-slate-700 shadow-2xs">Ctrl X</kbd>
                    Tutup
                  </span>
                </div>

                <button
                  type="button"
                  onClick={() => setIsMotionActive(false)}
                  className="p-1 rounded-lg text-slate-400 hover:text-slate-600 hover:bg-slate-200/60 transition-colors cursor-pointer"
                  title="Tutup @motion (Ctrl+X)"
                >
                  <X size={14} />
                </button>
              </div>
            </motion.div>
          )}
        </AnimatePresence>

        {/* Glow halo biru di bawah kotak input khusus style Blue Rilis */}
        {isBlueRilis && (
          <div className="absolute -bottom-2 inset-x-8 h-5 bg-gradient-to-r from-blue-600/0 via-blue-500/50 to-blue-600/0 blur-lg rounded-full pointer-events-none z-0" />
        )}

        <form 
          ref={inputFormRef}
          onSubmit={handleSubmit}
          onPointerDown={() => iceAnimRef.current?.notifyActivity()}
          onKeyDown={() => iceAnimRef.current?.notifyActivity()}
          className={cn(
            "relative z-10 flex flex-col rounded-2xl transition-all shadow-sm overflow-hidden",
            isBlueRilis 
              ? "backdrop-blur-xl bg-slate-900/65 border border-blue-400/35 text-white shadow-[0_8px_32px_rgba(30,58,138,0.3)] focus-within:border-blue-400 focus-within:ring-2 focus-within:ring-blue-500/30" 
              : isWinter
                ? "winter-frost-card border border-[#73b4da] text-[#103247] shadow-[inset_0_0_20px_rgba(80,170,225,0.25),0_4px_14px_rgba(75,160,210,0.18)] focus-within:border-[#5ea8d4] focus-within:ring-2 focus-within:ring-[#7ab8da]/35"
                : "bg-white border border-slate-300 focus-within:border-blue-600 focus-within:ring-2 focus-within:ring-blue-100"
          )}
        >
          {/* TULISAN @MOTION DI KIRI ATAS INPUT PROMPT DENGAN TANDA SILANG (X) */}
          {isMotionActive && (
            <div className={cn(
              "px-3 pt-2 pb-1.5 flex items-center justify-between border-b select-none rounded-t-2xl",
              isBlueRilis ? "border-blue-500/20 bg-blue-950/40" : isWinter ? "border-[#8cc4e4] bg-[#dff2fc]/80" : "border-blue-100/70 bg-blue-50/50"
            )}>
              <div className="flex items-center gap-2">
                <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-lg bg-blue-600 text-white text-xs font-bold shadow-2xs">
                  <Sparkles size={11} className="text-blue-200" />
                  <span>@motion</span>
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      setIsMotionActive(false);
                    }}
                    className="p-0.5 ml-0.5 rounded-full hover:bg-blue-700 active:bg-blue-800 text-blue-200 hover:text-white transition-colors cursor-pointer"
                    title="Hapus @motion (Ctrl+X)"
                  >
                    <X size={12} />
                  </button>
                </span>
                <span className={cn(
                  "text-[11px] font-medium hidden sm:inline",
                  isBlueRilis ? "text-blue-300" : "text-blue-600"
                )}>
                  {lang === 'id' ? 'Mode Bluefox Motion Aktif' : 'Bluefox Motion Active'}
                </span>
              </div>

              <span className={cn(
                "text-[10px] font-mono",
                isBlueRilis ? "text-slate-400" : "text-slate-400"
              )}>
                {lang === 'id' ? 'Klik tanda silang (X) atau tekan Ctrl+X untuk hapus' : 'Click X or Ctrl+X to remove'}
              </span>
            </div>
          )}

          {/* Toast Notifikasi Konversi File Teks & Format Khusus */}
          <AnimatePresence>
            {actionToast && (
              <motion.div
                initial={{ opacity: 0, y: 6 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -6 }}
                className="mb-2 mx-2 px-3.5 py-2 rounded-xl bg-blue-50/90 dark:bg-blue-950/70 border border-blue-200 dark:border-blue-800 text-blue-700 dark:text-blue-300 text-xs font-medium flex items-center justify-between gap-2 shadow-xs"
              >
                <div className="flex items-center gap-2 min-w-0">
                  <Sparkles size={14} className="text-blue-600 dark:text-blue-400 shrink-0" />
                  <span className="truncate">{actionToast}</span>
                </div>
                <button 
                  type="button" 
                  onClick={() => setActionToast(null)} 
                  className="text-blue-500 hover:text-blue-700 dark:hover:text-blue-200 p-0.5 rounded cursor-pointer shrink-0"
                >
                  <X size={12} />
                </button>
              </motion.div>
            )}
          </AnimatePresence>

          <div ref={inputContentRef} className="relative flex items-end w-full">
            {/* SATU TOMBOL NYATU (IKON LINK / CONNECTOR) - HILANG SAAT REKAM SUARA & TRANSCRIBING */}
            {!isRecording && !isTranscribing && (
              <div className="pl-2 pb-2 sm:pb-3 shrink-0 flex items-center justify-center">
                <button
                  type="button"
                  onClick={() => setIsPopupOpen(!isPopupOpen)}
                  className={cn(
                    "p-2 rounded-xl transition-all shrink-0 h-[38px] w-[38px] flex items-center justify-center cursor-pointer",
                    isBlueRilis
                      ? (isPopupOpen || activeConnectors.length > 0 || attachedMediaList.length > 0
                          ? "text-blue-300 bg-blue-950/80 border border-blue-500/40 shadow-xs"
                          : "text-slate-400 hover:text-white hover:bg-slate-800/60")
                      : isWinter
                        ? (isPopupOpen || activeConnectors.length > 0 || attachedMediaList.length > 0
                            ? "text-[#17577c] bg-[#cfeafa] border border-[#5ea8d4] shadow-xs"
                            : "text-[#285a78] hover:text-[#0f3247] hover:bg-[#d8effb]")
                        : (isPopupOpen || activeConnectors.length > 0 || attachedMediaList.length > 0
                            ? "text-blue-600 bg-blue-50 hover:bg-blue-100 border border-blue-200 shadow-xs"
                            : "text-slate-500 hover:text-slate-900 hover:bg-slate-100")
                  )}
                  title="Konektor & Upload File"
                >
                  {isProcessingMedia && !extractProgress.isOpen ? (
                    <Loader2 className="w-5 h-5 animate-spin text-blue-500" />
                  ) : (
                    <Link2 className="w-5 h-5" />
                  )}
                </button>
              </div>
            )}

            <div className="flex-1 relative min-h-[52px] sm:min-h-[56px] flex items-center">
              <AnimatePresence mode="popLayout">
                {isTranscribing ? (
                  /* 1. STATE LOADING MENUNGGU JAWABAN DARI SUPABASE */
                  <motion.div
                    key="transcribing"
                    initial={{ opacity: 0, y: 5 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: -5 }}
                    className="w-full flex items-center gap-3 px-3 py-3 pr-20 select-none"
                  >
                    <Loader2 className="w-5 h-5 animate-spin text-blue-500 shrink-0" />
                    <div className="flex flex-col min-w-0">
                      <span className={cn(
                        "text-xs sm:text-sm font-semibold truncate animate-pulse",
                        isBlueRilis ? "text-blue-300" : "text-blue-600"
                      )}>
                        {lang === 'id' ? 'Mengubah suara menjadi teks...' : 'Transcribing voice to text...'}
                      </span>
                      <span className="text-[10px] text-slate-400 font-mono truncate">
                        {lang === 'id' ? 'Menunggu jawaban dari Supabase STT...' : 'Waiting for Supabase response...'}
                      </span>
                    </div>
                  </motion.div>
                ) : isRecording ? (
                  /* 2. STATE WAVE MUSIC VISUALIZER KETIKA MEREKAM SUARA */
                  <motion.div
                    key="recording"
                    initial={{ opacity: 0, scale: 0.98 }}
                    animate={{ opacity: 1, scale: 1 }}
                    exit={{ opacity: 0, scale: 0.98 }}
                    className="w-full flex items-center justify-between px-3 py-2 pr-20 sm:pr-24 select-none"
                  >
                    <div className="flex items-center gap-2 min-w-0">
                      <button
                        type="button"
                        onClick={handleCancelVoice}
                        className="p-1 rounded-lg text-slate-400 hover:text-rose-500 hover:bg-rose-50 dark:hover:bg-rose-950/40 transition-colors cursor-pointer shrink-0"
                        title={lang === 'id' ? "Batalkan rekaman" : "Cancel recording"}
                      >
                        <X size={16} />
                      </button>

                      <div className="flex items-center gap-1.5 shrink-0 px-2 py-0.5 rounded-full bg-rose-500/10 border border-rose-500/30 text-rose-500 font-mono text-xs font-bold">
                        <span className="w-2 h-2 rounded-full bg-rose-500 animate-ping" />
                        <span>{formatRecordingTime(recordingDuration)}</span>
                      </div>

                      <span className={cn(
                        "text-xs font-medium truncate hidden md:inline",
                        isBlueRilis ? "text-slate-300" : "text-slate-600"
                      )}>
                        {lang === 'id' ? 'Merekam... Klik tombol Kirim' : 'Listening... Click Send'}
                      </span>
                    </div>

                    {/* Animated Music Waveform Equalizer - Gerak Hanya Pas Ada Suara, Diam Saat Sunyi */}
                    <div className="flex items-center gap-1 sm:gap-1.5 h-8 shrink-0 px-1 sm:px-2">
                      {[0.5, 0.95, 0.7, 1.0, 0.65, 0.85, 0.6, 0.75].map((multiplier, i) => {
                        const isSpeaking = audioLevel > 0.04;
                        const dynamicHeight = isSpeaking
                          ? `${Math.min(100, Math.max(22, Math.round(audioLevel * 100 * multiplier)))}%`
                          : '14%';

                        return (
                          <motion.div
                            key={i}
                            className={cn(
                              "w-1 sm:w-1.5 rounded-full transition-all duration-75",
                              isSpeaking 
                                ? "bg-gradient-to-t from-blue-600 via-sky-400 to-indigo-500 shadow-[0_0_8px_rgba(59,130,246,0.6)]" 
                                : "bg-slate-300 dark:bg-slate-700 opacity-60"
                            )}
                            animate={{ height: dynamicHeight }}
                            transition={{
                              duration: isSpeaking ? 0.08 : 0.25,
                              ease: 'easeOut'
                            }}
                          />
                        );
                      })}
                    </div>
                  </motion.div>
                ) : (
                  /* 3. STATE NORMAL: TEXTAREA INPUT PROMPT */
                  <motion.textarea
                    key="textarea"
                    initial={{ opacity: 0, y: -10 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: -10 }}
                    ref={textareaRef}
                    value={input}
                    onChange={(e) => handleInputChange(e.target.value)}
                    onFocus={() => iceAnimRef.current?.notifyActivity()}
                    onKeyDown={handleKeyDown}
                    enterKeyHint="enter"
                    placeholder={
                      disabled 
                        ? (lang === 'id' ? "Kuota penuh, silakan reset kuota." : "Usage limit reached, please reset.") 
                        : isMotionActive
                          ? (lang === 'id' ? "Ketik prompt animasi AI (misal: buatkan animasi lingkaran membesar dan mengecil)..." : "Type motion prompt for AI...")
                          : attachedMediaList.length > 0 
                            ? (lang === 'id' ? `Ketik pertanyaan tentang ${attachedMediaList.length} file terlampir ini...` : `Ask about these ${attachedMediaList.length} attached files...`)
                            : t.inputPlaceholder
                    }
                    className={cn(
                      "w-full max-h-[150px] sm:max-h-[200px] bg-transparent resize-none px-2 py-3.5 sm:py-4 focus:outline-none focus:ring-0 border-none m-0 text-[15px] sm:text-base leading-relaxed overflow-y-auto",
                      showMotionModelPicker
                        ? (canShowBluefoxLive ? "pr-52 sm:pr-64" : "pr-44 sm:pr-56")
                        : (canShowBluefoxLive ? "pr-28 sm:pr-32" : "pr-20 sm:pr-24"),
                      isBlueRilis ? "text-white placeholder:text-slate-400/80" : isWinter ? "text-[#103247] placeholder:text-[#5b8fad]" : "text-slate-800 placeholder:text-slate-400"
                    )}
                    rows={1}
                    disabled={isLoading || disabled}
                  />
                )}
              </AnimatePresence>
            </div>

          <div className="absolute right-2 bottom-2 sm:right-3 sm:bottom-3 flex items-center justify-center gap-1.5 z-20">
            {isTranscribing ? (
              /* SAAT TRANSCRIBING: INDIKATOR LOADING */
              <button
                type="button"
                disabled
                className={cn(
                  "flex items-center justify-center w-8 h-8 sm:w-9 sm:h-9 rounded-xl outline-none transition-colors cursor-not-allowed",
                  isBlueRilis ? "bg-blue-600/30 text-blue-300 border border-blue-500/40" : "bg-blue-50 text-blue-600 border border-blue-200"
                )}
                title={lang === 'id' ? "Sedang mentranskripsi suara..." : "Transcribing voice..."}
              >
                <Loader2 className="w-4 h-4 sm:w-[18px] sm:h-[18px] animate-spin text-blue-500" />
              </button>
            ) : isRecording ? (
              /* SAAT MEREKAM: TOMBOL VOICE BERUBAH MENJADI TOMBOL SEND */
              <button
                type="button"
                onClick={handleSendVoice}
                className={cn(
                  "flex items-center justify-center w-8 h-8 sm:w-9 sm:h-9 rounded-xl outline-none transition-all cursor-pointer shadow-md active:scale-95",
                  isBlueRilis
                    ? "bg-gradient-to-r from-blue-600 to-indigo-600 hover:from-blue-500 hover:to-indigo-500 text-white shadow-blue-600/40 border border-blue-400/40"
                    : "bg-gradient-to-r from-blue-600 to-blue-700 hover:from-blue-500 hover:to-blue-600 text-white shadow-blue-600/30"
                )}
                title={lang === 'id' ? "Kirim suara untuk ditranskripsi ke teks" : "Send voice to transcribe into text"}
              >
                <Send className="w-4 h-4 sm:w-[18px] sm:h-[18px]" />
              </button>
            ) : (
              /* SAAT NORMAL: TOMBOL MIKROFON & BLUEFOX LIVE */
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={handleStartVoice}
                  disabled={isLoading || disabled}
                  className={cn(
                    "flex items-center justify-center w-8 h-8 sm:w-9 sm:h-9 rounded-xl outline-none transition-colors",
                    (isLoading || disabled) 
                      ? (isBlueRilis ? "bg-slate-800/40 text-slate-600 cursor-not-allowed" : "bg-slate-100 text-slate-400 cursor-not-allowed") 
                      : (isBlueRilis
                          ? "bg-slate-800/60 backdrop-blur-md border border-blue-400/20 text-slate-300 hover:text-white hover:bg-slate-700/60 cursor-pointer"
                          : isWinter
                            ? "bg-[#dff2fc] border border-[#8cc4e4] text-[#17577c] hover:text-[#0f3247] hover:bg-[#cde8fa] cursor-pointer"
                            : "bg-slate-100 text-slate-600 hover:text-slate-900 cursor-pointer hover:bg-slate-200")
                  )}
                  title={lang === 'id' ? "Bicara (Input Suara)" : "Voice input"}
                >
                  <Mic className="w-4 h-4 sm:w-[18px] sm:h-[18px]" />
                </button>

                {canShowBluefoxLive && (
                  <button
                    type="button"
                    onClick={onOpenBluefoxLive}
                    disabled={isLoading || disabled}
                    className={cn(
                      "flex items-center justify-center w-8 h-8 sm:w-9 sm:h-9 rounded-xl outline-none transition-all",
                      (isLoading || disabled)
                        ? (isBlueRilis ? "bg-slate-800/40 text-slate-600 cursor-not-allowed" : "bg-slate-100 text-slate-400 cursor-not-allowed")
                        : (isBlueRilis
                            ? "bg-white/95 hover:bg-white text-black border border-white/40 cursor-pointer shadow-xs"
                            : isWinter
                              ? "bg-[#17577c] hover:bg-[#124868] text-white border border-[#5ea8d4] cursor-pointer shadow-2xs"
                              : "bg-slate-100 hover:bg-slate-200 text-black border border-slate-200/80 cursor-pointer shadow-2xs")
                    )}
                    title={lang === 'id' ? "Bluefox Live (Percakapan Suara Real-Time)" : "Bluefox Live (Real-Time Voice)"}
                    aria-label="Buka Bluefox Live"
                  >
                    <AudioLines className={cn("w-4 h-4 sm:w-[18px] sm:h-[18px]", isWinter ? "text-white" : "text-black")} />
                  </button>
                )}
              </div>
            )}

            {/* Tombol Pilihan Model AI Motion: HANYA MUNCUL KETIKA USER KETIK @motion ATAU MODE @motion AKTIF */}
            {showMotionModelPicker && (
              <div className="relative" ref={motionModelDropdownRef}>
                <button
                  type="button"
                  onClick={() => setIsMotionModelOpen(prev => !prev)}
                  className={cn(
                    "h-8 sm:h-9 px-2 sm:px-2.5 rounded-xl flex items-center gap-1 sm:gap-1.5 text-xs font-semibold transition-all cursor-pointer border shadow-2xs active:scale-95 shrink-0 select-none",
                    isBlueRilis 
                      ? "bg-blue-600/30 hover:bg-blue-600/40 border-blue-400/50 text-blue-200 shadow-[0_0_12px_rgba(59,130,246,0.3)]" 
                      : "bg-blue-50 hover:bg-blue-100 border-blue-300 text-blue-700 shadow-xs"
                  )}
                  title={lang === 'id' ? "Pilihan Model AI Motion (9 Model)" : "Select Motion AI Model (9 Models)"}
                >
                  <Cpu size={13} className="text-blue-500 shrink-0" />
                  <span className="truncate max-w-[65px] sm:max-w-[100px] font-medium text-[11px] sm:text-xs">
                    {formatMotionModelName(selectedMotionModel)}
                  </span>
                  <ChevronDown size={12} className={cn("text-slate-400 shrink-0 transition-transform duration-200", isMotionModelOpen && "rotate-180 text-blue-500")} />
                </button>

                {/* Popover Dropdown 9 Model AI: Mengambang di atas input prompt tanpa terpotong */}
                <AnimatePresence>
                  {isMotionModelOpen && (
                    <motion.div
                      initial={{ opacity: 0, y: 10, scale: 0.95 }}
                      animate={{ opacity: 1, y: 0, scale: 1 }}
                      exit={{ opacity: 0, y: 10, scale: 0.95 }}
                      transition={{ duration: 0.15 }}
                      className={cn(
                        "absolute right-0 bottom-full mb-3 w-60 sm:w-68 p-2 rounded-2xl shadow-2xl border z-50 overflow-hidden",
                        isBlueRilis
                          ? "bg-[#090f1d] border-blue-500/40 text-slate-100 shadow-[0_12px_40px_rgba(15,23,42,0.95)] ring-1 ring-blue-500/30"
                          : "bg-white border-slate-200 text-slate-900 shadow-[0_12px_40px_rgba(0,0,0,0.18)] ring-1 ring-slate-900/5"
                      )}
                    >
                      <div className="px-2 py-1.5 text-[11px] font-bold uppercase tracking-wider text-slate-400 border-b border-slate-200/60 dark:border-slate-800/60 mb-1.5 flex items-center justify-between">
                        <span className="flex items-center gap-1.5 text-blue-600 dark:text-blue-400">
                          <Sparkles size={12} className="text-blue-500" />
                          Model AI Motion
                        </span>
                        <span className="text-[10px] text-blue-600 dark:text-blue-400 font-mono font-bold bg-blue-50 dark:bg-blue-950/70 px-1.5 py-0.5 rounded-md border border-blue-200/50 dark:border-blue-800/50">9 Model</span>
                      </div>
                      <div className="max-h-60 overflow-y-auto space-y-1 pr-0.5 scrollbar-thin">
                        {MOTION_MODELS.map((item, idx) => (
                          <button
                            key={item.id}
                            type="button"
                            disabled={Boolean(item.locked)}
                            onClick={() => !item.locked && handleSelectMotionModel(item.id)}
                            className={cn(
                              "w-full text-left px-2.5 py-2 rounded-xl text-xs font-semibold flex items-center justify-between transition-colors",
                              item.locked
                                ? "opacity-50 cursor-not-allowed text-slate-400"
                                : selectedMotionModel === item.id
                                ? "bg-blue-600 text-white shadow-2xs cursor-pointer"
                                : isBlueRilis
                                ? "hover:bg-slate-800/80 text-slate-200 cursor-pointer"
                                : "hover:bg-slate-100 text-slate-700 cursor-pointer"
                            )}
                          >
                            <div className="flex items-center gap-2 min-w-0">
                              <span className="text-[10px] opacity-60 font-mono w-4">{idx + 1}.</span>
                              <span className="truncate">{item.name}</span>
                            </div>
                            {item.locked ? (
                              <Lock size={13} className="text-slate-400 shrink-0 ml-1" />
                            ) : selectedMotionModel === item.id ? (
                              <Check size={14} className="stroke-[2.5] text-white shrink-0 ml-1" />
                            ) : null}
                          </button>
                        ))}
                      </div>
                    </motion.div>
                  )}
                </AnimatePresence>
              </div>
            )}

            {isLoading ? (
              <button
                type="button"
                onClick={onStop}
                className={cn(
                  "flex items-center justify-center w-8 h-8 sm:w-9 sm:h-9 rounded-xl outline-none transition-colors cursor-pointer",
                  isBlueRilis 
                    ? "bg-slate-800/70 text-slate-300 hover:text-white hover:bg-slate-700/70 border border-blue-400/20" 
                    : "bg-slate-100 text-slate-600 hover:text-slate-900 hover:bg-slate-200"
                )}
                title="Hentikan respons"
              >
                <Square className="w-4 h-4 sm:w-5 sm:h-5 fill-current" />
              </button>
            ) : !isRecording && !isTranscribing ? (
              <button
                type="submit"
                disabled={(!input.trim() && attachedMediaList.length === 0) || disabled}
                className={cn(
                  "flex items-center justify-center w-8 h-8 sm:w-9 sm:h-9 rounded-xl outline-none transition-all",
                  (input.trim() || attachedMediaList.length > 0) && !disabled
                    ? (isBlueRilis 
                        ? "backdrop-blur-md bg-blue-600/70 hover:bg-blue-500/80 text-white border border-blue-400/40 shadow-[0_0_15px_rgba(59,130,246,0.45)] cursor-pointer" 
                        : "bg-blue-600 text-white hover:bg-blue-700 cursor-pointer shadow-sm shadow-blue-600/20")
                    : (isBlueRilis 
                        ? "bg-slate-800/40 backdrop-blur-md border border-slate-700/40 text-slate-500 cursor-not-allowed" 
                        : "bg-slate-100 text-slate-400 cursor-not-allowed")
                )}
              >
                <Send className="w-4 h-4 sm:w-[18px] sm:h-[18px]" />
              </button>
            ) : null}
          </div>
        </div>

        {/* Garis aksen biru di dasar kotak input pada mode Blue Rilis */}
        {isBlueRilis && (
          <div className="absolute bottom-0 inset-x-6 h-[1.5px] bg-gradient-to-r from-transparent via-blue-500/80 to-transparent blur-[0.5px] pointer-events-none" />
        )}

        {/* Animasi es & musim dingin saat input prompt tidak disentuh selama 5 detik */}
        <ChatInputIceAnimation
          ref={iceAnimRef}
          containerRef={inputFormRef}
          contentRef={inputContentRef}
          paused={
            isLoading ||
            isRecording ||
            isTranscribing ||
            isPopupOpen ||
            isCommandModalOpen ||
            isMcpModalOpen ||
            isMotionModelOpen ||
            isProcessingMedia ||
            extractProgress.isOpen ||
            Boolean(disabled)
          }
          idleDelayMs={5000}
          isBlueRilis={isBlueRilis}
        />
      </form>
      </div>
      <div className="text-center mt-2 text-xs text-slate-400 font-medium">
        Bluefox dapat membuat kesalahan. Pertimbangkan untuk memverifikasi informasi penting.
      </div>
    </div>
  );
}
