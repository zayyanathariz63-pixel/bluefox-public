import React, { useState, useRef, useMemo } from 'react';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import remarkBreaks from 'remark-breaks';
import { 
  Pencil, Power, Copy, Check, Globe, Zap, Maximize2, 
  Music, FileText, RotateCcw, AlertTriangle, Lightbulb, 
  HelpCircle, ShieldAlert, Sparkles, Play, Code, ExternalLink, Film, Download,
  ChevronDown, ChevronUp
} from 'lucide-react';
import { Message, MediaAttachment } from '../types';
import { cn } from '../lib/utils';
import { motion } from 'motion/react';
import { SourcesBottomSheet } from './SourcesBottomSheet';
import { useLanguage } from '../lib/i18n';
import { ThinkingBlock } from './ThinkingBlock';
import { parseThinking } from '../lib/reasoning';
import { parseAiResponse, sanitizeMotionHtml } from '../lib/motion';
import { MotionDownloadModal } from './MotionDownloadModal';
import { ImageGenerationCard } from './ImageGenerationCard';
import { SCRIPT_PAKAI_AI_URL } from '../lib/scriptGate';

interface ChatMessageProps {
  message: Message;
  isAdminBadge?: boolean;
  isWinter?: boolean;
  onEdit?: (id: string, newText: string) => void;
  onRetry?: (id: string) => void;
  onStop?: () => void;
  onOpenMediaScreen?: (media: MediaAttachment) => void;
  onOpenMotionPanel?: (code: string) => void;
  onProceedScriptInBluefox?: (messageId: string) => void;
}

/**
 * Ekstraktor teks bersih untuk tombol salin:
 * - Menghilangkan blok <think>...</think>
 * - Menghilangkan tag HTML
 * - Menghilangkan tanda markdown backticks ``` / ` dan simbol header ###
 * - Mempertahankan SEMUA teks, angka, tanda baca, dan emoji
 */
