import React, { useState, useEffect } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { X, Share2, Copy, Check, ExternalLink, HelpCircle, MessageSquare, Bot, User, ShieldAlert } from 'lucide-react';
import { 
  ShareMode, 
  buildShareUrl, 
  saveSharedChatRecord, 
  getSharedChatsRegistry, 
  getDefaultShareMode,
  generateShareSessionId,
  isValidShareSessionId
} from '../lib/shareChat';
import { censorSessionMessages } from '../lib/sensitiveDataMasker';
import { ChatSession } from '../types';
import { cn } from '../lib/utils';
import { WinterOverlaySnow } from './WinterOverlaySnow';

interface ShareChatModalProps {
  isOpen: boolean;
  onClose: () => void;
  session: ChatSession | null;
  lang?: 'id' | 'en';
  isWinter?: boolean;
}

export const ShareChatModal: React.FC<ShareChatModalProps> = ({
  isOpen,
  onClose,
  session,
  lang = 'id',
  isWinter = false,
}) => {
  const isId = lang === 'id';
  const defaultMode = getDefaultShareMode();
  
  const [selectedMode, setSelectedMode] = useState<ShareMode>(defaultMode);
  const [censorSensitive, setCensorSensitive] = useState<boolean>(true);
  const [shareId, setShareId] = useState<string>('');
  const [generatedUrl, setGeneratedUrl] = useState<string>('');
  const [isCopied, setIsCopied] = useState<boolean>(false);
  const [isApplied, setIsApplied] = useState<boolean>(false);

  useEffect(() => {
    if (isOpen && session) {
      // Periksa apakah sesi ini sudah pernah dibagikan sebelumnya dengan ID acak yang valid (16-32 karakter)
      const registry = getSharedChatsRegistry();
      const existing = Object.values(registry).find(
        r => (r.sessionId === session.id || r.id === session.id) && isValidShareSessionId(r.id)
      );

      if (existing) {
        setShareId(existing.id);
        setSelectedMode(existing.mode);
        if (typeof existing.censorSensitive === 'boolean') {
          setCensorSensitive(existing.censorSensitive);
        }
        setGeneratedUrl(existing.url);
        setIsApplied(true);
      } else {
        // Hasilkan ID acak kombinasi huruf dan angka (16-32 karakter, default 24 karakter)
        const newRandomId = generateShareSessionId(24);
        setShareId(newRandomId);
        setSelectedMode(defaultMode);
        setCensorSensitive(true);
        setGeneratedUrl('');
        setIsApplied(false);
      }
      setIsCopied(false);
    }
  }, [isOpen, session, defaultMode]);

  if (!isOpen || !session) return null;

  const currentShareId = shareId || session.id;

  const handleApply = () => {
    // Jika centang sensor aktif: sensor data rahasia pada JSON/YAML dan kredensial
    // Jika tidak dicentang: tidak disensor (no sensor / data apa adanya)
    const messagesToShare = censorSensitive 
      ? censorSessionMessages(session.messages)
      : session.messages;

    // Siapkan snapshot data untuk portability
    const snapshotPayload = {
      id: currentShareId,
      sessionId: session.id,
      title: session.title,
      model: session.model,
      mode: selectedMode,
      censorSensitive,
      createdAt: Date.now(),
      messages: messagesToShare,
    };

    const fullUrl = buildShareUrl(currentShareId, selectedMode, snapshotPayload);

    // Simpan ke registry share chat dengan ID acak 16-32 karakter
    saveSharedChatRecord({
      id: currentShareId,
      sessionId: session.id,
      title: session.title,
      mode: selectedMode,
      createdAt: Date.now(),
      updatedAt: Date.now(),
      model: session.model,
      url: fullUrl,
      messagesSnapshot: messagesToShare,
      censorSensitive,
    });

    setGeneratedUrl(fullUrl);
    setIsApplied(true);

    // Salin otomatis ke clipboard
    if (navigator.clipboard) {
      navigator.clipboard.writeText(fullUrl).then(() => {
        setIsCopied(true);
        setTimeout(() => setIsCopied(false), 2500);
      }).catch(() => {});
    }
  };

  const handleCopyLink = () => {
    if (!generatedUrl) return;
    navigator.clipboard.writeText(generatedUrl).then(() => {
      setIsCopied(true);
      setTimeout(() => setIsCopied(false), 2500);
    });
  };

  const handleNativeShare = async () => {
    if (!generatedUrl) return;
    if (navigator.share) {
      try {
        await navigator.share({
          title: `Bluefox AI: ${session.title}`,
          text: `Lihat percakapan ini di Bluefox AI (Mode: ${selectedMode.toUpperCase()}):`,
          url: generatedUrl,
        });
      } catch (err: any) {
        if (err?.name !== 'AbortError') {
          handleCopyLink();
        }
      }
    } else {
      handleCopyLink();
    }
  };

  return (
    <AnimatePresence>
      <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
        {/* Backdrop */}
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          className="fixed inset-0 bg-black/60 backdrop-blur-xs"
          onClick={onClose}
        />

        {/* Modal Window */}
        <motion.div
          initial={{ opacity: 0, scale: 0.95, y: 15 }}
          animate={{ opacity: 1, scale: 1, y: 0 }}
          exit={{ opacity: 0, scale: 0.95, y: 15 }}
          transition={{ type: "spring", damping: 25, stiffness: 300 }}
          className={cn(
            "relative w-full max-w-lg border rounded-3xl p-6 shadow-2xl z-10 overflow-hidden max-h-[90vh] flex flex-col",
            isWinter
              ? "winter-share-sheet"
              : "bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-800 text-slate-900 dark:text-slate-100"
          )}
        >
          {isWinter && <WinterOverlaySnow showDrift={true} count={22} />}

          {/* Header */}
          <div className={cn(
            "relative z-10 flex items-center justify-between pb-4 border-b",
            isWinter ? "border-[#8cc0da]" : "border-slate-200 dark:border-slate-800"
          )}>
            <div className="flex items-center gap-3">
              <div className={cn(
                "w-11 h-11 rounded-2xl flex items-center justify-center shrink-0",
                isWinter
                  ? "winter-share-ico"
                  : "w-10 h-10 rounded-xl bg-blue-50 dark:bg-blue-950/60 text-blue-600 dark:text-blue-400 border border-blue-200 dark:border-blue-800/60 shadow-xs"
              )}>
                <Share2 size={20} />
              </div>
              <div>
                <h3 className={cn(
                  "font-bold text-base leading-tight",
                  isWinter ? "winter-es text-lg" : "text-slate-900 dark:text-white"
                )}>
                  {isId ? 'Bagikan Obrolan' : 'Share Chat'}
                </h3>
                <p className={cn(
                  "text-xs mt-0.5 line-clamp-1 max-w-[260px]",
                  isWinter ? "text-[#255473]" : "text-slate-500 dark:text-slate-400"
                )}>
                  {session.title}
                </p>
              </div>
            </div>

            <button
              onClick={onClose}
              aria-label={isId ? 'Tutup dialog' : 'Close dialog'}
              className={cn(
                "p-2 rounded-full transition-colors cursor-pointer",
                isWinter
                  ? "winter-share-close-ico"
                  : "p-1.5 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-lg"
              )}
            >
              <X size={18} />
            </button>
          </div>

          <div className={cn(
            "relative z-10 flex-1 overflow-y-auto py-4 space-y-5 pr-2",
            isWinter && "winter-share-scroll"
          )}>
            {/* Format URL Indicator dengan ID Acak 16-32 Karakter */}
            <div className={cn(
              "p-3 rounded-2xl text-xs",
              isWinter
                ? "winter-share-urlbox"
                : "bg-slate-50 dark:bg-slate-850 border border-slate-200/90 dark:border-slate-700/60"
            )}>
              <div className="flex items-center justify-between mb-1">
                <span className={cn(
                  "font-mono text-[11px]",
                  isWinter ? "text-[#4a7790]" : "text-slate-400"
                )}>
                  {isId ? 'Format URL Tautan:' : 'Link URL Format:'}
                </span>
                <span className={cn(
                  "text-[10px] font-mono px-1.5 py-0.5 rounded",
                  isWinter
                    ? "bg-[#e0ebf4] text-[#4a7790]"
                    : "text-slate-400 bg-slate-200/60 dark:bg-slate-800"
                )}>
                  ID: {currentShareId.length} char
                </span>
              </div>
              <div className={cn(
                "font-mono font-bold truncate select-all",
                isWinter ? "text-[#15415c]" : "text-blue-600 dark:text-blue-400 font-semibold"
              )}>
                bluefox.tmpa.my.id/share-{currentShareId}
              </div>
            </div>

            {/* Conversation Snippet Preview (First 2 messages) */}
            {!isWinter && session.messages && session.messages.length > 0 && (
              <div className="rounded-2xl border border-slate-200/90 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-850/50 p-3.5 space-y-2">
                <div className="flex items-center justify-between text-xs">
                  <div className="flex items-center gap-1.5 font-semibold text-slate-700 dark:text-slate-300">
                    <MessageSquare size={13} className="text-blue-500" />
                    <span>{isId ? 'Preview Percakapan (2 Pesan Pertama)' : 'Conversation Preview (First 2 Messages)'}</span>
                  </div>
                  <span className="text-[10px] text-slate-400 font-mono">
                    {session.messages.length} {isId ? 'pesan' : 'messages'}
                  </span>
                </div>

                <div className="space-y-1.5">
                  {session.messages.slice(0, 2).map((msg, idx) => (
                    <div
                      key={idx}
                      className={`p-2.5 rounded-xl text-xs flex gap-2.5 items-start ${
                        msg.role === 'user'
                          ? 'bg-white dark:bg-slate-900 border border-slate-200/70 dark:border-slate-800 text-slate-800 dark:text-slate-200'
                          : 'bg-blue-50/60 dark:bg-blue-950/20 border border-blue-100 dark:border-blue-900/40 text-slate-700 dark:text-slate-300'
                      }`}
                    >
                      <div className={`w-5 h-5 rounded-full flex items-center justify-center shrink-0 mt-0.5 ${
                        msg.role === 'user'
                          ? 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300'
                          : 'bg-blue-600 text-white'
                      }`}>
                        {msg.role === 'user' ? <User size={11} /> : <Bot size={11} />}
                      </div>
                      <div className="flex-1 min-w-0">
                        <div className="text-[10px] font-semibold text-slate-400 mb-0.5">
                          {msg.role === 'user' ? (isId ? 'Pesan Pengguna' : 'User Query') : 'Bluefox AI'}
                        </div>
                        <p className="line-clamp-2 text-slate-700 dark:text-slate-200 leading-relaxed font-sans">
                          {msg.text || (msg.media ? (isId ? '[Lampiran Media]' : '[Media Attachment]') : '...')}
                        </p>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* Mode User Selection - Minimalist Cards */}
            <div>
              <label className={cn(
                "text-xs font-bold uppercase tracking-wider block mb-3",
                isWinter ? "winter-es" : "text-slate-700 dark:text-slate-300"
              )}>
                {isId ? 'Pilih Mode Akses Pengguna:' : 'Select User Access Mode:'}
              </label>

              <div className={cn(isWinter ? "space-y-3.5" : "space-y-2")}>
                {/* 1. READ CARD */}
                <div 
                  onClick={() => { setSelectedMode('read'); setIsApplied(false); }}
                  className={cn(
                    "p-3.5 transition-all cursor-pointer flex items-center justify-between gap-3",
                    isWinter
                      ? cn("winter-share-mode", selectedMode === 'read' && "winter-share-mode-sel")
                      : cn(
                          "rounded-xl border",
                          selectedMode === 'read'
                            ? "bg-blue-50/70 dark:bg-blue-950/30 border-blue-500 shadow-2xs ring-1 ring-blue-500/20"
                            : "bg-white dark:bg-slate-800/40 border-slate-200 dark:border-slate-700/80 hover:border-slate-300 dark:hover:border-slate-600"
                        )
                  )}
                >
                  <div className="min-w-0 flex-1">
                    <div className="flex items-baseline gap-2">
                      <span className={cn("font-bold text-sm", isWinter ? "winter-es" : "text-slate-900 dark:text-white")}>Read</span>
                      <span className={cn("text-xs font-normal", isWinter ? "text-[#6c9ab5]" : "text-slate-400")}>—</span>
                      <span className={cn("text-xs leading-snug", isWinter ? "text-[#255473]" : "text-slate-600 dark:text-slate-300")}>
                        {isId 
                          ? 'Hanya membaca, input prompt disembunyikan & sesi tidak tersimpan' 
                          : 'Read-only view, prompt input hidden & session is not saved'}
                      </span>
                    </div>
                  </div>
                  <div className={cn(
                    "w-4.5 h-4.5 rounded-full border-2 flex items-center justify-center shrink-0 transition-all",
                    isWinter
                      ? selectedMode === 'read'
                        ? "border-[#2563b8] bg-[#17567a] shadow-[0_0_10px_#6fc3f5]"
                        : "border-[#93c3dc] bg-[#f0f8fd]"
                      : selectedMode === 'read'
                        ? "w-4 h-4 border border-blue-600 bg-blue-600"
                        : "w-4 h-4 border border-slate-300 dark:border-slate-600 bg-transparent"
                  )}>
                    {selectedMode === 'read' && <div className="w-1.5 h-1.5 rounded-full bg-white" />}
                  </div>
                </div>

                {/* 2. REMIX CARD */}
                <div 
                  onClick={() => { setSelectedMode('remix'); setIsApplied(false); }}
                  className={cn(
                    "p-3.5 transition-all cursor-pointer flex items-center justify-between gap-3",
                    isWinter
                      ? cn("winter-share-mode", selectedMode === 'remix' && "winter-share-mode-sel")
                      : cn(
                          "rounded-xl border",
                          selectedMode === 'remix'
                            ? "bg-purple-50/70 dark:bg-purple-950/30 border-purple-500 shadow-2xs ring-1 ring-purple-500/20"
                            : "bg-white dark:bg-slate-800/40 border-slate-200 dark:border-slate-700/80 hover:border-slate-300 dark:hover:border-slate-600"
                        )
                  )}
                >
                  <div className="min-w-0 flex-1">
                    <div className="flex items-baseline gap-2">
                      <span className={cn("font-bold text-sm", isWinter ? "winter-es" : "text-slate-900 dark:text-white")}>Remix</span>
                      <span className={cn("text-xs font-normal", isWinter ? "text-[#6c9ab5]" : "text-slate-400")}>—</span>
                      <span className={cn("text-xs leading-snug", isWinter ? "text-[#255473]" : "text-slate-600 dark:text-slate-300")}>
                        {isId 
                          ? 'Melanjutkan sesi dengan konteks penuh & bercabang saat kirim pesan' 
                          : 'Continue with full context, forks into user session upon sending'}
                      </span>
                    </div>
                  </div>
                  <div className={cn(
                    "w-4.5 h-4.5 rounded-full border-2 flex items-center justify-center shrink-0 transition-all",
                    isWinter
                      ? selectedMode === 'remix'
                        ? "border-[#2563b8] bg-[#17567a] shadow-[0_0_10px_#6fc3f5]"
                        : "border-[#93c3dc] bg-[#f0f8fd]"
                      : selectedMode === 'remix'
                        ? "w-4 h-4 border border-purple-600 bg-purple-600"
                        : "w-4 h-4 border border-slate-300 dark:border-slate-600 bg-transparent"
                  )}>
                    {selectedMode === 'remix' && <div className="w-1.5 h-1.5 rounded-full bg-white" />}
                  </div>
                </div>

                {/* 3. EDIT CARD */}
                <div 
                  onClick={() => { setSelectedMode('edit'); setIsApplied(false); }}
                  className={cn(
                    "p-3.5 transition-all cursor-pointer flex items-center justify-between gap-3",
                    isWinter
                      ? cn("winter-share-mode", selectedMode === 'edit' && "winter-share-mode-sel")
                      : cn(
                          "rounded-xl border",
                          selectedMode === 'edit'
                            ? "bg-emerald-50/70 dark:bg-emerald-950/30 border-emerald-500 shadow-2xs ring-1 ring-emerald-500/20"
                            : "bg-white dark:bg-slate-800/40 border-slate-200 dark:border-slate-700/80 hover:border-slate-300 dark:hover:border-slate-600"
                        )
                  )}
                >
                  <div className="min-w-0 flex-1">
                    <div className="flex items-baseline gap-2">
                      <span className={cn("font-bold text-sm", isWinter ? "winter-es" : "text-slate-900 dark:text-white")}>Edit</span>
                      <span className={cn("text-xs font-normal", isWinter ? "text-[#6c9ab5]" : "text-slate-400")}>—</span>
                      <span className={cn("text-xs leading-snug", isWinter ? "text-[#255473]" : "text-slate-600 dark:text-slate-300")}>
                        {isId 
                          ? 'Menyimpan sesi penuh ke akun pengguna & langsung siap dilanjutkan' 
                          : 'Full session saved immediately to account & ready to continue'}
                      </span>
                    </div>
                  </div>
                  <div className={cn(
                    "w-4.5 h-4.5 rounded-full border-2 flex items-center justify-center shrink-0 transition-all",
                    isWinter
                      ? selectedMode === 'edit'
                        ? "border-[#2563b8] bg-[#17567a] shadow-[0_0_10px_#6fc3f5]"
                        : "border-[#93c3dc] bg-[#f0f8fd]"
                      : selectedMode === 'edit'
                        ? "w-4 h-4 border border-emerald-600 bg-emerald-600"
                        : "w-4 h-4 border border-slate-300 dark:border-slate-600 bg-transparent"
                  )}>
                    {selectedMode === 'edit' && <div className="w-1.5 h-1.5 rounded-full bg-white" />}
                  </div>
                </div>
              </div>
            </div>

            {/* Tombol Centang Sensor Data Sensitif (JSON, YAML & Kredensial) */}
            <div 
              onClick={() => { setCensorSensitive(!censorSensitive); setIsApplied(false); }}
              className={cn(
                "p-3.5 transition-all cursor-pointer flex items-start gap-3 select-none",
                isWinter
                  ? "winter-share-sensor"
                  : cn(
                      "rounded-2xl border",
                      censorSensitive 
                        ? "bg-amber-50/70 dark:bg-amber-950/25 border-amber-300 dark:border-amber-800/80 shadow-2xs" 
                        : "bg-slate-50 dark:bg-slate-800/40 border-slate-200 dark:border-slate-700/80 hover:border-slate-300"
                    )
              )}
            >
              <div className="pt-0.5">
                <input
                  type="checkbox"
                  checked={censorSensitive}
                  onChange={(e) => { setCensorSensitive(e.target.checked); setIsApplied(false); }}
                  className={cn(
                    "w-4 h-4 rounded cursor-pointer accent-blue-600",
                    isWinter && "shadow-[0_0_10px_#6fc3f5]"
                  )}
                />
              </div>
              <div className="flex-1 min-w-0">
                <div className="flex items-center gap-2 flex-wrap">
                  <span className={cn(
                    "font-bold text-xs flex items-center gap-1.5",
                    isWinter ? "winter-es" : "text-slate-900 dark:text-white"
                  )}>
                    <ShieldAlert size={14} className={censorSensitive ? (isWinter ? "text-[#c2710c]" : "text-amber-600 dark:text-amber-400") : "text-slate-400"} />
                    {isId ? 'Sensor Data Sensitif (JSON, YAML & Kredensial)' : 'Mask Sensitive Data (JSON, YAML & Secrets)'}
                  </span>
                  <span className={cn(
                    "text-[10px] font-bold px-1.5 py-0.5 rounded",
                    isWinter
                      ? censorSensitive
                        ? "bg-[#fde596] text-[#8a3b0c]"
                        : "bg-[#e0ebf4] text-[#4a7790]"
                      : censorSensitive 
                        ? "bg-amber-200/80 dark:bg-amber-900/60 text-amber-800 dark:text-amber-200" 
                        : "bg-slate-200 dark:bg-slate-700 text-slate-600 dark:text-slate-400"
                  )}>
                    {censorSensitive ? (isId ? 'Disensor' : 'Censored') : (isId ? 'No Sensor' : 'No Sensor')}
                  </span>
                </div>
                <p className={cn(
                  "text-[11px] mt-1 leading-relaxed",
                  isWinter ? "text-[#255473]" : "text-slate-600 dark:text-slate-400"
                )}>
                  {isId 
                    ? 'Otomatis menyamarkan API key, token, sandi, dan data sensitif pada format JSON & YAML demi keamanan publik. Hapus centang jika ingin membagikan data apa adanya.' 
                    : 'Automatically masks API keys, passwords, and sensitive fields in JSON & YAML blocks for public safety. Uncheck if you want to share data as-is without redaction.'}
                </p>
              </div>
            </div>

            {/* Generated URL Result Box */}
            {isApplied && generatedUrl && (
              <motion.div
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                className="p-4 rounded-2xl bg-emerald-50/70 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-800/60 space-y-2.5"
              >
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-1.5 text-xs font-bold text-emerald-700 dark:text-emerald-400">
                    <Check size={14} className="stroke-[3]" />
                    <span>{isId ? 'Tautan Siap Dibagikan!' : 'Link Ready to Share!'}</span>
                  </div>
                  <span className="text-[10px] font-mono uppercase bg-emerald-100 dark:bg-emerald-900/60 text-emerald-800 dark:text-emerald-200 px-2 py-0.5 rounded-md font-bold">
                    Mode: {selectedMode.toUpperCase()}
                  </span>
                </div>

                <div className="flex items-center gap-2">
                  <input
                    type="text"
                    readOnly
                    value={generatedUrl}
                    className="flex-1 text-xs bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl px-3 py-2 text-slate-700 dark:text-slate-300 font-mono truncate focus:outline-none select-all"
                  />
                  <button
                    onClick={handleCopyLink}
                    className="px-3 py-2 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-xs font-semibold flex items-center gap-1.5 transition-colors cursor-pointer shrink-0 shadow-xs"
                  >
                    {isCopied ? <Check size={14} /> : <Copy size={14} />}
                    <span>{isCopied ? (isId ? 'Tersalin!' : 'Copied!') : (isId ? 'Salin' : 'Copy')}</span>
                  </button>
                </div>

                <div className="flex items-center justify-between text-[11px] text-slate-500 dark:text-slate-400 pt-1">
                  <span>
                    {isId ? 'Cara mengaturnya lagi ada di setting bernama ' : 'Configure access anytime in setting named '}
                    <strong className="text-slate-700 dark:text-slate-200 font-semibold">"share chat"</strong>.
                  </span>
                  {typeof navigator !== 'undefined' && navigator.share && (
                    <button
                      onClick={handleNativeShare}
                      className="text-emerald-600 dark:text-emerald-400 font-semibold hover:underline inline-flex items-center gap-1 cursor-pointer"
                    >
                      <Share2 size={12} />
                      <span>{isId ? 'Kirim via Apps' : 'Share to apps'}</span>
                    </button>
                  )}
                </div>
              </motion.div>
            )}

            {/* Tulisan "Apa itu share chat" -> Mengarah ke faq.tmpa.my.id/ai-fitur/share-chat */}
            <div className="pt-2 flex items-center justify-center">
              <a
                href="https://faq.tmpa.my.id/ai-fitur/share-chat"
                target="_blank"
                rel="noopener noreferrer"
                className={cn(
                  "inline-flex items-center gap-1.5 text-xs transition-colors group cursor-pointer",
                  isWinter
                    ? "text-[#255473]"
                    : "text-slate-500 hover:text-blue-600 dark:text-slate-400 dark:hover:text-blue-400"
                )}
                title="FAQ Bluefox AI"
              >
                <HelpCircle size={14} className={cn(
                  "transition-colors",
                  isWinter ? "text-[#4f86a6]" : "text-slate-400 group-hover:text-blue-600 dark:group-hover:text-blue-400"
                )} />
                <span className={cn(
                  "underline underline-offset-4",
                  isWinter
                    ? "winter-es decoration-[#c3d3de]"
                    : "decoration-slate-300 dark:decoration-slate-700 group-hover:decoration-blue-500"
                )}>
                  {isId ? 'Apa itu share chat?' : 'What is share chat?'}
                </span>
                <ExternalLink size={11} className={cn(
                  "opacity-75 group-hover:opacity-100 transition-opacity",
                  isWinter && "text-[#4f86a6]"
                )} />
              </a>
            </div>
          </div>

          {/* Footer Action Buttons */}
          <div className={cn(
            "relative z-10 pt-4 pb-1 border-t flex items-center justify-between gap-3",
            isWinter ? "border-[#8cc0da]" : "border-slate-200 dark:border-slate-800"
          )}>
            <button
              onClick={onClose}
              className={cn(
                "px-5 py-2.5 text-xs font-semibold transition-colors cursor-pointer",
                isWinter
                  ? "winter-share-close rounded-2xl"
                  : "px-4 rounded-xl border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800"
              )}
            >
              {isId ? 'Tutup' : 'Close'}
            </button>

            <button
              onClick={handleApply}
              className={cn(
                "flex-1 max-w-[220px] flex items-center justify-center gap-2 px-5 py-2.5 text-xs font-bold transition-all shadow-md active:scale-95 cursor-pointer",
                isWinter
                  ? "winter-share-apply rounded-2xl"
                  : "max-w-[200px] bg-blue-600 hover:bg-blue-700 active:bg-blue-800 text-white rounded-xl"
              )}
            >
              <Check size={16} />
              <span>{isId ? 'Apply & Buat Link' : 'Apply & Generate'}</span>
            </button>
          </div>
        </motion.div>
      </div>
    </AnimatePresence>
  );
};
export default ShareChatModal;
