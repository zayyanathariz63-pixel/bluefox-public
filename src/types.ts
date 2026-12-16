export interface ExtractedFrameData {
  detik: number;
  page?: number;
  timestamp: string;
  nama_file_gambar: string;
  ukuran_kb: number;
  dataUrl: string;
}

export interface AudioSecondStatus {
  detik: number;
  timestamp: string;
  status: 'YES AUDIO' | 'NO AUDIO';
  status_audio_point: string;
  rms_level: number;
}

export interface MediaAttachment {
  id?: string;
  url: string;
  type: 'image' | 'video' | 'audio' | 'document' | 'file';
  name: string;
  size?: number;
  sizeKb?: number;
  mediaType?: 'image' | 'video' | 'pdf' | 'audio';
  pdfName?: string;
  pdfText?: string;
  pageNumber?: number;
  duration?: number;
  textContent?: string;
  pageCount?: number;
  extractedFrames?: ExtractedFrameData[];
  audioTimeline?: AudioSecondStatus[];
  yesAudioCount?: number;
  noAudioCount?: number;
  transcriptionText?: string;
  transcriptionStatus?: 'idle' | 'transcribing' | 'done' | 'skipped' | 'error';
  transcriptionError?: string;
  audioPayloadJson?: Record<string, any>;
  imagesPayloadJson?: Record<string, any>;
  promptPayloadJson?: Record<string, any>;
  zipFileName?: string;
  zipBlob?: Blob;
  zipBase64?: string;
  zipDataUrl?: string;
  zipSize?: number;
  storageBucket?: string;
  storageFilePath?: string;
  uploadStatus?: 'uploading' | 'uploaded' | 'error';
  uploadError?: string;
}

export interface SearchSource {
  id: string;
  title: string;
  url: string;
  snippet: string;
}

export interface Message {
  id: string;
  role: 'user' | 'model';
  text: string;
  media?: MediaAttachment | MediaAttachment[];
  has_sources?: boolean;
  search_engine_used?: 'tavily' | 'duckduckgo' | string;
  sources?: SearchSource[];
  thinking?: string;
  isThinking?: boolean;
  reasoningEffort?: 'none' | 'low' | 'medium' | 'high' | 'max' | 'auto';
  motionCode?: string;
  isManualMotion?: boolean;
  isGeneratingImage?: boolean;
  generatedImagePrompt?: string;
  generatedImageUrl?: string;
  generatedImageUrls?: string[];
  scriptGate?: {
    originalPrompt: string;
    motionModelOverride?: string;
    media?: MediaAttachment | MediaAttachment[];
    resolved?: boolean;
  };
}

export interface Connector {
  id: string;
  name: string;
  description: string;
  isActive: boolean;
  isConfigured: boolean;
  apiKey?: string;
}

export interface ChatSession {
  id: string;
  title: string;
  messages: Message[];
  updatedAt: number;
  model: string;
  isPinned?: boolean;
}

export type Language = 'id' | 'en';