export function extractCleanText(markdownText: string): string {
  if (!markdownText) return '';
  // 1. Hilangkan blok penalaran <think>...</think>
  let text = markdownText.replace(/<think>[\s\S]*?<\/think>/gi, '');
  // 1b. Hilangkan blok kode animasi [BLUEFOX_MOTION]...[/BLUEFOX_MOTION]
  text = text.replace(/\[BLUEFOX_MOTION\][\s\S]*?\[\/BLUEFOX_MOTION\]/gi, '');
  // 2. Hilangkan tag HTML
  text = text.replace(/<[^>]+>/g, '');
  // 3. Hilangkan markdown image tags ![alt](url)
  text = text.replace(/!\[.*?\]\(.*?\)/g, '');
  // 4. Ubah markdown link [teks](url) menjadi teks
  text = text.replace(/\[([^\]]+)\]\([^)]+\)/g, '$1');
  // 5. Bersihkan pembungkus codeblock ```lang ... ``` tapi pertahankan teks kodenya
  text = text.replace(/```[a-zA-Z0-9_-]*\n([\s\S]*?)```/g, '$1');
  text = text.replace(/```([\s\S]*?)```/g, '$1');
  text = text.replace(/`([^`]+)`/g, '$1');
  // 6. Hilangkan baris separator tabel Markdown (|---|---|)
  text = text.replace(/^\s*\|?[-:\s|]+\|?\s*$/gm, '');
  // 7. Bersihkan tanda pipa | pada tabel markdown tapi pertahankan teksnya
  text = text.replace(/^\|/gm, '').replace(/\|$/gm, '').replace(/\|/g, ' ');
  // 8. Hilangkan garis horizontal markdown (---, ***, ___)
  text = text.replace(/^[\t ]*[-*_]{3,}[\t ]*$/gm, '');
  // 9. Hilangkan penanda header markdown (#, ##, ###, dst)
  text = text.replace(/^#{1,6}\s+/gm, '');
  // 10. Hilangkan penanda bold, italic, strikethrough (**teks**, *teks*, __teks__, _teks_, ~~teks~~)
  text = text.replace(/(\*\*|__)(.*?)\1/g, '$2');
  text = text.replace(/(\*|_)(.*?)\1/g, '$2');
  text = text.replace(/~~(.*?)~~/g, '$1');
  // 11. Hilangkan penanda blockquote (>)
  text = text.replace(/^>\s*/gm, '');
  // 12. Hilangkan penanda bullet list (* , - , + ) di awal baris
  text = text.replace(/^[\t ]*[-*+]\s+/gm, '');
  // 13. Normalisasi spasi dan baris kosong berlebih
  text = text.replace(/\r\n/g, '\n').replace(/\n{3,}/g, '\n\n').trim();
  return text;
}

const CodeBlock = ({ className, children, ...props }: any) => {
  const match = /language-(\w+)/.exec(className || '');
  const [copied, setCopied] = useState(false);
  const isInline = !match && !String(children).includes('\n');

  if (!isInline) {
    const codeString = String(children).replace(/\n$/, '');
    const language = match ? match[1] : 'text';
    
    const handleCopy = () => {
      navigator.clipboard.writeText(codeString);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    };
    
    return (
      <div className="relative group rounded-xl overflow-hidden my-3 border border-slate-700 bg-[#0f172a] shadow-md max-w-full">
         <div className="flex items-center justify-between px-3.5 py-1.5 bg-[#1e293b] text-xs text-slate-300 border-b border-slate-700 select-none">
           <span className="font-mono lowercase text-slate-400">{language}</span>
           <button 
             onClick={handleCopy} 
             className="flex items-center gap-1.5 hover:text-white transition-all bg-slate-800/90 hover:bg-slate-700 px-2 py-0.5 rounded text-slate-300 cursor-pointer text-[11px]"
           >
              {copied ? (
                <>
                  <Check size={12} className="text-emerald-400" />
                  <span className="text-emerald-400 font-medium">Copied!</span>
                </>
              ) : (
                <>
                  <Copy size={12} />
                  <span>Copy</span>
                </>
              )}
           </button>
         </div>
         <div className="overflow-x-auto p-3 text-[13px] sm:text-sm text-slate-100 font-mono">
            <code className={className} {...props}>{children}</code>
         </div>
      </div>
    );
  }
  
  return <code className={cn("bg-slate-100 dark:bg-slate-800 text-blue-600 dark:text-blue-400 px-1.5 py-0.5 rounded text-[0.9em] font-mono border border-slate-200 dark:border-slate-700", className)} {...props}>{children}</code>;
};

// Custom Blockquote dengan Ikon Lucide (Bukan emoji)
const CustomBlockquote = ({ children, ...props }: any) => {
  return (
    <div className="my-3 p-3.5 rounded-r-xl rounded-l-md bg-blue-50/80 dark:bg-blue-950/40 border-l-4 border-blue-500 border-t border-r border-b border-blue-100/80 dark:border-blue-900/40 shadow-2xs flex items-start gap-2.5 text-slate-800 dark:text-slate-200 leading-relaxed text-[14px]">
      <div className="p-1 rounded-md bg-blue-100 dark:bg-blue-900 text-blue-600 dark:text-blue-300 shrink-0 mt-0.5">
        <Lightbulb size={14} className="fill-blue-500/20" />
      </div>
      <div className="flex-1 [&>p]:m-0 font-medium text-slate-800 dark:text-slate-200">
        {children}
      </div>
    </div>
  );
};

export function ChatMessage({ 
  message, 
  isAdminBadge = false,
  isWinter = false,
  onEdit, 
  onRetry, 
  onStop, 
  onOpenMediaScreen,
  onOpenMotionPanel,
  onProceedScriptInBluefox
}: ChatMessageProps) {
  const { lang, t } = useLanguage();
  const isId = lang === 'id';
  const isUser = message.role === 'user';
  const [isEditing, setIsEditing] = useState(false);
  const [editValue, setEditValue] = useState(message.text);
  const [showSourcesModal, setShowSourcesModal] = useState(false);
  const [copiedMessage, setCopiedMessage] = useState(false);

  // User message show more state
  const [isUserExpanded, setIsUserExpanded] = useState(false);

  const mediaList = useMemo(() => {
    if (!message.media) return [];
    return Array.isArray(message.media) ? message.media : [message.media];
  }, [message.media]);

  const isRenderableImage = (m: MediaAttachment) => {
    if (!m.url || !m.url.trim()) return false;
    return (
      m.type === 'image' ||
      m.url.startsWith('data:image/') ||
      /^https?:\/\/.+\.(png|jpe?g|webp|gif|bmp|avif)(\?.*)?$/i.test(m.url)
    );
  };

  const imageMediaList = useMemo(() => {
    return mediaList.filter(isRenderableImage);
  }, [mediaList]);

  const nonImageMediaList = useMemo(() => {
    return mediaList.filter(m => !isRenderableImage(m));
  }, [mediaList]);

  const isLongUserMessage = isUser && (
    message.text.length > 320 || 
    message.text.split('\n').length > 7 ||
    message.text.includes('```') ||
    message.text.includes('---')
  );

  // Motion states
  const [motionIframeKey, setMotionIframeKey] = useState(1);
  const [showMotionCode, setShowMotionCode] = useState(false);
  const [copiedMotionCode, setCopiedMotionCode] = useState(false);
  const [isDownloadModalOpen, setIsDownloadModalOpen] = useState(false);
  const chatIframeRef = useRef<HTMLIFrameElement>(null);

  const hasWebSources = !isUser && Boolean(message.sources && message.sources.length > 0);
  const isTavily = message.search_engine_used === 'tavily';

  const { thinking, content, isThinkingComplete } = parseThinking(message.text, message.thinking);

  // Parse [BLUEFOX_MOTION] if present or stored in message.motionCode
  const rawTextForMotion = message.motionCode
    ? `[BLUEFOX_MOTION]${message.motionCode}[/BLUEFOX_MOTION]\n\n${content || message.text || ''}`
    : (content || message.text || '');

  const motionResult = parseAiResponse(rawTextForMotion);
  const hasMotion = motionResult.hasMotionCode && Boolean(motionResult.codeToRender);
  const motionCodeToRender = motionResult.codeToRender || message.motionCode || null;
  const displayContent = hasMotion ? motionResult.chatMessage : content;

  const handleCopyMotionCode = (e: React.MouseEvent) => {
    e.stopPropagation();
    if (!motionCodeToRender) return;
    navigator.clipboard.writeText(motionCodeToRender);
    setCopiedMotionCode(true);
    setTimeout(() => setCopiedMotionCode(false), 2000);
  };

  // Perbaikan Tombol Copy: Hanya menyalin teks bersih dan tanda baca (tanpa elemen/markdown artifacts)
  const handleCopyCleanMessage = () => {
    const raw = isUser ? message.text : (content || message.text || '');
    const cleanText = extractCleanText(raw);
    if (!cleanText) return;

    navigator.clipboard.writeText(cleanText);
    setCopiedMessage(true);
    setTimeout(() => setCopiedMessage(false), 2000);
  };

  const handleSave = () => {
    if (editValue.trim() !== '' && onEdit) {
      onEdit(message.id, editValue);
      setIsEditing(false);
    }
  };

  const handleCancel = () => {
    setEditValue(message.text);
    setIsEditing(false);
  };

  // Cek apakah pesan adalah kartu error sistem
  const isErrorMessage = !isUser && (
    message.text.includes('Kendala Pemrosesan') ||
    message.text.includes('Server Processing Issue') ||
    message.text.includes('Pesan Belum Dapat Diproses') ||
    message.text.includes('Request Could Not Be Processed') ||
    message.text.includes('Koneksi Terganggu') ||
    message.text.includes('Connection Interrupted') ||
    message.text.includes('Waktu Tunggu Habis') ||
    message.text.includes('Request Timed Out') ||
    message.text.includes('HTTP 405') ||
    message.text.includes('HTTP 404') ||
    message.text.includes('HTTP 400') ||
    message.text.includes('HTTP 429') ||
    message.text.includes('HTTP 500') ||
    message.text.includes('Status HTTP') ||
    message.text.includes('HTTP Status') ||
    message.text.includes('### Permintaan') ||
    message.text.includes('### Endpoint') ||
    message.text.includes('### Metode') ||
    message.text.includes('### Waktu Tunggu') ||
    message.text.includes('### Kendala') ||
    message.text.includes('### Detail Error') ||
    message.text.includes('### ⚠️')
  );

  return (
    <motion.div 
      initial={{ opacity: 0, y: 6 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.2 }}
      className={cn(
        "w-full transition-colors flex",
        isWinter ? "relative z-[6] py-2 px-3 sm:px-6" : "py-3 sm:py-4 px-4 sm:px-8",
        // KEBUTUHAN 5: User di KANAN (justify-end), AI di KIRI (justify-start)
        isUser ? "justify-end" : "justify-start"
      )}
    >
      <div className={cn(
        "flex flex-col relative",
        // User bubble max-w 85% di kanan; AI bubble max-w 95% di kiri
        isUser
          ? isWinter
            ? "items-end max-w-[88%] sm:max-w-[78%] ml-10 sm:ml-14"
            : "items-end max-w-[92%] sm:max-w-[80%]"
          : "items-start max-w-[95%] sm:max-w-[85%]"
      )}>
        {/* Lampiran Media User jika ada */}
        {mediaList.length > 0 && (
          <div className={cn(
            "mb-2.5 flex flex-col gap-2 max-w-full",
            isUser ? "items-end" : "items-start"
          )}>
            {/* 1. GALERI GRID UNTUK MULTI-GAMBAR / FRAME MEDIA_URL */}
            {imageMediaList.length > 1 ? (
              <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-2.5 shadow-sm max-w-full sm:max-w-[540px]">
                <div className="flex items-center justify-between gap-2 px-1 pb-2 text-[11px] font-semibold text-slate-600 dark:text-slate-300">
                  <span>{isId ? `Media (${imageMediaList.length} gambar)` : `Media (${imageMediaList.length} images)`}</span>
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-2">
                  {imageMediaList.map((imgItem, imgIdx) => (
                    <button
                      key={imgItem.id || `${imgItem.url}_${imgIdx}`}
                      type="button"
                      onClick={() => onOpenMediaScreen && onOpenMediaScreen(imgItem)}
                      className="group relative rounded-xl overflow-hidden border border-slate-200 dark:border-slate-800 bg-slate-100 dark:bg-slate-800 text-left cursor-pointer hover:border-blue-400 transition-all"
                    >
                      <div className="relative aspect-video w-full overflow-hidden bg-slate-100 dark:bg-slate-800">
                        <img
                          src={imgItem.url}
                          alt={imgItem.name || `Frame ${imgIdx + 1}`}
                          loading="lazy"
                          className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-200"
                        />
                        <span className="absolute top-1.5 left-1.5 px-1.5 py-0.5 rounded-md bg-black/65 text-white text-[10px] font-mono font-medium">
                          {imgIdx + 1}
                        </span>
                        <span className="absolute top-1.5 right-1.5 p-1 rounded-md bg-black/60 text-white opacity-0 group-hover:opacity-100 transition-opacity">
                          <Maximize2 size={11} />
                        </span>
                      </div>
                      <div className="px-2 py-1 bg-white dark:bg-slate-900 border-t border-slate-100 dark:border-slate-800">
                        <p className="text-[10px] text-slate-500 dark:text-slate-400 truncate font-medium">
                          {imgItem.name || `Frame ${imgIdx + 1}`}
                        </p>
                      </div>
                    </button>
                  ))}
                </div>
              </div>
            ) : imageMediaList.length === 1 ? (
              /* Satu Gambar */
              <div 
                onClick={() => onOpenMediaScreen && onOpenMediaScreen(imageMediaList[0])}
                className="relative group inline-block max-w-[240px] sm:max-w-[280px] rounded-2xl overflow-hidden border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-xs hover:shadow-md transition-all cursor-pointer"
              >
                <div className="relative overflow-hidden bg-slate-100 dark:bg-slate-800">
                  <img
                    src={imageMediaList[0].url}
                    alt={imageMediaList[0].name || 'Uploaded file'}
                    className="max-h-44 sm:max-h-52 w-auto object-contain rounded-t-xl mx-auto group-hover:scale-102 transition-transform duration-200"
                  />
                  <div className="absolute top-2 right-2 p-1.5 rounded-lg bg-black/60 text-white opacity-0 group-hover:opacity-100 transition-opacity backdrop-blur-xs">
                    <Maximize2 size={13} />
                  </div>
                </div>
                <div className="text-[11px] text-slate-500 px-2.5 py-1 bg-white dark:bg-slate-900 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between gap-2">
                  <span className="truncate max-w-[150px] font-medium">{imageMediaList[0].name || 'File'}</span>
                </div>
              </div>
            ) : null}

            {/* 2. LAMPIRAN NON-GAMBAR (DOKUMEN, PDF, AUDIO, VIDEO) */}
            {nonImageMediaList.length > 0 && (
              <div className={cn(
                "flex items-center gap-2 overflow-x-auto py-1 max-w-full flex-wrap",
                isUser ? "justify-end" : "justify-start"
              )}>
                {nonImageMediaList.map((item, idx) => {
                  const isVid = item.type === 'video';
                  const isAud = item.type === 'audio';
                  const isDoc = item.type === 'document' || item.type === 'file';

                  return (
                    <div 
                      key={idx} 
                      onClick={() => onOpenMediaScreen && onOpenMediaScreen(item)}
                      className="relative group inline-block max-w-[240px] sm:max-w-[280px] shrink-0 rounded-2xl overflow-hidden border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-xs hover:shadow-md transition-all cursor-pointer"
                    >
                      {isVid && (
                        <div className="relative bg-black rounded-t-xl overflow-hidden">
                          <video
                            src={item.url}
                            controls
                            onClick={(e) => e.stopPropagation()}
                            className="max-h-44 sm:max-h-52 w-full rounded-t-xl bg-black"
                          />
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              onOpenMediaScreen && onOpenMediaScreen(item);
                            }}
                            className="absolute top-2 right-2 p-1.5 rounded-lg bg-black/65 hover:bg-black/85 text-white transition-all backdrop-blur-xs shadow-sm cursor-pointer z-10"
                            title={isId ? "Buka Layar Penuh (Video / Gambar)" : "Open Fullscreen (Video / Frames)"}
                          >
                            <Maximize2 size={13} />
                          </button>
                        </div>
                      )}

                      {isAud && (
                        <div className="p-3 bg-slate-50 dark:bg-slate-800/60 flex items-center gap-2.5">
                          <div className="w-8 h-8 rounded-lg bg-blue-100 text-blue-600 flex items-center justify-center shrink-0">
                            <Music size={16} />
                          </div>
                          <div className="flex-1 min-w-0">
                            <p className="text-xs font-semibold text-slate-800 dark:text-slate-200 truncate">{item.name || 'Audio'}</p>
                            <p className="text-[10px] text-slate-500">{item.duration ? `${Math.round(item.duration)} detik` : 'Audio'}</p>
                          </div>
                          <Maximize2 size={13} className="text-slate-400 group-hover:text-blue-600 shrink-0" />
                        </div>
                      )}

                      {isDoc && (
                        <div className="p-3 bg-slate-50 dark:bg-slate-800/60 flex items-center gap-2.5">
                          <div className={cn(
                            "w-8 h-8 rounded-lg flex items-center justify-center shrink-0",
                            item.name.toLowerCase().endsWith('.pdf') ? "bg-rose-100 text-rose-700" : "bg-amber-100 text-amber-700"
                          )}>
                            <FileText size={16} />
                          </div>
                          <div className="flex-1 min-w-0">
                            <p className="text-xs font-semibold text-slate-800 dark:text-slate-200 truncate">{item.name || 'Dokumen'}</p>
                            <p className="text-[10px] text-slate-500 font-mono">
                              {item.name.toLowerCase().endsWith('.pdf') && item.pageCount
                                ? `PDF • ${item.pageCount} Halaman`
                                : item.textContent 
                                ? `${item.textContent.length.toLocaleString()} karakter` 
                                : `${item.size ? (item.size/1024).toFixed(0) + ' KB' : 'Teks'}`}
                            </p>
                          </div>
                        </div>
                      )}

                      <div className="text-[11px] text-slate-500 px-2.5 py-1 bg-white dark:bg-slate-900 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between gap-2">
                        <span className="truncate max-w-[150px] font-medium">{item.name || 'File'}</span>
                        {isVid && (
                          <span className="text-[10px] font-medium text-blue-600 shrink-0">Layar Penuh</span>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}

        {/* ------------------------------------------------------------- */}
        {/* KEBUTUHAN 5: CHAT BUBBLE USER (Di Kanan, Tanpa 'You' / Logo) */}
        {/* ------------------------------------------------------------- */}
        {isUser ? (
          <div className="flex flex-col items-end w-full min-w-0 max-w-full">
            {isEditing ? (
              <div className="flex flex-col gap-2 w-full min-w-[260px] sm:min-w-[340px]">
                <textarea
                  value={editValue}
                  onChange={(e) => setEditValue(e.target.value)}
                  className="w-full bg-white dark:bg-slate-900 text-slate-900 dark:text-white rounded-2xl p-3 text-sm border border-blue-400 focus:outline-none focus:ring-2 focus:ring-blue-500/30 resize-y min-h-[90px] shadow-sm"
                  placeholder={t.inputPlaceholder}
                  autoFocus
                />
                <div className="flex justify-end gap-2">
                  <button 
                    onClick={handleCancel} 
                    className="px-3 py-1.5 text-xs font-semibold bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 rounded-lg hover:bg-slate-200 transition-colors border border-slate-200 dark:border-slate-700 cursor-pointer"
                  >
                    {t.cancel}
                  </button>
                  <button 
                    onClick={handleSave} 
                    className="px-3.5 py-1.5 text-xs font-semibold bg-blue-600 text-white rounded-lg hover:bg-blue-700 transition-colors shadow-xs cursor-pointer"
                  >
                    {isId ? 'Kirim Ulang' : 'Resubmit'}
                  </button>
                </div>
              </div>
            ) : (
              <>
                {/* Bubble Teks User: Responsif, Anti-geser & Show More pada Teks/Kode Panjang */}
                <div className={cn(
                  "px-4 py-3 leading-relaxed break-words font-normal max-w-full min-w-0 overflow-hidden",
                  isWinter
                    ? "winter-msg winter-msg-user text-left"
                    : "bg-blue-600 text-white rounded-2xl rounded-tr-xs shadow-xs text-[15px]"
                )}>
                  <div className={cn(
                    "markdown-body leading-relaxed break-words overflow-hidden",
                    isWinter ? "text-[#0b2545]" : "text-white",
                    isLongUserMessage && !isUserExpanded && "max-h-48 sm:max-h-64 relative overflow-hidden"
                  )}>
                    <ReactMarkdown 
                      remarkPlugins={[remarkGfm, remarkBreaks]}
                      components={{
                        pre: ({ node, ...props }) => (
                          <pre className={cn(
                            "max-w-full overflow-x-auto p-2.5 rounded-xl border text-xs font-mono my-2 whitespace-pre-wrap break-all sm:break-normal",
                            isWinter
                              ? "bg-[#e3f2fd] border-[#9fd2f7] text-[#0b2545]"
                              : "bg-blue-700/60 border-blue-400/30"
                          )} {...props} />
                        ),
                        code: ({ node, inline, className, children, ...props }: any) => {
                          if (inline) {
                            return (
                              <code className={cn(
                                "px-1 py-0.5 rounded text-[0.9em] font-mono break-all",
                                isWinter ? "bg-[#d5ecfc] text-[#0b2545]" : "bg-blue-700/50"
                              )} {...props}>{children}</code>
                            );
                          }
                          return <code className={cn("break-all sm:break-normal text-xs font-mono", className)} {...props}>{children}</code>;
                        }
                      }}
                    >
                      {message.text}
                    </ReactMarkdown>
                  </div>

                  {/* Tombol Show More / Show Less */}
                  {isLongUserMessage && (
                    <div className={cn(
                      "pt-2 flex justify-center border-t mt-2",
                      isWinter ? "border-[#9fd2f7]/60" : "border-blue-500/30"
                    )}>
                      <button
                        type="button"
                        onClick={() => setIsUserExpanded(prev => !prev)}
                        className={cn(
                          "inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-medium transition-all active:scale-95 cursor-pointer shadow-xs",
                          isWinter
                            ? "bg-white/80 hover:bg-white text-[#0b2545] border border-[#9fd2f7]"
                            : "bg-white/20 hover:bg-white/30 text-white"
                        )}
                      >
                        <span>{isUserExpanded ? (isId ? 'Sembunyikan' : 'Show less') : (isId ? 'Lihat selengkapnya' : 'Show more')}</span>
                        {isUserExpanded ? <ChevronUp size={13} /> : <ChevronDown size={13} />}
                      </button>
                    </div>
                  )}
                </div>

                {/* KEBUTUHAN 6: Tombol Copy Teks di Bawah Bubble Chat User */}
                <div className="mt-1.5 flex items-center gap-1.5 text-slate-400 text-xs">
                  <button
                    onClick={handleCopyCleanMessage}
                    className={cn(
                      "inline-flex items-center gap-1 px-2 py-1 rounded-md transition-colors cursor-pointer text-[11px] font-medium",
                      isWinter
                        ? "winter-msg-action"
                        : "text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800"
                    )}
                    title={isId ? 'Salin teks pesan Anda' : 'Copy your message text'}
                  >
                    {copiedMessage ? (
                      <>
                        <Check size={12} className="text-emerald-600" />
                        <span className="text-emerald-600 font-semibold">{isId ? 'Tersalin!' : 'Copied!'}</span>
                      </>
                    ) : (
                      <>
                        <Copy size={12} />
                        <span>{isId ? 'Salin' : 'Copy'}</span>
                      </>
                    )}
                  </button>

                  {/* Tombol Edit User Message */}
                  {onEdit && (
                    <button
                      onClick={() => setIsEditing(true)}
                      className={cn(
                        "inline-flex items-center gap-1 px-2 py-1 rounded-md transition-colors cursor-pointer text-[11px] font-medium",
                        isWinter
                          ? "winter-msg-action"
                          : "text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800"
                      )}
                      title={t.editMessage}
                    >
                      <Pencil size={12} />
                      <span>Edit</span>
                    </button>
                  )}

                  {/* Tombol Stop AI jika sedang proses */}
                  {onStop && (
                    <button
                      onClick={onStop}
                      className={cn(
                        "inline-flex items-center gap-1 px-2 py-1 rounded-md transition-colors cursor-pointer text-[11px] font-medium",
                        isWinter
                          ? "bg-[#fffffff2] border border-rose-200 text-rose-600 hover:bg-rose-50 shadow-xs"
                          : "text-rose-500 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/40"
                      )}
                      title={isId ? 'Hentikan respons' : 'Stop generating'}
                    >
                      <Power size={12} />
                      <span>{t.stop}</span>
                    </button>
                  )}
                </div>
              </>
            )}
          </div>
        ) : (
          /* ------------------------------------------------------------- */
          /* KEBUTUHAN 5: RESPON AI (Di Kiri)                             */
          /* ------------------------------------------------------------- */
          <div className="flex flex-col items-start w-full">
            {/* Blok Penalaran / Thinking */}
            {thinking ? (
              <ThinkingBlock
                thinking={thinking}
                isThinkingComplete={isThinkingComplete}
                reasoningEffort={message.reasoningEffort}
              />
            ) : null}

            {/* KEBUTUHAN 9: Kartu Error Cantik dengan Ikon Lucide (Bukan Emoji) */}
            {isErrorMessage ? (
              <div className="w-full my-2 p-4 rounded-2xl bg-rose-50/90 dark:bg-rose-950/40 border border-rose-200/90 dark:border-rose-900/50 shadow-xs text-rose-900 dark:text-rose-200">
                <div className="flex items-center gap-2.5 mb-2 font-bold text-sm text-rose-800 dark:text-rose-300">
                  <div className="p-1.5 rounded-lg bg-rose-100 dark:bg-rose-900/80 text-rose-600 dark:text-rose-300">
                    <AlertTriangle size={16} />
                  </div>
                  <span>
                    {isAdminBadge
                      ? (isId ? 'Detail Error Supabase / Server (Admin)' : 'Supabase / Server Error Details (Admin)')
                      : (isId ? 'Terjadi Kendala' : 'Something Went Wrong')}
                  </span>
                </div>
                <div className="text-xs sm:text-sm leading-relaxed text-slate-700 dark:text-slate-300 markdown-body">
                  <ReactMarkdown 
                    remarkPlugins={[remarkGfm, remarkBreaks]}
                    components={{
                      code: CodeBlock,
                      blockquote: CustomBlockquote
                    }}
                  >
                    {message.text.replace(/###\s*⚠️/g, '###').replace(/💡/g, '')}
                  </ReactMarkdown>
                </div>
              </div>
            ) : message.scriptGate ? (
              /* Kartu Persegi Konfirmasi Pembuatan Script */
              <div className="w-full max-w-md my-1 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 p-4 sm:p-5 shadow-sm">
                <div className="flex items-center gap-2.5 mb-3">
                  <div className="w-8 h-8 rounded-lg bg-blue-50 dark:bg-blue-950/60 border border-blue-200 dark:border-blue-800 text-blue-600 dark:text-blue-400 flex items-center justify-center shrink-0">
                    <Code size={16} />
                  </div>
                  <p className="text-[15px] font-semibold text-slate-900 dark:text-slate-100">
                    Mau lanjut bikin script?
                  </p>
                </div>
                <div className="flex flex-col sm:flex-row gap-2.5">
                  <a
                    href={SCRIPT_PAKAI_AI_URL}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="flex-1 inline-flex items-center justify-center gap-2 px-3.5 py-2.5 rounded-lg bg-slate-900 hover:bg-slate-800 dark:bg-slate-100 dark:hover:bg-white text-white dark:text-slate-900 text-xs sm:text-sm font-semibold transition-colors text-center"
                  >
                    <span>Bikin script di Script Pakai AI</span>
                    <ExternalLink size={14} className="shrink-0" />
                  </a>
                  <button
                    type="button"
                    disabled={Boolean(message.scriptGate.resolved)}
                    onClick={() => onProceedScriptInBluefox?.(message.id)}
                    className="flex-1 inline-flex items-center justify-center gap-2 px-3.5 py-2.5 rounded-lg bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white text-xs sm:text-sm font-semibold transition-colors cursor-pointer"
                  >
                    <span>Bikin script di Bluefox</span>
                  </button>
                </div>
              </div>
            ) : (
              /* Konten Utama Pesan AI Biasa */
              (displayContent || content || message.isGeneratingImage || message.generatedImageUrl) ? (
                <div className={cn(
                  "w-full leading-relaxed font-normal break-words",
                  isWinter
                    ? "winter-msg winter-msg-ai px-4 py-3 text-left"
                    : "text-[15px] text-slate-900 dark:text-slate-100"
                )}>
                {/* KEBUTUHAN UTAMA: Kartu Image Generation (Persegi Shifting Gradient Abu-Abu -> Crossfade Gambar) */}
                {(message.isGeneratingImage || message.generatedImageUrl || (message.generatedImageUrls && message.generatedImageUrls.length > 0)) && (
                  <div className="w-full my-2">
                    <ImageGenerationCard
                      isGenerating={Boolean(message.isGeneratingImage)}
                      imageUrl={message.generatedImageUrl}
                      imageUrls={message.generatedImageUrls}
                      prompt={message.generatedImagePrompt || message.text}
                      onOpenMediaScreen={onOpenMediaScreen}
                    />
                  </div>
                )}

                {(displayContent || content) && (
                  <div className="markdown-body">
                    <ReactMarkdown 
                      remarkPlugins={[remarkGfm, remarkBreaks]}
                      components={{
                        code: CodeBlock,
                        blockquote: CustomBlockquote
                      }}
                    >
                      {displayContent || content}
                    </ReactMarkdown>
                  </div>
                )}

                  {/* KEBUTUHAN UTAMA: Kartu Visual Bluefox Motion */}
                  {hasMotion && motionCodeToRender && (
                    <div className="w-full my-3 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden shadow-sm">
                      {/* Header Kartu Motion */}
                      <div className="flex items-center justify-between px-3.5 py-2.5 bg-slate-50 dark:bg-slate-850 border-b border-slate-200 dark:border-slate-800 text-xs select-none">
                        <div className="flex items-center gap-2">
                          <div className="w-6 h-6 rounded-lg bg-blue-600/10 dark:bg-blue-500/20 text-blue-600 dark:text-blue-400 flex items-center justify-center">
                            <Film size={14} />
                          </div>
                          <div>
                            <span className="font-bold text-slate-900 dark:text-slate-100">
                              Bluefox Motion
                            </span>
                            {message.isManualMotion && (
                              <span className="ml-2 text-[10px] font-medium text-emerald-600 dark:text-emerald-400">
                                (Kode Manual)
                              </span>
                            )}
                          </div>
                        </div>

                        <div className="flex items-center gap-1.5">
                          <button
                            onClick={() => setMotionIframeKey(k => k + 1)}
                            className="p-1.5 text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100 hover:bg-slate-200 dark:hover:bg-slate-750 rounded-lg transition-colors cursor-pointer"
                            title={isId ? 'Putar Ulang Animasi' : 'Replay Animation'}
                          >
                            <RotateCcw size={13} />
                          </button>

                          <button
                            onClick={() => setShowMotionCode(!showMotionCode)}
                            className={cn(
                              "p-1.5 rounded-lg transition-colors cursor-pointer",
                              showMotionCode
                                ? "bg-blue-100 dark:bg-blue-950/60 text-blue-600 dark:text-blue-400"
                                : "text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100 hover:bg-slate-200 dark:hover:bg-slate-750"
                            )}
                            title={isId ? 'Lihat/Sembunyikan Kode' : 'Toggle Code View'}
                          >
                            <Code size={13} />
                          </button>

                          <button
                            onClick={handleCopyMotionCode}
                            className="p-1.5 text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100 hover:bg-slate-200 dark:hover:bg-slate-750 rounded-lg transition-colors cursor-pointer"
                            title={isId ? 'Salin Kode HTML' : 'Copy HTML Code'}
                          >
                            {copiedMotionCode ? <Check size={13} className="text-emerald-500" /> : <Copy size={13} />}
                          </button>

                          {/* Tombol Unduh Animasi (Popup Pilihan: 1. MP4, 2. Code, 3. Code & MP4) */}
                          <button
                            onClick={() => setIsDownloadModalOpen(true)}
                            className="p-1.5 text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100 hover:bg-slate-200 dark:hover:bg-slate-750 rounded-lg transition-colors cursor-pointer"
                            title={isId ? 'Pilihan Unduh Animasi' : 'Download Animation Options'}
                          >
                            <Download size={13} />
                          </button>

                          {onOpenMotionPanel && (
                            <button
                              onClick={() => onOpenMotionPanel(motionCodeToRender)}
                              className="px-2.5 py-1 bg-blue-600 hover:bg-blue-700 text-white rounded-lg text-xs font-semibold flex items-center gap-1 transition-colors cursor-pointer shadow-xs ml-1"
                              title={isId ? 'Buka Pratinjau Penuh' : 'Open Full Preview'}
                            >
                              <ExternalLink size={12} />
                              <span className="hidden sm:inline">{isId ? 'Buka Penuh' : 'Full Preview'}</span>
                            </button>
                          )}
                        </div>
                      </div>

                      {/* Viewport Iframe: Klik card preview langsung buka full seperti biasa */}
                      <div 
                        onClick={() => onOpenMotionPanel && onOpenMotionPanel(motionCodeToRender)}
                        className="relative w-full h-64 sm:h-72 bg-slate-950 flex items-center justify-center overflow-hidden cursor-pointer group"
                        title={isId ? 'Klik untuk membuka layar penuh' : 'Click to open full view'}
                      >
                        <iframe
                          ref={chatIframeRef}
                          key={motionIframeKey}
                          srcDoc={sanitizeMotionHtml(motionCodeToRender)}
                          title="Bluefox Motion Animation Preview"
                          className="w-full h-full border-0 pointer-events-none"
                          sandbox="allow-scripts allow-same-origin"
                        />

                        {/* Overlay hover untuk klik langsung buka full */}
                        <div className="absolute inset-0 z-10 flex items-center justify-center bg-black/0 group-hover:bg-black/30 transition-all pointer-events-none">
                          <div className="opacity-0 group-hover:opacity-100 transition-opacity px-3 py-1.5 rounded-xl bg-slate-900/90 backdrop-blur-xs text-white text-xs font-semibold flex items-center gap-1.5 shadow-xl border border-slate-700">
                            <Maximize2 size={13} />
                            <span>{isId ? 'Buka Pratinjau Penuh' : 'Open Full Preview'}</span>
                          </div>
                        </div>
                      </div>

                      {/* Collapsible Source Code View */}
                      {showMotionCode && (
                        <div className="p-3 bg-slate-950 border-t border-slate-800 text-xs font-mono text-slate-300 max-h-56 overflow-auto">
                          <pre className="whitespace-pre overflow-x-auto text-[11px] leading-relaxed">
                            {motionCodeToRender}
                          </pre>
                        </div>
                      )}

                      {/* Modal Pilihan Download Animasi (1. MP4, 2. Code, 3. Code & MP4) */}
                      <MotionDownloadModal
                        isOpen={isDownloadModalOpen}
                        onClose={() => setIsDownloadModalOpen(false)}
                        motionCode={motionCodeToRender}
                        iframeRef={chatIframeRef}
                      />
                    </div>
                  )}
                </div>
              ) : (
                !isThinkingComplete && (
                  <div className={cn(
                    "flex items-center gap-2 text-xs font-medium",
                    isWinter
                      ? "winter-loading-pill"
                      : "text-slate-400 py-1"
                  )}>
                    <span className={cn(
                      "w-2 h-2 rounded-full animate-ping",
                      isWinter ? "bg-[#0f4c75]" : "bg-blue-500"
                    )} />
                    <span>{isId ? 'Menyusun jawaban...' : 'Thinking and generating response...'}</span>
                  </div>
                )
              )
            )}

            {/* KEBUTUHAN 6, 7 & 8: Action Bar di Bawah Jawaban AI */}
            {!message.scriptGate && (content || message.text) && (
              <div className="mt-2.5 pt-0.5 flex items-center gap-2 flex-wrap select-none">
                {/* KEBUTUHAN 8: Tombol Salin (Hanya Teks & Tanda Baca Bersih) */}
                <button
                  onClick={handleCopyCleanMessage}
                  className={cn(
                    "inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-semibold transition-all cursor-pointer border shadow-2xs",
                    copiedMessage
                      ? "bg-emerald-50 text-emerald-700 border-emerald-300 dark:bg-emerald-950/60 dark:text-emerald-300 dark:border-emerald-800"
                      : isWinter
                        ? "winter-msg-action"
                        : "text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white bg-slate-50 dark:bg-slate-800/80 hover:bg-slate-100 dark:hover:bg-slate-700 border-slate-200 dark:border-slate-700"
                  )}
                  title={isId ? "Salin teks jawaban bersih" : "Copy clean response text"}
                >
                  {copiedMessage ? (
                    <>
                      <Check size={13} className="text-emerald-600 dark:text-emerald-400" />
                      <span className="font-semibold text-emerald-700 dark:text-emerald-300">
                        {isId ? 'Tersalin!' : 'Copied!'}
                      </span>
                    </>
                  ) : (
                    <>
                      <Copy size={13} className={isWinter ? "text-[#1672b8]" : "text-slate-500 dark:text-slate-400"} />
                      <span>{isId ? 'Salin' : 'Copy'}</span>
                    </>
                  )}
                </button>

                {/* KEBUTUHAN 7: Tombol Retry / Jawab Ulang di Kanan Tombol Copy */}
                {onRetry && (
                  <button
                    onClick={() => onRetry(message.id)}
                    className={cn(
                      "inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-semibold transition-all cursor-pointer border shadow-2xs active:scale-95",
                      isWinter
                        ? "winter-msg-action"
                        : "text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white bg-slate-50 dark:bg-slate-800/80 hover:bg-slate-100 dark:hover:bg-slate-700 border-slate-200 dark:border-slate-700"
                    )}
                    title={isId ? "Minta AI menjawab ulang pertanyaan ini" : "Regenerate AI response"}
                  >
                    <RotateCcw size={13} className={isWinter ? "text-[#1672b8]" : "text-slate-500 dark:text-slate-400"} />
                    <span>{isId ? 'Jawab Ulang' : 'Retry'}</span>
                  </button>
                )}

                {/* Tombol Lihat Sumber Web */}
                {hasWebSources && (
                  <button
                    onClick={() => setShowSourcesModal(true)}
                    className="btn-sources inline-flex items-center gap-2 px-2.5 py-1.5 rounded-lg bg-blue-50 dark:bg-blue-950/50 border border-blue-200 dark:border-blue-800 text-xs font-semibold text-blue-700 dark:text-blue-300 hover:bg-blue-100 dark:hover:bg-blue-900/60 transition-colors shadow-2xs select-none cursor-pointer group"
                  >
                    <Globe size={13} className="text-blue-600 dark:text-blue-400 group-hover:rotate-12 transition-transform" />
                    <span>{t.viewSources} ({message.sources?.length || 0})</span>
                    <span className={`text-[10px] font-mono font-medium px-1.5 py-0.5 rounded border ml-1 ${
                      isTavily 
                        ? 'bg-blue-100 dark:bg-blue-900/80 text-blue-800 dark:text-blue-200 border-blue-200 dark:border-blue-800' 
                        : 'bg-amber-100 dark:bg-amber-900/80 text-amber-800 dark:text-amber-200 border-amber-200 dark:border-amber-800'
                    }`}>
                      {isTavily ? 'Tavily' : 'DuckDuckGo'}
                    </span>
                  </button>
                )}
              </div>
            )}

            {/* Bottom Sheet Modal Sumber Informasi */}
            {hasWebSources && (
              <SourcesBottomSheet
                isOpen={showSourcesModal}
                onClose={() => setShowSourcesModal(false)}
                sources={message.sources}
                engine={message.search_engine_used}
              />
            )}
          </div>
        )}
      </div>
    </motion.div>
  );
}

export default ChatMessage;
