import { useState, useRef, useEffect, useCallback } from 'react';
import { Message, Connector, MediaAttachment, ChatSession, SearchSource } from './types';
import { ChatMessage } from './components/ChatMessage';
import { ChatInput } from './components/ChatInput';
import { LandingPage } from './components/LandingPage';
import { LoginPage } from './components/LoginPage';
import { VerifyPage } from './components/VerifyPage';
import { Sparkles, ChevronDown, ChevronUp, Cpu, Layers, Menu, Store, Globe, Settings, LogOut, Brain, Zap, Download, Search, ArrowDown, ArrowRight, Loader2, Eye, EyeOff, Lock, Check, Pin, PinOff, Trash2, MoreVertical, X, RotateCcw, SlidersHorizontal, Sliders, Copy, Link2, Image as ImageIcon, SquarePen, Home, Share2, Film, Users, Maximize2, Minimize2 } from 'lucide-react';
import { cn } from './lib/utils';
import { motion, AnimatePresence } from 'motion/react';
import { SplashScreen } from './components/SplashScreen';
import { SettingsModal } from './components/SettingsModal';
import { ShareChatModal } from './components/ShareChatModal';
import { ConnectorsModal } from './components/ConnectorsModal';
import { IntegrationsPage } from './components/IntegrationsPage';
import { MediaScreenViewer } from './components/MediaScreenViewer';
import { QuotaExceededModal } from './components/QuotaExceededModal';
import { UserGradientAvatar } from './components/UserGradientAvatar';
import { FileHistoryModal } from './components/FileHistoryModal';
import { MotionPanel } from './components/MotionPanel';
import { MotionManualModal } from './components/MotionManualModal';
import { MotionLoadingProgress } from './components/MotionLoadingProgress';
import { ChooseAccountModal } from './components/ChooseAccountModal';
import { PWAInstallButton } from './components/PWAInstallButton';
import { HalloweenEasterEgg, EasterEggType } from './components/HalloweenEasterEgg';
import { RoleBadgePill } from './components/RoleBadgePill';
import { BluefoxLiveModal } from './components/BluefoxLiveModal';
import { SessionExpiredModal } from './components/SessionExpiredModal';
import { LiveChatInvitePage } from './components/LiveChatInvitePage';
import { BluefoxLiveChatRoom } from './components/BluefoxLiveChatRoom';
import { AccountIceAnimation, AccountIceAnimationHandle } from './components/AccountIceAnimation';
import { WinterHomeScene } from './components/WinterHomeScene';
import { WinterOverlaySnow } from './components/WinterOverlaySnow';
import { WinterToast } from './components/WinterToast';
import { FrostPassModal } from './components/FrostPassModal';
import { 
  SavedAccount, 
  recordCurrentSession, 
  switchSavedAccount,
  getOrCreateDeviceId,
  registerAccountDeviceSession,
  getSavedAccounts,
  getUserRoleBadge,
  isUserAdmin,
  isUserCoAdmin,
  isUserKonco,
  hasWinterStyleAccess,
  hasSessionPassAccess,
  hasUnlimitedQuotaAccess
} from './lib/accountManager';
import { BLUEFOX_MOTION_SYSTEM_PROMPT, processUserInput, parseAiResponse, invokeMotionGenerator } from './lib/motion';
import { applyGtaBuffDiscount } from './lib/gtaSeasonPass';
import { useLanguage } from './lib/i18n';
import { 
  saveBase64ToLocalStorage, 
  getFileFromLocalStorage 
} from './lib/fileStorage';
import { 
  supabase, 
  exchangeSsoTicket, 
  listenToRealtimeMessages, 
  listenToBluefoxSessionMessages,
  sendMessageToSupabase, 
  loadChatHistory,
  getValidUUID,
  hasValidConfig,
  getUserLimits,
  resetUserLimits,
  consumeAiLimit,
  supabaseKey,
  invokeBluefoxProcessor,
  invokeProcessMedia,
  DEFAULT_MODELS,
  getModelDisplayName,
  createNewSession,
  fetchUserSessions,
  getUserSessions,
  saveChatTurn,
  sendChatMessage,
  saveMessage,
  loadChatSession,
  loadChatMessages,
  openChatRoom,
  getAllSessions,
  deleteChatSession,
  deleteSessionById,
  deleteSessionByTitle,
  getLoggedInUser,
  setCurrentSessionId as setSupabaseSessionId,
  ensureSessionExistsInSupabase,
  getModelLogoUrl,
  normalizeMediaUrls
} from './lib/supabase';
import { initTheme, parseThemeCommand } from './lib/theme';
import { getActiveMemories, saveActiveMemory, clearActiveMemories } from './lib/commands';
import { executeDualEngineSearch, detectSearchIntent, SearchModeType, BLUEFOX_SYSTEM_PROMPT } from './lib/search';
import { callFunctionCallingEdge } from './lib/mcpTools';
import { 
  getReasoningEffort, 
  getSmartSelectEffort, 
  SmartSelectLevel, 
  SMART_SELECT_CONFIG, 
  SMART_SELECT_STEPS 
} from './lib/reasoning';
import { safeSaveSessionsToLocal, autoPurgeMediaIfStorageFull } from './lib/storageManager';
import { ShareMode, parseSharedDataFromUrl, getSharedChatsRegistry } from './lib/shareChat';
import { censorSessionMessages } from './lib/sensitiveDataMasker';
import { getAppStyle, AppStyle, applyAppStyleToDocument, setAppStyle as saveAppStyle } from './lib/styleManager';
import { 
  isImageGenerationIntent, 
  extractImagePrompt, 
  expandImagePrompt, 
  checkImageGenQuota, 
  consumeImageGenQuota, 
  generateBluefoxImage 
} from './lib/imageGenerator';
import { isScriptCreationIntent } from './lib/scriptGate';

// Fungsi pembaca cookie domain bersama (.tmpa.my.id) secara aman per-cookie
function getSharedTmpaSession() {
  if (typeof document === 'undefined' || !document.cookie) return "";
  const name = "tmpa_session=";
  const ca = document.cookie.split(';');
  for (let i = 0; i < ca.length; i++) {
    const c = ca[i].trim();
    if (c.indexOf(name) === 0) {
      const rawVal = c.substring(name.length);
      try {
        return decodeURIComponent(rawVal);
      } catch {
        return rawVal;
      }
    }
  }
  return "";
}

// Fungsi untuk mengambil token dari cookie tmpa_session
function getTmpaSession() {
  return getSharedTmpaSession();
}

// Deduplikasi pertukaran tiket SSO lintas StrictMode / re-mount agar tidak terjadi race condition
const inFlightSsoTickets = new Map<string, Promise<{ activeUser: any; edgeData: any }>>();
const completedSsoTickets = new Map<string, { activeUser: any; edgeData: any }>();

function isJwtExpired(token?: string | null): boolean {
  if (!token || typeof token !== 'string') return true;
  const parts = token.split('.');
  if (parts.length !== 3) return false; // Non-JWT token: biarkan server memvalidasi
  try {
    const base64 = parts[1].replace(/-/g, '+').replace(/_/g, '/');
    const padded = base64 + '='.repeat((4 - (base64.length % 4)) % 4);
    const payload = JSON.parse(atob(padded));
    if (typeof payload?.exp === 'number') {
      return payload.exp * 1000 <= Date.now() + 5000;
    }
    return false;
  } catch {
    return false;
  }
}

async function withAuthTimeout<T>(promise: PromiseLike<T>, ms: number, fallback: T): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      Promise.resolve(promise),
      new Promise<T>((resolve) => {
        timer = setTimeout(() => resolve(fallback), ms);
      }),
    ]);
  } finally {
    if (timer) clearTimeout(timer);
  }
}

export const TMPA_RELOGIN_URL =
  'https://account.tmpa.my.id/account?client_id=bluefox&device_id=11933592-92e8-4000-a2e9-b398d2aba5ca&redirect_uri=https%3A%2F%2Fbluefox.tmpa.my.id%2Fticket';

const TMPA_POST_LOGIN_REDIRECT_KEY = 'tmpa_post_login_redirect';

function parseLiveChatRoute(pathname: string): { mode: 'invite' | 'room'; roomId: string } | null {
  if (!pathname) return null;
  const inviteMatch = pathname.match(/^\/invite\/live-chat\/([^/?#]+)/i);
  if (inviteMatch?.[1]) {
    try {
      return { mode: 'invite', roomId: decodeURIComponent(inviteMatch[1]) };
    } catch {
      return { mode: 'invite', roomId: inviteMatch[1] };
    }
  }
  const roomMatch = pathname.match(/^\/live-chat\/([^/?#]+)/i);
  if (roomMatch?.[1]) {
    try {
      return { mode: 'room', roomId: decodeURIComponent(roomMatch[1]) };
    } catch {
      return { mode: 'room', roomId: roomMatch[1] };
    }
  }
  return null;
}

function parseFrostPassRoute(pathname: string): 'pass' | 'mini-game' | null {
  if (!pathname) return null;
  const clean = pathname.replace(/\/+$/, '').toLowerCase();
  if (clean === '/frost-pass/mini-game') return 'mini-game';
  if (clean === '/frost-pass') return 'pass';
  return null;
}

export function redirectToTmpaRelogin() {
  if (typeof window !== 'undefined') {
    window.location.href = TMPA_RELOGIN_URL;
  }
}

export function redirectToSSO() {
  const ACCOUNT_SSO_URL = 'https://account.tmpa.my.id/sso/authorize';
  const CLIENT_ID = 'bluefox-chat';
  
  let REDIRECT_URI = 'https://bluefox.tmpa.my.id/ticket';
  if (typeof window !== 'undefined') {
    if (window.location.hostname === 'chat.tmpa.my.id') {
      REDIRECT_URI = 'https://chat.tmpa.my.id/ticket';
    } else if (window.location.hostname.includes('tmpa.my.id')) {
      REDIRECT_URI = `${window.location.origin}/ticket`;
    } else if (window.location.origin) {
      REDIRECT_URI = `${window.location.origin}/ticket`;
    }
  }

  const deviceId = getOrCreateDeviceId();

  const ssoUrl = new URL(ACCOUNT_SSO_URL);
  ssoUrl.searchParams.set('client_id', CLIENT_ID);
  ssoUrl.searchParams.set('redirect_uri', REDIRECT_URI);
  ssoUrl.searchParams.set('device_id', deviceId);

  console.log("🔄 [SSO Redirect] Mengarahkan ke:", ssoUrl.toString());
  window.location.href = ssoUrl.toString();
}

/**
 * Mengubah baris dari tabel message_bluefox (yang menyimpan user_message dan ai_response per turn)
 * menjadi urutan Message[] untuk UI obrolan.
 */
function parseBluefoxMessages(rows: any[]): Message[] {
  const result: Message[] = [];
  if (!Array.isArray(rows)) return result;

  rows.forEach((item: any, idx: number) => {
    const remoteMediaUrls = normalizeMediaUrls(item.media_url, item.image_url);
    const hydratedAttachments: MediaAttachment[] = [];
    const seenUrls = new Set<string>();

    if (item.attachments && Array.isArray(item.attachments) && item.attachments.length > 0) {
      item.attachments.forEach((att: any) => {
        const localData = att.local_id ? getFileFromLocalStorage(att.local_id) : null;
        const attType = att.type || (att.name?.endsWith('.pdf') ? 'document' : 'image');
        const resolvedUrl = localData?.base64 || att.url || '';

        // Jika gambar tidak punya data lokal dan DB punya media_url, hindari placeholder gambar kosong
        if (attType === 'image' && !resolvedUrl && remoteMediaUrls.length > 0) {
          return;
        }

        if (resolvedUrl) {
          seenUrls.add(resolvedUrl);
        }
        hydratedAttachments.push({
          id: att.local_id || att.id,
          name: att.name || 'Lampiran',
          type: attType,
          size: att.size || 0,
          url: resolvedUrl,
          textContent: att.textContent,
          pageCount: att.pageCount
        });
      });
    }

    remoteMediaUrls.forEach((url, urlIdx) => {
      if (!seenUrls.has(url)) {
        seenUrls.add(url);
        hydratedAttachments.push({
          id: `media_url_${item.id || idx}_${urlIdx}`,
          name: remoteMediaUrls.length > 1 ? `Frame ${urlIdx + 1}` : 'Media',
          type: 'image',
          size: 0,
          url
        });
      }
    });

    const mediaItems: MediaAttachment[] | undefined =
      hydratedAttachments.length > 0 ? hydratedAttachments : undefined;

    // Format Baru: Kolom user_message & ai_response (disimpan sekaligus per chat turn)
    if (item.user_message !== undefined || item.ai_response !== undefined) {
      if (item.user_message) {
        result.push({
          id: `${item.id || idx}_u`,
          role: 'user',
          text: item.user_message,
          media: mediaItems
        });
      }
      if (item.ai_response) {
        result.push({
          id: `${item.id || idx}_a`,
          role: 'model',
          text: item.ai_response
        });
      }
    } else if (item.content) {
      // Kompatibilitas format legacy jika ada
      result.push({
        id: item.id?.toString() || `${Date.now()}_${idx}`,
        role: (item.sender === 'assistant' || item.sender === 'model') ? 'model' : 'user',
        text: item.content || '',
        media: mediaItems
      });
    }
  });

  return result;
}

export { BLUEFOX_MODELS } from './lib/supabase';
export type SupportedModel = 'agnes-3.0-flash' | 'agnes-2.5-flash' | 'glm-4.7-flash';

export default function App() {
  const { lang, changeLanguage, t } = useLanguage();
  
  // Ambil sesi obrolan yang tersimpan seketika dari localStorage
  const [chatSessions, setChatSessions] = useState<ChatSession[]>(() => {
    if (typeof window !== 'undefined') {
      try {
        const saved = localStorage.getItem('tmpa_chat_sessions');
        if (saved) return JSON.parse(saved);
      } catch (e) {
        console.error("Failed to parse sessions", e);
      }
    }
    return [];
  });

  // Tentukan session id yang aktif seketika
  // KEBUTUHAN 6: Jika lebih dari 20 menit user tidak buka website, otomatis design chat buka yang baru
  const [currentSessionId, setCurrentSessionId] = useState<string | null>(() => {
    if (typeof window !== 'undefined') {
      try {
        const lastActiveStr = localStorage.getItem('tmpa_last_active_timestamp');
        if (lastActiveStr) {
          const lastActive = parseInt(lastActiveStr, 10);
          if (Number.isFinite(lastActive) && Date.now() - lastActive > 20 * 60 * 1000) {
            localStorage.removeItem('tmpa_last_active_session_id');
            return null;
          }
        }
        const lastId = localStorage.getItem('tmpa_last_active_session_id');
        if (lastId) return lastId;
      } catch {}
    }
    return null;
  });

  // Tentukan pesan awal seketika sesuai session yang aktif (reset jika > 20 menit)
  const [messages, setMessages] = useState<Message[]>(() => {
    if (typeof window !== 'undefined') {
      try {
        const lastActiveStr = localStorage.getItem('tmpa_last_active_timestamp');
        if (lastActiveStr) {
          const lastActive = parseInt(lastActiveStr, 10);
          if (Number.isFinite(lastActive) && Date.now() - lastActive > 20 * 60 * 1000) {
            return [];
          }
        }
        const lastId = localStorage.getItem('tmpa_last_active_session_id');
        if (lastId) {
          const saved = localStorage.getItem('tmpa_chat_sessions');
          if (saved) {
            const sessions: ChatSession[] = JSON.parse(saved);
            const active = sessions.find(s => s.id === lastId);
            if (active && active.messages) return active.messages;
          }
        }
      } catch {}
    }
    return [];
  });

  // State untuk Media Screen Viewer Fullscreen (/screen-:id)
  const [fullscreenMedia, setFullscreenMedia] = useState<MediaAttachment | null>(null);

  const [selectedModel, setSelectedModel] = useState<SupportedModel>(() => {
    try {
      if (localStorage.getItem('tmpa_vision_active') === 'true') {
        return 'agnes-3.0-flash';
      }
      const saved = localStorage.getItem('tmpa_selected_model');
      if (saved === 'agnes-3.0-flash' || saved === 'agnes-2.5-flash' || saved === 'glm-4.7-flash') {
        return saved as SupportedModel;
      }
      if (saved === 'agnes-2.0-flash' || saved === 'bluefox_pro' || saved === 'bluefox-pro' || saved === 'pro') {
        return 'agnes-3.0-flash';
      }
      if (saved === 'tencent-hy3-free' || saved === 'bluefox_standard' || saved === 'bluefox-standard' || saved === 'tmpa_v1' || saved === 'jev' || saved === 'standard') {
        return 'agnes-2.5-flash';
      }
      if (saved === 'deepseek-v4.1-flash-free' || saved === 'laguna-s-2.1' || saved === 'bluefox_dilo' || saved === 'bluefox-dilo' || saved === 'dilo' || saved === 'longcat-2.0-free') {
        return 'glm-4.7-flash';
      }
    } catch {}
    return 'agnes-2.5-flash';
  });
  const [isVisionActive, setIsVisionActive] = useState<boolean>(() => {
    try {
      return localStorage.getItem('tmpa_vision_active') === 'true';
    } catch {
      return false;
    }
  });
  const [isModelSelectorOpen, setIsModelSelectorOpen] = useState(false);
  const [isVisionSelectorOpen, setIsVisionSelectorOpen] = useState(false);
  const [visionLockedNotice, setVisionLockedNotice] = useState<string | null>(null);
  const [isSettingsOpen, setIsSettingsOpen] = useState(false);
  const [isConnectorsModalOpen, setIsConnectorsModalOpen] = useState(false);
  const [isFileHistoryOpen, setIsFileHistoryOpen] = useState(false);



  // State for Bluefox Motion (Animasi visual berbasis kode)
  const [isMotionPanelOpen, setIsMotionPanelOpen] = useState(false);
  const [activeMotionCode, setActiveMotionCode] = useState<string>('');
  const [isMotionManualModalOpen, setIsMotionManualModalOpen] = useState(false);
  const [isMotionLoading, setIsMotionLoading] = useState<boolean>(false);
  const [isMotionFinalizing, setIsMotionFinalizing] = useState<boolean>(false);
  const [selectedMotionModel, setSelectedMotionModel] = useState<string>(() => {
    try {
      const saved = localStorage.getItem('tmpa_motion_model');
      if (!saved) return 'agnes-2.5-flash';
      return saved;
    } catch {
      return 'agnes-2.5-flash';
    }
  });
  const motionFinalizeResolverRef = useRef<(() => void) | null>(null);



  const handleManualMotionSubmit = (code: string, note?: string) => {
    // 2.A: Mode Opsi Kode Manual (Langsung bungkus ke tag renderer tanpa panggil AI)
    const processResult = processUserInput(code, true);
    if (processResult.type === 'RENDER_MOTION' && processResult.code) {
      const motionCode = processResult.code;
      const userTitle = note?.trim() || (lang === 'id' ? 'Animasi Kode Manual' : 'Manual Motion Code');

      const userMessageId = Date.now().toString();
      const userMsg: Message = {
        id: userMessageId,
        role: 'user',
        text: `\`\`\`html\n${motionCode}\n\`\`\``
      };

      const aiMessageId = (Date.now() + 1).toString();
      const aiReplyText = lang === 'id'
        ? `Berikut adalah visualisasi animasi untuk **${userTitle}** yang langsung dirender ke iframe:\n\n[BLUEFOX_MOTION]\n${motionCode}\n[/BLUEFOX_MOTION]`
        : `Here is the live animation visualization for **${userTitle}** rendered into the iframe:\n\n[BLUEFOX_MOTION]\n${motionCode}\n[/BLUEFOX_MOTION]`;

      const aiMsg: Message = {
        id: aiMessageId,
        role: 'model',
        text: aiReplyText,
        motionCode: motionCode,
        isManualMotion: true
      };

      const nextMessages = [...messages, userMsg, aiMsg];
      setMessages(nextMessages);

      // Otomatis buka panel samping & suntikkan kode ke iframe srcdoc
      setActiveMotionCode(motionCode);
      setIsMotionPanelOpen(true);

      const convId = currentSessionId || getValidUUID(null);
      if (!currentSessionId) {
        setCurrentSessionId(convId);
      }

      saveChatTurn(convId, userMsg.text, aiReplyText).catch(() => {});
      saveSessionsToLocal(
        chatSessions.map(s => s.id === convId ? { ...s, messages: nextMessages, updatedAt: Date.now() } : s)
      );
    }
  };


  
  // State for Long-Press (1s) Chat Session Action Modal & Toast
  const [contextMenuSession, setContextMenuSession] = useState<ChatSession | null>(null);
  const [showActionToast, setShowActionToast] = useState<string | null>(null);
  const longPressTimeoutRef = useRef<NodeJS.Timeout | null>(null);
  const isLongPressRef = useRef<boolean>(false);

  const [connectors, setConnectors] = useState<Connector[]>([
    { id: '1', name: 'Google Drive', description: 'Akses dan kelola file dokumen', isActive: false, isConfigured: false },
    { id: '2', name: 'Google Calendar', description: 'Lihat dan kelola jadwal acara', isActive: false, isConfigured: false },
    { id: '3', name: 'Google Sheets', description: 'Akses dan baca spreadsheet', isActive: false, isConfigured: false },
    { id: '4', name: 'Google Slides', description: 'Akses presentasi Google', isActive: false, isConfigured: false },
    { id: '5', name: 'Google Gmail', description: 'Baca dan kirim email', isActive: false, isConfigured: false },
  ]);

  const toggleConnector = (id: string) => {
    setConnectors(prev => prev.map(c => c.id === id ? { ...c, isActive: !c.isActive } : c));
  };

  const handleEnableVision = () => {
    setIsVisionActive(true);
    setSelectedModel('agnes-3.0-flash');
    try {
      localStorage.setItem('tmpa_vision_active', 'true');
      localStorage.setItem('tmpa_selected_model', 'agnes-3.0-flash');
    } catch {}
    setIsVisionSelectorOpen(false);
  };

  const handleDisableVision = () => {
    setIsVisionActive(false);
    try {
      localStorage.setItem('tmpa_vision_active', 'false');
    } catch {}
    setIsVisionSelectorOpen(false);
  };

  const handleSelectModel = (modelId: SupportedModel) => {
    if (isVisionActive && modelId !== 'agnes-3.0-flash') {
      setVisionLockedNotice("Mode Vision sedang aktif: Model dikunci ke Bluefox Pro (agnes-3.0-flash). Nonaktifkan Vision di menu Vision jika ingin memilih model lain.");
      setTimeout(() => setVisionLockedNotice(null), 4000);
      return;
    }
    setSelectedModel(modelId);
    
    // Sesuaikan effort sesuai aturan router baru:
    // - GLM: Terkunci ke 'auto'
    // - Agnes 2.5: Low, Medium, High (clamp max -> high)
    // - Agnes 3.0: Low, Medium, High, Max
    if (modelId === 'glm-4.7-flash') {
      setSmartSelectLevel('auto');
    } else if (modelId === 'agnes-2.5-flash') {
      if (smartSelectLevel === 'max') {
        setSmartSelectLevel('high');
      }
    }

    try {
      localStorage.setItem('tmpa_selected_model', modelId);
      localStorage.setItem('tmpa_model_mode', 'bluefox');
    } catch {}
    setIsModelSelectorOpen(false);
    setShowActionToast(lang === 'id' 
      ? `Beralih ke model ${getModelDisplayName(modelId)}` 
      : `Switched to ${getModelDisplayName(modelId)}`);
    setTimeout(() => setShowActionToast(null), 2500);
  };

  const [dbLimits, setDbLimits] = useState<{ used5h: number; usedWeekly: number } | null>(null);

  // Status Mode Development / No Limit dari localStorage browser
  const [isDevMode, setIsDevMode] = useState<boolean>(() => {
    if (typeof window !== 'undefined') {
      return localStorage.getItem('tmpa_dev_mode') === 'true';
    }
    return false;
  });

  // Status Gaya Tampilan Aplikasi (Normal vs Blue Rilis vs winter 2026 bluefox)
  const [appStyle, setAppStyle] = useState<AppStyle>(() => getAppStyle());

  useEffect(() => {
    applyAppStyleToDocument(appStyle);
  }, [appStyle]);

  useEffect(() => {
    const syncDevMode = () => {
      if (isUserKonco()) {
        try { localStorage.removeItem('tmpa_dev_mode'); } catch {}
        setIsDevMode(false);
        return;
      }
      setIsDevMode(localStorage.getItem('tmpa_dev_mode') === 'true');
    };
    const syncAppStyle = () => {
      const nextStyle = getAppStyle();
      setAppStyle(nextStyle);
      applyAppStyleToDocument(nextStyle);
    };
    window.addEventListener('storage', syncDevMode);
    window.addEventListener('storage', syncAppStyle);
    window.addEventListener('tmpa_app_style_changed', syncAppStyle);
    return () => {
      window.removeEventListener('storage', syncDevMode);
      window.removeEventListener('storage', syncAppStyle);
      window.removeEventListener('tmpa_app_style_changed', syncAppStyle);
    };
  }, []);

  const isBlueRilis = appStyle === 'blue_rilis';
  const isWinter = appStyle === 'winter_2026_bluefox';

  const [usageEvents, setUsageEvents] = useState<{h: number, w: number, ts: number}[]>(() => {
    try {
      return JSON.parse(localStorage.getItem('ai_usage_events') || '[]');
    } catch {
      return [];
    }
  });

  const getUsage = () => {
    if (dbLimits) {
      return {
        hourly: Math.min(100, Math.max(0, dbLimits.used5h)),
        weekly: Math.min(100, Math.max(0, dbLimits.usedWeekly)),
      };
    }

    return { 
      hourly: 0, 
      weekly: 0 
    };
  };

  const usage = getUsage();

  const updateUsage = (
    model: string, 
    isVision?: boolean, 
    searchMode?: 'standard' | 'advanced' | 'map_standard' | 'map_advanced'
  ) => {
    const isKoncoUser = isUserKonco(user);
    // Abaikan dan jangan rekam pemotongan kuota jika Mode Development atau Co-admin No Limit aktif (nonaktif untuk Konco)
    if (!isKoncoUser && (isDevMode || hasUnlimitedQuotaAccess(user) || (typeof window !== 'undefined' && localStorage.getItem('tmpa_dev_mode') === 'true'))) {
      return;
    }

    let h = 0, w = 0;
    const m = (model || '').toLowerCase();
    if (m.includes('glm') || m.includes('dilo') || m.includes('deepseek') || m.includes('laguna') || m.includes('longcat')) {
      // Bluefox Dilo (glm-4.7-flash): 5 jam: 2%, seminggu: 2%
      h = 2;
      w = 2;
    } else if (m.includes('2.5') || m.includes('standard') || m.includes('standar') || m.includes('tencent') || m.includes('jev') || m.includes('v1')) {
      // Bluefox Standard (agnes-2.5-flash): 5 jam: 2%, seminggu: 3%
      h = 2;
      w = 3;
    } else {
      // Bluefox Pro (agnes-3.0-flash / default)
      if (isVision) {
        h = 5; // Bluefox Pro Vision: 5 jam: 5%, seminggu: 7%
        w = 7;
      } else {
        h = 3; // Bluefox Pro: 5 jam: 3%, seminggu: 4%
        w = 4;
      }
    }

    if (searchMode) {
      if (searchMode === 'advanced') {
        h += 5;
        w += 3;
      } else if (searchMode === 'standard') {
        h += 3;
        w += 2;
      } else if (searchMode === 'map_advanced') {
        h += 7;
        w += 4;
      } else if (searchMode === 'map_standard') {
        h += 6;
        w += 3;
      }
    }
    
    const finalH = isKoncoUser ? Number((h * 0.5).toFixed(2)) : applyGtaBuffDiscount(h);
    const finalW = isKoncoUser ? Number((w * 0.5).toFixed(2)) : applyGtaBuffDiscount(w);

    const newEvent = { h: finalH, w: finalW, ts: Date.now() };
    const now = Date.now();
    const oneWeekAgo = now - 7 * 24 * 60 * 60 * 1000;
    const nextEvents = [...usageEvents.filter(e => e.ts > oneWeekAgo), newEvent];
    
    setUsageEvents(nextEvents);
    localStorage.setItem('ai_usage_events', JSON.stringify(nextEvents));
  };


  const [errorState, setErrorState] = useState<string | null>(null);
  const [toastMessage, setToastMessage] = useState<string | null>(null);
  const [smartSelectLevel, setSmartSelectLevel] = useState<SmartSelectLevel>('auto');
  const [isSmartSelectOpen, setIsSmartSelectOpen] = useState(false);
  const reasoningMode: 'standar' | 'penalaran' = smartSelectLevel === 'high' ? 'penalaran' : 'standar';
  const [quotaModalInfo, setQuotaModalInfo] = useState<{
    isOpen: boolean;
    title?: string;
    message?: string;
    used5h?: number;
    usedWeekly?: number;
  }>({
    isOpen: false,
  });

  const showToast = (msg: string) => {
    setToastMessage(msg);
    setTimeout(() => {
      setToastMessage(null);
    }, 3500);
  };

  const handleResetLimits = async () => {
    if (isUserKonco(user)) {
      const msg = lang === 'id'
        ? 'Reset dev dinonaktifkan untuk akun Konco. Kuota dikelola langsung melalui Supabase (diskon 50%).'
        : 'Dev reset is disabled for Konco accounts. Quota is enforced directly via Supabase (50% discount).';
      showToast(msg);
      return;
    }
    setUsageEvents([]);
    localStorage.setItem('ai_usage_events', '[]');
    setDbLimits({ used5h: 0, usedWeekly: 0 });
    
    let targetUserId = user?.id;
    if (!targetUserId) {
      try {
        const { data: authData } = await supabase.auth.getUser();
        if (authData?.user?.id) targetUserId = authData.user.id;
      } catch {}
    }
    if (!targetUserId) {
      try {
        const { data: sessionData } = await supabase.auth.getSession();
        if (sessionData?.session?.user?.id) targetUserId = sessionData.session.user.id;
      } catch {}
    }

    if (targetUserId) {
      await resetUserLimits(targetUserId);
    }
    showToast(lang === 'id' ? 'Kuota dan limit penggunaan AI berhasil direset ke 0% (Dev Mode)!' : 'Usage limits successfully reset to 0% (Dev Mode)!');
    setShowActionToast(lang === 'id' ? 'Limit AI direset ke 0% (Dev Mode)' : 'AI limits reset to 0% (Dev Mode)');
    setTimeout(() => setShowActionToast(null), 3000);
  };
  const isReasoningSelectorOpen = isSmartSelectOpen;
  const setIsReasoningSelectorOpen = setIsSmartSelectOpen;
  const [searchQuery, setSearchQuery] = useState('');
  const [customInstruction, setCustomInstruction] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [isBluefoxLiveOpen, setIsBluefoxLiveOpen] = useState(false);
  const [mediaUploadWaitMessage, setMediaUploadWaitMessage] = useState<string | null>(null);
  const [isShareModalOpen, setIsShareModalOpen] = useState(false);
  const [sharedAccessMode, setSharedAccessMode] = useState<ShareMode | null>(null);
  const [showSplash, setShowSplash] = useState<boolean>(() => {
    if (typeof window !== 'undefined') {
      const hasExistingSession = localStorage.getItem('tmpa_chat_sessions') || localStorage.getItem('tmpa_last_active_session_id') || localStorage.getItem('tmpa_user_profile');
      const isSpecialRoute = window.location.pathname.startsWith('/screen-') || 
        window.location.pathname.startsWith('/share-') ||
        window.location.hash.includes('share-') ||
        window.location.search.includes('share=') ||
        window.location.pathname.startsWith('/verify') || 
        window.location.pathname.startsWith('/ticket') ||
        window.location.search.includes('ticket=') ||
        window.location.search.includes('access_token=') ||
        window.location.hash.includes('access_token=') ||
        window.location.pathname.startsWith('/integrations') ||
        window.location.pathname.startsWith('/invite/live-chat/') ||
        window.location.pathname.startsWith('/live-chat/') ||
        parseFrostPassRoute(window.location.pathname) !== null;
      if (hasExistingSession || isSpecialRoute) return false;
    }
    return true;
  });

  const [liveChatRoomId, setLiveChatRoomId] = useState<string | null>(() => {
    if (typeof window !== 'undefined') {
      return parseLiveChatRoute(window.location.pathname)?.roomId || null;
    }
    return null;
  });
  const [isCreatingLiveChat, setIsCreatingLiveChat] = useState<boolean>(false);
  const [liveChatPopup, setLiveChatPopup] = useState<{
    isOpen: boolean;
    roomId: string | null;
    inviteUrl: string;
    copied: boolean;
    error: string | null;
  }>({
    isOpen: false,
    roomId: null,
    inviteUrl: '',
    copied: false,
    error: null,
  });

  const [frostPassView, setFrostPassView] = useState<'pass' | 'mini-game'>(() => {
    if (typeof window !== 'undefined') {
      return parseFrostPassRoute(window.location.pathname) || 'pass';
    }
    return 'pass';
  });

  const [appState, setAppState] = useState<'landing' | 'login' | 'chat' | 'verify' | 'integrations' | 'live-chat-invite' | 'live-chat-room' | 'frost-pass'>(() => {
    if (typeof window !== 'undefined') {
      const currentPath = window.location.pathname;
      if (currentPath.startsWith('/verify')) return 'verify';
      if (currentPath.startsWith('/settings/integrations') || currentPath.startsWith('/integrations')) return 'integrations';
      const liveChatRoute = parseLiveChatRoute(currentPath);
      if (liveChatRoute?.mode === 'invite') return 'live-chat-invite';
      if (liveChatRoute?.mode === 'room') return 'live-chat-room';
      if (parseFrostPassRoute(currentPath)) return 'landing';
      const isShareRoute = currentPath === '/share' || 
        currentPath.startsWith('/share') ||
        currentPath.startsWith('/share-') || 
        window.location.hash.includes('share-') ||
        window.location.search.includes('share=');
      if (isShareRoute) return 'chat';
    }
    return 'landing';
  });
  const [user, setUser] = useState<any>(null);
  const [userTier, setUserTier] = useState<string>('Loading...');
  const [sessionLostModal, setSessionLostModal] = useState<{
    isOpen: boolean;
    reason: 'session_lost' | 'login_required';
  }>({ isOpen: false, reason: 'session_lost' });
  const isManualLogoutRef = useRef(false);
  const hadActiveSessionRef = useRef(false);
  const roleBadge = getUserRoleBadge(user);
  const isAdminBadge = roleBadge === 'admin';
  const isCoAdmin = isUserCoAdmin(user);
  const isKonco = isUserKonco(user);
  const canUseWinter = hasWinterStyleAccess(user);
  const hasNoLimit = isKonco ? false : (isDevMode || hasUnlimitedQuotaAccess(user));
  // Validasi limit: Sumber kebenaran utama adalah tabel public.user_limits di database Supabase.
  // Pengguna HANYA diblokir jika data tabel used_5h >= 100 ATAU used_weekly >= 100.
  // Jika Mode Development atau Co-admin No Limit aktif (bukan Konco), limit tidak pernah memblokir user.
  const isUsageLimitReached = hasNoLimit
    ? false
    : Boolean(dbLimits && (dbLimits.used5h >= 100 || dbLimits.usedWeekly >= 100));
  const [authChecking, setAuthChecking] = useState(true);

  // Hapus tautan Dev Mode lokal otomatis untuk akun Konco
  useEffect(() => {
    if (!authChecking && isKonco) {
      try {
        localStorage.removeItem('tmpa_dev_mode');
      } catch {}
      setIsDevMode(false);
    }
  }, [authChecking, isKonco]);

  useEffect(() => {
    if (!authChecking && !canUseWinter && appStyle === 'winter_2026_bluefox') {
      saveAppStyle('normal');
      setAppStyle('normal');
      applyAppStyleToDocument('normal');
    } else if (!authChecking && isKonco && appStyle === 'blue_rilis') {
      saveAppStyle('winter_2026_bluefox');
      setAppStyle('winter_2026_bluefox');
      applyAppStyleToDocument('winter_2026_bluefox');
    }
  }, [authChecking, canUseWinter, isKonco, appStyle]);
  const [authError, setAuthError] = useState<string | null>(null);
  const [isSyncingSSO, setIsSyncingSSO] = useState(false);
  const [syncStatus, setSyncStatus] = useState('Mendeteksi parameter SSO...');
  const [isScrolledUp, setIsScrolledUp] = useState(false);
  const [isSidebarOpen, setIsSidebarOpen] = useState(false);
  const [isHistoryFullScreen, setIsHistoryFullScreen] = useState(false);
  const [isMenuLoadMoreOpen, setIsMenuLoadMoreOpen] = useState(false);
  const [isChooseAccountOpen, setIsChooseAccountOpen] = useState(false);
  const [activeHalloweenEasterEgg, setActiveHalloweenEasterEgg] = useState<EasterEggType>(null);
  const messagesEndRef = useRef<HTMLDivElement>(null);
  const abortControllerRef = useRef<AbortController | null>(null);
  const isUserStoppedRef = useRef(false);
  const typewriterIntervalRef = useRef<any>(null);
  const isExchangingRef = useRef(false);
  const accountPanelRef = useRef<HTMLDivElement>(null);
  const accountContentRef = useRef<HTMLDivElement>(null);
  const accountIceAnimRef = useRef<AccountIceAnimationHandle>(null);

  // Rekam akun aktif saat ini ke daftar akun lokal perangkat (localStorage)
  useEffect(() => {
    if (user) {
      hadActiveSessionRef.current = true;
      setSessionLostModal(prev => (prev.isOpen ? { isOpen: false, reason: 'session_lost' } : prev));
      recordCurrentSession(user, userTier);
    }
  }, [user, userTier]);

  // KEBUTUHAN 6: Pelacak Keaktifan Pengguna & Reset Sesi Obrolan Baru jika > 20 Menit Tidak Dibuka
  useEffect(() => {
    if (typeof window === 'undefined') return;
    document.title = 'Bluefox';

    const updateLastActive = () => {
      try {
        localStorage.setItem('tmpa_last_active_timestamp', Date.now().toString());
      } catch {}
    };

    updateLastActive();
    const interval = setInterval(updateLastActive, 30000); // interval per 30 detik

    const handleVisibilityOrFocus = () => {
      if (!document.hidden) {
        try {
          const lastActiveStr = localStorage.getItem('tmpa_last_active_timestamp');
          if (lastActiveStr) {
            const lastActive = parseInt(lastActiveStr, 10);
            if (Number.isFinite(lastActive) && Date.now() - lastActive > 20 * 60 * 1000) {
              // Lebih dari 20 menit: Buka sesi chat baru otomatis
              console.log('[Inactivity Reset]: Lebih dari 20 menit tidak aktif, membuka desain chat baru.');
              startNewChat();
            }
          }
        } catch {}
        updateLastActive();
      }
    };

    window.addEventListener('beforeunload', updateLastActive);
    document.addEventListener('visibilitychange', handleVisibilityOrFocus);
    window.addEventListener('focus', handleVisibilityOrFocus);

    return () => {
      clearInterval(interval);
      window.removeEventListener('beforeunload', updateLastActive);
      document.removeEventListener('visibilitychange', handleVisibilityOrFocus);
      window.removeEventListener('focus', handleVisibilityOrFocus);
    };
  }, []);

  // Dynamic Crawler Indexing & Robots Directive enforcement (PRD 2.0)
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const currentPath = window.location.pathname.toLowerCase();
    const isDisallowedRoute = /^\/(ticket|verify|media-viewer|api|invite|live-chat)(\/|$)/.test(currentPath);

    let robotsMeta = document.querySelector('meta[name="robots"]') as HTMLMetaElement | null;
    if (!robotsMeta) {
      robotsMeta = document.createElement('meta');
      robotsMeta.name = 'robots';
      document.head.appendChild(robotsMeta);
    }

    if (isDisallowedRoute) {
      robotsMeta.content = 'noindex, nofollow';
    } else {
      robotsMeta.content = 'index, follow';
    }

    // Dynamic Canonical URL & OG:URL based on actual pathname
    let canonicalLink = document.querySelector('link[rel="canonical"]') as HTMLLinkElement | null;
    if (!canonicalLink) {
      canonicalLink = document.createElement('link');
      canonicalLink.rel = 'canonical';
      document.head.appendChild(canonicalLink);
    }
    const cleanOrigin = window.location.origin || 'https://bluefox.tmpa.my.id';
    canonicalLink.href = `${cleanOrigin}${window.location.pathname}`;

    let ogUrlMeta = document.querySelector('meta[property="og:url"]') as HTMLMetaElement | null;
    if (ogUrlMeta) {
      ogUrlMeta.content = `${cleanOrigin}${window.location.pathname}`;
    }
  }, [appState]);

  const handleLandingStart = async () => {
    if (user) {
      setAppState('chat');
      return;
    }
    
    try {
      const { data: { session }, error } = await supabase.auth.getSession();
      if (!error && session && session.user) {
        setUser(session.user);
        setAppState('chat');
        return;
      }
    } catch (err) {
      console.warn("Gagal cek session saat klik Start:", err);
    }

    // Arahkan ke halaman verifikasi sesi Bluefox (/verify) di domain TMPA
    if (typeof window !== 'undefined') {
      if (window.location.hostname === 'bluefox.tmpa.my.id') {
        window.location.href = 'https://bluefox.tmpa.my.id/verify';
        return;
      } else if (window.location.hostname.includes('tmpa.my.id')) {
        window.location.href = `${window.location.origin}/verify`;
        return;
      }
    }

    // Akun guest dihapus: wajib login via account.tmpa.my.id
    setSessionLostModal({ isOpen: true, reason: 'login_required' });
  };

  const handleLogout = async () => {
    isManualLogoutRef.current = true;
    hadActiveSessionRef.current = false;
    try {
      await supabase.auth.signOut();
    } catch (err) {
      console.error("Gagal signOut manual:", err);
    }
    setUser(null);
    setSessionLostModal({ isOpen: false, reason: 'session_lost' });
    setAppState('landing');
    setTimeout(() => {
      isManualLogoutRef.current = false;
    }, 1000);
  };

  // Handler Berpindah Akun Instan dari Popup Bottom Sheet
  const handleSwitchAccount = async (account: SavedAccount) => {
    setShowActionToast(lang === 'id' ? `Beralih ke ${account.email}...` : `Switching to ${account.email}...`);
    try {
      const res = await switchSavedAccount(account);
      if (res.success) {
        const { data: authData } = await supabase.auth.getUser();
        if (authData?.user) {
          setUser(authData.user);
          try {
            const limits = await getUserLimits(authData.user.id);
            if (limits) {
              setDbLimits({
                used5h: limits.used_5h,
                usedWeekly: limits.used_weekly,
              });
            }
          } catch {}
          fetchUserSessions();
        } else {
          setUser({
            id: account.id,
            email: account.email,
            user_metadata: { full_name: account.name }
          } as any);
        }
        setShowActionToast(lang === 'id' ? `Berhasil masuk sebagai ${account.name || account.email}` : `Logged in as ${account.name || account.email}`);
        setTimeout(() => setShowActionToast(null), 2500);
      } else {
        setShowActionToast(lang === 'id' ? 'Gagal beralih akun. Silakan login kembali.' : 'Failed to switch account.');
        setTimeout(() => setShowActionToast(null), 3000);
      }
    } catch (err: any) {
      console.error("Gagal beralih akun:", err);
      setShowActionToast(lang === 'id' ? 'Gagal beralih akun' : 'Failed to switch account');
      setTimeout(() => setShowActionToast(null), 2500);
    }
  };

  const handleAddAccount = () => {
    // 1. Cek apakah ada akun lain di penyimpanan lokal perangkat
    const localAccounts = getSavedAccounts(user, userTier);
    const otherAccounts = localAccounts.filter(a => a.id !== user?.id && a.email !== user?.email);
    if (otherAccounts.length > 0) {
      setShowActionToast(lang === 'id' ? `Ditemukan ${otherAccounts.length} akun lain di perangkat ini.` : `Found ${otherAccounts.length} other accounts.`);
      setTimeout(() => setShowActionToast(null), 2500);
      setIsChooseAccountOpen(true);
    } else {
      // 2. Jika belum ada akun lain, buka alur penambahan akun dengan tmpa_device_id
      redirectToSSO();
    }
  };

  const handleCreateAccount = () => {
    // Proses sama seperti saat user pertama kali masuk (SSO dengan tmpa_device_id)
    redirectToSSO();
  };

  const sortSessions = (sessions: ChatSession[]) => {
    // Deduplikasi ketat berdasarkan ID sesi agar tidak ada sesi duplikat di sidebar
    const seen = new Set<string>();
    const unique: ChatSession[] = [];
    for (const s of sessions) {
      if (!s || !s.id) continue;
      if (!seen.has(s.id)) {
        seen.add(s.id);
        unique.push(s);
      }
    }
    return unique.sort((a, b) => {
      if (a.isPinned && !b.isPinned) return -1;
      if (!a.isPinned && b.isPinned) return 1;
      return (b.updatedAt || 0) - (a.updatedAt || 0);
    });
  };

  const saveSessionsToLocal = (sessions: ChatSession[]) => {
    const sorted = sortSessions(sessions);
    setChatSessions(sorted);
    safeSaveSessionsToLocal(sorted);
  };

  const startNewChat = () => {
    // 1. Hentikan pemrosesan AI jika sedang berjalan
    if (abortControllerRef.current) {
      abortControllerRef.current.abort();
      abortControllerRef.current = null;
    }
    isUserStoppedRef.current = true;
    if (typewriterIntervalRef.current) {
      clearInterval(typewriterIntervalRef.current);
      typewriterIntervalRef.current = null;
    }
    setIsLoading(false);
    setErrorState(null);

    // 2. Kosongkan riwayat percakapan dan reset ID sesi
    setMessages([]);
    setCurrentSessionId(null);
    setSupabaseSessionId(null);

    // 3. Bersihkan cache sesi aktif di localStorage
    try {
      localStorage.removeItem('tmpa_last_active_session_id');
    } catch {}

    // 4. Tutup sidebar
    setIsSidebarOpen(false);
  };

  const loadSession = async (sessionId: string) => {
    if (!sessionId) return;
    setIsSidebarOpen(false);

    if (abortControllerRef.current) {
      abortControllerRef.current.abort();
      abortControllerRef.current = null;
    }
    setIsLoading(false);
    setErrorState(null);

    setCurrentSessionId(sessionId);
    setSupabaseSessionId(sessionId);
    try {
      localStorage.setItem('tmpa_last_active_session_id', sessionId);
    } catch {}

    // 1. Bersihkan layar UI chat dan TAMPILKAN ulang seluruh data dari Supabase
    try {
      const dbMsgs = await openChatRoom(sessionId);
      const hydratedMessages = parseBluefoxMessages(dbMsgs);
      if (hydratedMessages && hydratedMessages.length > 0) {
        setMessages(hydratedMessages);
        return;
      }
    } catch (err) {
      console.warn("Gagal openChatRoom dari Supabase:", err);
    }

    // Fallback jika sudah ada di cache lokal
    const session = chatSessions.find(s => s.id === sessionId);
    if (session && session.messages && session.messages.length > 0) {
      setMessages(session.messages);
      if (session.model) {
        setSelectedModel(session.model as any);
      }
    } else {
      setMessages([]);
    }

    // Pastikan ID sesi ini terdaftar di chatSessions agar tidak terbagi dua saat pengguna mengirim chat
    setChatSessions((prev) => {
      if (prev.some(s => s.id === sessionId)) return prev;
      return sortSessions([
        {
          id: sessionId,
          title: session?.title || 'Percakapan',
          messages: session?.messages || [],
          updatedAt: Date.now(),
          model: (session?.model as any) || 'agnes-2.5-flash',
          isPinned: false
        },
        ...prev
      ]);
    });
  };

  // Sinkronisasi Sesi & Seluruh Isi Chat Lintas Perangkat langsung dari Supabase (tanpa membajak room aktif)
  const syncSessionsFromSupabase = useCallback(async (options?: { preferredSessionId?: string | null; isInitialMount?: boolean }) => {
    try {
      const dbSessions = await fetchUserSessions();
      if (dbSessions && dbSessions.length > 0) {
        const formatted: ChatSession[] = dbSessions.map((s: any) => ({
          id: s.id,
          title: s.title || 'Percakapan',
          messages: [],
          updatedAt: s.updated_at ? new Date(s.updated_at).getTime() : Date.now(),
          model: 'agnes-2.5-flash',
          isPinned: false
        }));

        setChatSessions((prev) => {
          const pinnedMap = new Map(prev.filter(p => p.isPinned).map(p => [p.id, true]));
          const prevMessagesMap = new Map(prev.map(p => [p.id, p.messages || []]));
          const combined = formatted.map(f => ({
            ...f,
            isPinned: pinnedMap.has(f.id),
            messages: prevMessagesMap.get(f.id) || []
          }));
          return sortSessions(combined);
        });

        // Buka sesi HANYA jika diminta secara eksplisit via preferredSessionId ATAU saat pertama kali aplikasi dibuka dengan sesi tersimpan
        if (options?.preferredSessionId && dbSessions.some((s: any) => s.id === options.preferredSessionId)) {
          await loadSession(options.preferredSessionId);
        } else if (options?.isInitialMount) {
          const savedLastId = typeof window !== 'undefined' ? localStorage.getItem('tmpa_last_active_session_id') : null;
          if (savedLastId && dbSessions.some((s: any) => s.id === savedLastId)) {
            await loadSession(savedLastId);
          }
        }
      }
    } catch (err) {
      console.warn("Gagal sinkronisasi sesi dari Supabase:", err);
    }
  }, []);

  // Handler buka Bluefox Live untuk semua akun (cek batas kuota seperti chat AI biasa)
  const handleOpenBluefoxLive = useCallback(() => {
    if (isUsageLimitReached) {
      setQuotaModalInfo({
        isOpen: true,
        title: lang === 'id' ? 'Batas Penggunaan Tercapai' : 'Usage Limit Reached',
        message:
          lang === 'id'
            ? 'Batas kuota 5 Jam atau Mingguan Anda telah mencapai 100%. Silakan tunggu siklus reset atau gunakan Reset Kuota untuk melanjutkan.'
            : 'Your 5-hour or weekly quota limit has reached 100%.',
        used5h: dbLimits?.used5h ?? usage.hourly,
        usedWeekly: dbLimits?.usedWeekly ?? usage.weekly,
      });
      return;
    }
    setIsBluefoxLiveOpen(true);
  }, [dbLimits, isUsageLimitReached, lang, usage.hourly, usage.weekly]);

  // Pemotongan dan validasi kuota setiap giliran Bluefox Live memakai aturan yang sama dengan chat AI biasa
  const handleConsumeLiveTurnLimit = useCallback(
    async (modelId: string): Promise<{ allowed: boolean; message?: string }> => {
      const isKoncoUser = isUserKonco(user);
      const isDevModeLocal =
        !isKoncoUser && typeof window !== 'undefined' && localStorage.getItem('tmpa_dev_mode') === 'true';
      const isCoAdminQuotaBypass = !isKoncoUser && (isUserCoAdmin(user) || hasUnlimitedQuotaAccess(user));

      if (!isKoncoUser && (isDevModeLocal || isDevMode || isCoAdminQuotaBypass)) {
        return { allowed: true };
      }

      let userUuid = user?.id;
      if (!userUuid) {
        try {
          const {
            data: { user: authUser },
          } = await supabase.auth.getUser();
          userUuid = authUser?.id;
        } catch {}
      }

      if (userUuid) {
        const limitResult = await consumeAiLimit(userUuid, modelId || 'agnes-2.5-flash', false);

        if (limitResult.isSessionMissing) {
          setIsBluefoxLiveOpen(false);
          setUser(null);
          setSessionLostModal({ isOpen: true, reason: 'session_lost' });
          return {
            allowed: false,
            message:
              limitResult.message ||
              (lang === 'id'
                ? 'Sesi login Anda tidak ditemukan. Silakan login kembali ke TMPA.'
                : 'Your login session was lost. Please log back in.'),
          };
        }

        if (limitResult.isLimitExceeded) {
          const limitMsg =
            limitResult.message ||
            (lang === 'id'
              ? 'Batas penggunaan kuota Anda telah tercapai.'
              : 'Your usage limit has been reached.');
          setIsBluefoxLiveOpen(false);
          setErrorState(limitMsg);
          setQuotaModalInfo({
            isOpen: true,
            title: lang === 'id' ? 'Batas Penggunaan Tercapai' : 'Usage Limit Reached',
            message: limitMsg,
            used5h: limitResult.used_5h ?? 100,
            usedWeekly: limitResult.used_weekly ?? 100,
          });
          return { allowed: false, message: limitMsg };
        }

        if (limitResult.used_5h !== undefined || limitResult.used_weekly !== undefined) {
          setDbLimits({
            used5h: limitResult.used_5h ?? 0,
            usedWeekly: limitResult.used_weekly ?? 0,
          });
        }

        if (limitResult.isDevMode && !isKoncoUser) {
          setIsDevMode(true);
        }
      } else if (usage.hourly >= 100 || usage.weekly >= 100) {
        const limitMsg =
          lang === 'id'
            ? 'Batas penggunaan kuota Anda telah tercapai.'
            : 'Your usage limit has been reached.';
        setIsBluefoxLiveOpen(false);
        setQuotaModalInfo({
          isOpen: true,
          title: lang === 'id' ? 'Batas Penggunaan Tercapai' : 'Usage Limit Reached',
          message: limitMsg,
          used5h: usage.hourly,
          usedWeekly: usage.weekly,
        });
        return { allowed: false, message: limitMsg };
      }

      updateUsage(modelId || 'agnes-2.5-flash', false);
      return { allowed: true };
    },
    [isDevMode, lang, usage.hourly, usage.weekly, user]
  );

  // Sinkronkan sesi & pesan dari Mode Live ke tampilan Chat Biasa (session_bluefox & message_bluefox)
  const handleSyncLiveSessionToChat = useCallback(
    async (targetSessionId: string) => {
      if (!targetSessionId) return;
      try {
        setCurrentSessionId(targetSessionId);
        setSupabaseSessionId(targetSessionId);
        try {
          localStorage.setItem('tmpa_last_active_session_id', targetSessionId);
        } catch {}

        const [dbSessions, dbMsgs] = await Promise.all([
          fetchUserSessions(),
          openChatRoom(targetSessionId),
        ]);
        const hydratedMessages = parseBluefoxMessages(dbMsgs);
        setMessages(hydratedMessages);

        setChatSessions((prev) => {
          const pinnedMap = new Map(prev.filter((p) => p.isPinned).map((p) => [p.id, true]));
          const prevMessagesMap = new Map(prev.map((p) => [p.id, p.messages || []]));
          const formatted: ChatSession[] = (dbSessions || []).map((s: any) => ({
            id: s.id,
            title: s.title || 'Percakapan',
            messages:
              s.id === targetSessionId
                ? hydratedMessages
                : prevMessagesMap.get(s.id) || [],
            updatedAt: s.updated_at ? new Date(s.updated_at).getTime() : Date.now(),
            model: 'agnes-2.5-flash',
            isPinned: pinnedMap.has(s.id),
          }));

          if (!formatted.some((s) => s.id === targetSessionId)) {
            formatted.unshift({
              id: targetSessionId,
              title: hydratedMessages.find((m) => m.role === 'user')?.text.slice(0, 45) || 'Live Voice',
              messages: hydratedMessages,
              updatedAt: Date.now(),
              model: 'agnes-2.5-flash',
              isPinned: pinnedMap.has(targetSessionId),
            });
          }

          const sorted = sortSessions(formatted);
          safeSaveSessionsToLocal(sorted);
          return sorted;
        });
      } catch (err) {
        console.warn('Gagal menyinkronkan sesi Live ke chat biasa:', err);
      }
    },
    []
  );

  useEffect(() => {
    initTheme();
    const saved = localStorage.getItem('tmpa_chat_sessions');
    if (saved) {
      try {
        setChatSessions(JSON.parse(saved));
      } catch (e) {
        console.error("Failed to parse sessions", e);
      }
    }

    // Muat daftar sesi dari database Supabase (tabel session_bluefox milik user)
    syncSessionsFromSupabase({ isInitialMount: true });

    const savedInstruction = localStorage.getItem('tmpa_custom_instruction');
    if (savedInstruction) {
      setCustomInstruction(savedInstruction);
    }

    let isCancelled = false;

    const syncUserProfileInBackground = (activeUser: any) => {
      if (!activeUser?.id) return;
      (async () => {
        try {
          const userEmail = activeUser.email || '';
          const userName = activeUser.user_metadata?.full_name || activeUser.name || activeUser.email?.split('@')[0] || 'TMPA User';
          const userId = activeUser.id;
          await withAuthTimeout(
            supabase
              .from('users')
              .upsert(
                [{ email: userEmail, nama: userName, user_id: userId, id: userId }],
                { onConflict: 'email' }
              ),
            4000,
            null as any
          );
        } catch (uErr) {
          console.warn("Gagal upsert user:", uErr);
        }

        try {
          const profilRes: any = await withAuthTimeout(
            supabase
              .from('users')
              .select('plan')
              .eq('id', activeUser.id)
              .single(),
            4000,
            null as any
          );
          if (!isCancelled && profilRes?.data?.plan) {
            setUserTier(String(profilRes.data.plan).toUpperCase());
          } else if (!isCancelled) {
            setUserTier("FREE (DEFAULT)");
          }
        } catch {
          if (!isCancelled) setUserTier("FREE (DEFAULT)");
        }
      })();
    };

    const hydrateAuthenticatedUser = async (activeUser: any, tokens?: { access_token?: string; refresh_token?: string }) => {
      if (isCancelled || !activeUser) return;
      hadActiveSessionRef.current = true;
      setSessionLostModal({ isOpen: false, reason: 'session_lost' });
      setAuthError(null);
      setUser(activeUser);

      let resolvedRouteHandled = false;
      try {
        const pendingRedirect = localStorage.getItem(TMPA_POST_LOGIN_REDIRECT_KEY);
        if (pendingRedirect && pendingRedirect.startsWith('/')) {
          localStorage.removeItem(TMPA_POST_LOGIN_REDIRECT_KEY);
          const pendingLiveChat = parseLiveChatRoute(pendingRedirect);
          const pendingFrostRoute = parseFrostPassRoute(pendingRedirect);
          if (pendingLiveChat) {
            window.history.replaceState({}, document.title, pendingRedirect);
            setLiveChatRoomId(pendingLiveChat.roomId);
            setAppState(pendingLiveChat.mode === 'invite' ? 'live-chat-invite' : 'live-chat-room');
            resolvedRouteHandled = true;
          } else if (pendingFrostRoute) {
            if (hasSessionPassAccess(activeUser)) {
              const targetUrl = pendingFrostRoute === 'mini-game' ? '/frost-pass/mini-game' : '/frost-pass';
              window.history.replaceState({}, document.title, targetUrl);
              setFrostPassView(pendingFrostRoute);
              setAppState('frost-pass');
            } else {
              window.history.replaceState({}, document.title, window.location.origin + '/');
              setAppState('chat');
              setShowActionToast('Frost Pass hanya tersedia untuk badge Admin, Co-admin, dan Konco.');
              setTimeout(() => setShowActionToast(null), 3500);
            }
            resolvedRouteHandled = true;
          }
        }
      } catch {}

      if (!resolvedRouteHandled) {
        const activeLiveChat = parseLiveChatRoute(window.location.pathname);
        const activeFrostRoute = parseFrostPassRoute(window.location.pathname);
        if (activeLiveChat) {
          setLiveChatRoomId(activeLiveChat.roomId);
          setAppState(activeLiveChat.mode === 'invite' ? 'live-chat-invite' : 'live-chat-room');
        } else if (activeFrostRoute) {
          if (hasSessionPassAccess(activeUser)) {
            setFrostPassView(activeFrostRoute);
            setAppState('frost-pass');
          } else {
            window.history.replaceState({}, document.title, window.location.origin + '/');
            setAppState('chat');
            setShowActionToast('Frost Pass hanya tersedia untuk badge Admin, Co-admin, dan Konco.');
            setTimeout(() => setShowActionToast(null), 3500);
          }
        } else {
          if (window.location.pathname.startsWith('/ticket')) {
            window.history.replaceState({}, document.title, window.location.origin + '/');
          }
          setAppState('chat');
        }
      }

      try {
        localStorage.setItem('tmpa_user_profile', JSON.stringify({
          id: activeUser.id,
          email: activeUser.email,
          user_metadata: activeUser.user_metadata,
          name: activeUser.user_metadata?.full_name || activeUser.name || activeUser.email?.split('@')[0]
        }));
      } catch {}

      try {
        let resolvedTokens = tokens;
        if (!resolvedTokens?.access_token) {
          const { data: currentSessData } = await withAuthTimeout(
            supabase.auth.getSession(),
            2500,
            { data: { session: null }, error: null } as any
          );
          if (currentSessData?.session) {
            resolvedTokens = {
              access_token: currentSessData.session.access_token,
              refresh_token: currentSessData.session.refresh_token,
            };
          }
        }
        registerAccountDeviceSession(activeUser, resolvedTokens, userTier);
      } catch {}

      syncUserProfileInBackground(activeUser);
      syncSessionsFromSupabase({ isInitialMount: true });
    };

    async function checkAuthAndCallback() {
      try {
        setAuthChecking(true);
        const urlParams = new URLSearchParams(window.location.search);
        const hashParams = new URLSearchParams(window.location.hash.replace(/^#/, ''));
        const currentPath = window.location.pathname;
        const cleanRootUrl = window.location.origin + '/';

        // 0. CEK RUTE /verify (VerifyPage)
        if (currentPath.startsWith('/verify') || urlParams.get('page') === 'verify' || urlParams.get('view') === 'verify') {
          if (!isCancelled) {
            setAppState('verify');
            setAuthChecking(false);
            setShowSplash(false);
          }
          return;
        }

        // 0.1 CEK RUTE /settings/integrations atau /integrations (IntegrationsPage)
        if (
          currentPath.startsWith('/settings/integrations') || 
          currentPath.startsWith('/integrations') ||
          urlParams.get('page') === 'integrations' || 
          urlParams.get('view') === 'integrations'
        ) {
          if (!isCancelled) {
            setAppState('integrations');
            setAuthChecking(false);
            setShowSplash(false);
          }
          return;
        }

        // 1. TANGKAP PARAMETER TIKET SSO (?ticket=... ATAU #ticket=... ATAU PATH /ticket)
        const ticketParam = (urlParams.get('ticket') || hashParams.get('ticket') || '').trim();
        const tokenHashParam = (urlParams.get('token_hash') || hashParams.get('token_hash') || '').trim();
        const isTicketPath = currentPath.startsWith('/ticket') || urlParams.has('ticket') || hashParams.has('ticket');

        if (ticketParam) {
          setIsSyncingSSO(true);
          setSyncStatus(lang === 'id' ? 'Memverifikasi sesi Anda...' : 'Verifying your session...');

          try {
            let result = completedSsoTickets.get(ticketParam);

            if (!result) {
              let exchangePromise = inFlightSsoTickets.get(ticketParam);
              if (!exchangePromise) {
                exchangePromise = (async () => {
                  const edgeData = await exchangeSsoTicket(ticketParam);

                  let activeUser: any = null;
                  let sessionTokens: { access_token?: string; refresh_token?: string } | undefined;

                  // 1a. Jika Edge Function mengembalikan token_hash
                  if (edgeData?.token_hash) {
                    const preferredType = (edgeData.type as any) || 'magiclink';
                    let { data: authData, error: verifyError } = await supabase.auth.verifyOtp({
                      token_hash: edgeData.token_hash,
                      type: preferredType,
                    });

                    if (verifyError && preferredType !== 'email') {
                      const retryOtp = await supabase.auth.verifyOtp({
                        token_hash: edgeData.token_hash,
                        type: 'email',
                      });
                      if (!retryOtp.error && retryOtp.data?.user) {
                        authData = retryOtp.data;
                        verifyError = null;
                      }
                    }

                    if (!verifyError && authData?.user) {
                      activeUser = authData.user;
                      if (authData.session) {
                        sessionTokens = {
                          access_token: authData.session.access_token,
                          refresh_token: authData.session.refresh_token,
                        };
                      }
                    } else if (!edgeData?.session) {
                      throw verifyError || new Error('Gagal memverifikasi token_hash SSO.');
                    }
                  }

                  // 1b. Jika Edge Function mengembalikan session (atau token_hash fallback ke session)
                  if (!activeUser && edgeData?.session?.access_token) {
                    const accTok = String(edgeData.session.access_token).trim();
                    const refTok = String(edgeData.session.refresh_token || '').trim();
                    if (refTok) {
                      const { data: sessionData, error: sessionErr } = await supabase.auth.setSession({
                        access_token: accTok,
                        refresh_token: refTok,
                      });
                      if (!sessionErr && sessionData?.user) {
                        activeUser = sessionData.user;
                        sessionTokens = { access_token: accTok, refresh_token: refTok };
                      }
                    }
                    if (!activeUser) {
                      const { data: userData } = await supabase.auth.getUser(accTok);
                      if (userData?.user) {
                        activeUser = userData.user;
                        sessionTokens = { access_token: accTok, refresh_token: refTok };
                      }
                    }
                  }

                  // 1c. Simpan profil pengguna lokal jika ada
                  if (edgeData?.user_profile) {
                    try {
                      localStorage.setItem('tmpa_user_profile', JSON.stringify(edgeData.user_profile));
                    } catch {}
                  }

                  // 1d. Fallback: cek session aktif atau payload user
                  if (!activeUser) {
                    const { data: { user: fetchedUser } } = await supabase.auth.getUser();
                    activeUser = fetchedUser || edgeData?.user || edgeData?.user_profile || null;
                  }

                  if (!activeUser) {
                    throw new Error('Gagal memperoleh data user dari tiket SSO.');
                  }

                  const resolved = { activeUser, edgeData, sessionTokens };
                  completedSsoTickets.set(ticketParam, resolved);
                  return resolved;
                })().finally(() => {
                  inFlightSsoTickets.delete(ticketParam);
                });

                inFlightSsoTickets.set(ticketParam, exchangePromise);
              }

              result = await exchangePromise;
            }

            if (isCancelled) return;

            if (result?.activeUser) {
              setSyncStatus(lang === 'id' ? 'Selesai! Membuka ruang chat...' : 'Done! Opening chat...');
              window.history.replaceState({}, document.title, cleanRootUrl);
              await hydrateAuthenticatedUser(result.activeUser, (result as any).sessionTokens);
              return;
            }
          } catch (ticketErr: any) {
            if (isCancelled) return;
            console.error("Gagal melakukan exchange tiket SSO di Bluefox:", ticketErr);
            window.history.replaceState({}, document.title, cleanRootUrl);
            const friendlyErr = isUserAdmin()
              ? `[Bluefox Login / Supabase] ${ticketErr?.message || 'Tiket SSO tidak valid'}`
              : (lang === 'id'
                  ? 'Verifikasi login belum berhasil atau tiket sudah kedaluwarsa. Silakan login kembali ke TMPA.'
                  : 'Login verification failed or ticket expired. Please log back in to TMPA.');
            setErrorState(friendlyErr);
            setAuthError(friendlyErr);
            setUser(null);
            setAppState('landing');
            return;
          } finally {
            if (!isCancelled) {
              setIsSyncingSSO(false);
            }
          }
        }

        // 1b. Tangkap token_hash langsung jika ada di URL
        if (tokenHashParam) {
          setIsSyncingSSO(true);
          setSyncStatus(lang === 'id' ? 'Memverifikasi sesi Anda...' : 'Verifying your session...');
          try {
            const { data: authData, error: verifyErr } = await supabase.auth.verifyOtp({
              token_hash: tokenHashParam,
              type: (urlParams.get('type') as any) || 'magiclink',
            });
            if (!verifyErr && authData?.user && !isCancelled) {
              window.history.replaceState({}, document.title, cleanRootUrl);
              await hydrateAuthenticatedUser(authData.user, authData.session ? {
                access_token: authData.session.access_token,
                refresh_token: authData.session.refresh_token,
              } : undefined);
              return;
            }
          } catch (e) {
            console.warn("Gagal verifikasi token_hash URL:", e);
          } finally {
            if (!isCancelled) setIsSyncingSSO(false);
          }
        }

        // 2. Tangkap token dari URL (access_token & refresh_token jika ada di query atau hash)
        const accessToken = urlParams.get('access_token') || hashParams.get('access_token');
        const refreshToken = urlParams.get('refresh_token') || hashParams.get('refresh_token');

        if (accessToken) {
          setIsSyncingSSO(true);
          setSyncStatus(lang === 'id' ? 'Menyinkronkan sesi Anda...' : 'Syncing your session...');
          
          try {
            let activeUser: any = null;
            const accTok = accessToken.trim();
            const refTok = (refreshToken || '').trim();

            if (refTok) {
              const { data, error: sessionError } = await withAuthTimeout(
                supabase.auth.setSession({
                  access_token: accTok,
                  refresh_token: refTok,
                }),
                5000,
                { data: { user: null }, error: null } as any
              );
              if (!sessionError && data?.user) {
                activeUser = data.user;
              }
            }

            if (!activeUser && !isJwtExpired(accTok)) {
              const { data: userData } = await withAuthTimeout(
                supabase.auth.getUser(accTok),
                4000,
                { data: { user: null }, error: null } as any
              );
              if (userData?.user) activeUser = userData.user;
            }

            if (isCancelled) return;

            if (activeUser) {
              window.history.replaceState({}, document.title, cleanRootUrl);
              await hydrateAuthenticatedUser(activeUser, { access_token: accTok, refresh_token: refTok });
              return;
            }
          } catch (e: any) {
            console.error("Gagal menukarkan token URL dengan Supabase:", e);
          } finally {
            if (!isCancelled) setIsSyncingSSO(false);
          }
        }

        // 3. Coba cari di cookie klien 'tmpa_session' (cookie domain bersama .tmpa.my.id)
        const clientCookieToken = getSharedTmpaSession();
        if (clientCookieToken) {
          try {
            let parsedAccessToken = clientCookieToken;
            let parsedRefreshToken = '';
            
            if (clientCookieToken.trim().startsWith('{')) {
              try {
                const cookieObj = JSON.parse(clientCookieToken);
                parsedAccessToken = cookieObj.access_token || cookieObj.accessToken || '';
                parsedRefreshToken = cookieObj.refresh_token || cookieObj.refreshToken || '';
              } catch (e) {
                console.warn("Gagal parse JSON dari cookie tmpa_session:", e);
                parsedAccessToken = '';
              }
            }

            const cleanAccess = parsedAccessToken.trim();
            const cleanRefresh = parsedRefreshToken.trim();
            const canTryCookie = Boolean(cleanAccess) && (!isJwtExpired(cleanAccess) || Boolean(cleanRefresh));

            if (canTryCookie) {
              let cookieUser: any = null;
              if (cleanRefresh) {
                const { data: sessData, error: sessErr } = await withAuthTimeout(
                  supabase.auth.setSession({
                    access_token: cleanAccess,
                    refresh_token: cleanRefresh,
                  }),
                  4500,
                  { data: { user: null }, error: null } as any
                );
                if (!sessErr && sessData?.user) {
                  cookieUser = sessData.user;
                }
              } else if (!isJwtExpired(cleanAccess)) {
                const { data: userData } = await withAuthTimeout(
                  supabase.auth.getUser(cleanAccess),
                  4000,
                  { data: { user: null }, error: null } as any
                );
                if (userData?.user) cookieUser = userData.user;
              }

              if (isCancelled) return;
              if (cookieUser) {
                if (isTicketPath) {
                  window.history.replaceState({}, document.title, cleanRootUrl);
                }
                await hydrateAuthenticatedUser(cookieUser, { access_token: cleanAccess, refresh_token: cleanRefresh });
                return;
              }
            }
          } catch (sessErr: any) {
            console.error("Gagal inisialisasi sesi via cookie tmpa_session:", sessErr);
          }
        }

        // 4. Coba cari sesi lokal Supabase (cepat, tanpa blocking lama)
        try {
          const { data: { session }, error } = await withAuthTimeout(
            supabase.auth.getSession(),
            4000,
            { data: { session: null }, error: null } as any
          );

          if (isCancelled) return;

          if (!error && session?.user) {
            if (!isJwtExpired(session.access_token)) {
              if (isTicketPath) {
                window.history.replaceState({}, document.title, cleanRootUrl);
              }
              await hydrateAuthenticatedUser(session.user, {
                access_token: session.access_token,
                refresh_token: session.refresh_token,
              });
              return;
            }
            if (session.refresh_token) {
              const { data: refreshed } = await withAuthTimeout(
                supabase.auth.refreshSession(),
                4500,
                { data: { session: null }, error: null } as any
              );
              if (isCancelled) return;
              if (refreshed?.session?.user) {
                if (isTicketPath) {
                  window.history.replaceState({}, document.title, cleanRootUrl);
                }
                await hydrateAuthenticatedUser(refreshed.session.user, {
                  access_token: refreshed.session.access_token,
                  refresh_token: refreshed.session.refresh_token,
                });
                return;
              }
            }
          }
        } catch (localSessErr) {
          console.warn("Gagal mendapatkan sesi lokal:", localSessErr);
        }

        // 4b. Pulihkan sesi dari akun tersimpan HANYA jika token masih valid atau punya refresh token terpisah (maks 2 kandidat)
        try {
          const selectedRaw = localStorage.getItem('tmpa_selected_account');
          const savedRaw = localStorage.getItem('tmpa_saved_accounts');
          const seenTokens = new Set<string>();
          const candidates: Array<{ accessToken: string; refreshToken: string }> = [];

          const pushCandidate = (accToken?: string, refToken?: string) => {
            if (!accToken || seenTokens.has(accToken)) return;
            const cleanRef = (refToken || '').trim();
            const hasDistinctRefresh = Boolean(cleanRef && cleanRef !== accToken);
            if (isJwtExpired(accToken) && !hasDistinctRefresh) return;
            seenTokens.add(accToken);
            candidates.push({ accessToken: accToken, refreshToken: cleanRef });
          };

          if (selectedRaw) {
            const parsedSel = JSON.parse(selectedRaw);
            pushCandidate(parsedSel?.access_token, parsedSel?.refresh_token);
          }
          if (savedRaw) {
            const parsedList = JSON.parse(savedRaw);
            if (Array.isArray(parsedList)) {
              for (const acc of parsedList) {
                pushCandidate(acc?.accessToken, acc?.refreshToken);
                if (candidates.length >= 2) break;
              }
            }
          }

          for (const cand of candidates.slice(0, 2)) {
            if (isCancelled) return;
            if (cand.refreshToken) {
              const { data: restoredData, error: restoreErr } = await withAuthTimeout(
                supabase.auth.setSession({
                  access_token: cand.accessToken,
                  refresh_token: cand.refreshToken,
                }),
                3500,
                { data: { user: null }, error: null } as any
              );
              if (isCancelled) return;
              if (!restoreErr && restoredData?.user) {
                if (isTicketPath) {
                  window.history.replaceState({}, document.title, cleanRootUrl);
                }
                await hydrateAuthenticatedUser(restoredData.user, {
                  access_token: cand.accessToken,
                  refresh_token: cand.refreshToken,
                });
                return;
              }
            } else if (!isJwtExpired(cand.accessToken)) {
              const { data: userData } = await withAuthTimeout(
                supabase.auth.getUser(cand.accessToken),
                3500,
                { data: { user: null }, error: null } as any
              );
              if (isCancelled) return;
              if (userData?.user) {
                if (isTicketPath) {
                  window.history.replaceState({}, document.title, cleanRootUrl);
                }
                await hydrateAuthenticatedUser(userData.user, {
                  access_token: cand.accessToken,
                  refresh_token: cand.refreshToken,
                });
                return;
              }
            }
          }
        } catch (restoreSavedErr) {
          console.warn("Gagal memulihkan sesi dari akun lokal:", restoreSavedErr);
        }

        if (isCancelled) return;

        // Jika berada di /ticket tanpa tiket & belum ada sesi aktif, bersihkan URL atau minta login TMPA
        if (isTicketPath) {
          window.history.replaceState({}, document.title, cleanRootUrl);
          setUser(null);
          setAppState('landing');
          setSessionLostModal({ isOpen: true, reason: 'login_required' });
          return;
        }

        // 5. TIDAK ADA SESI: AKUN GUEST DIHAPUS.
        const hasLocalSessions = localStorage.getItem('tmpa_chat_sessions');
        const lastSessionId = localStorage.getItem('tmpa_last_active_session_id');
        const savedProfile = localStorage.getItem('tmpa_user_profile');
        const savedAccount = localStorage.getItem('tmpa_selected_account');
        const savedAccountsList = localStorage.getItem('tmpa_saved_accounts');
        const hadPriorSessionTraces = Boolean(
          (hasLocalSessions && hasLocalSessions !== '[]') ||
          lastSessionId ||
          savedProfile ||
          savedAccount ||
          (savedAccountsList && savedAccountsList !== '[]')
        );

        const currentLiveChatRoute = parseLiveChatRoute(window.location.pathname);
        if (currentLiveChatRoute?.mode === 'invite') {
          setUser(null);
          setLiveChatRoomId(currentLiveChatRoute.roomId);
          setAppState('live-chat-invite');
          return;
        }
        if (currentLiveChatRoute?.mode === 'room') {
          try {
            localStorage.setItem(TMPA_POST_LOGIN_REDIRECT_KEY, window.location.pathname);
          } catch {}
          setUser(null);
          setAppState('landing');
          setSessionLostModal({ isOpen: true, reason: 'login_required' });
          return;
        }
        const currentFrostRoute = parseFrostPassRoute(window.location.pathname);
        if (currentFrostRoute) {
          try {
            localStorage.setItem(
              TMPA_POST_LOGIN_REDIRECT_KEY,
              currentFrostRoute === 'mini-game' ? '/frost-pass/mini-game' : '/frost-pass'
            );
          } catch {}
          setUser(null);
          setAppState('landing');
          setSessionLostModal({ isOpen: true, reason: 'login_required' });
          return;
        }

        setUser(null);
        setAppState('landing');
        if (hadPriorSessionTraces) {
          console.warn("Sesi akun tidak ditemukan atau berakhir. Meminta login kembali ke TMPA.");
          setSessionLostModal({ isOpen: true, reason: 'session_lost' });
        } else {
          console.log("Tidak ada sesi terdeteksi. Menampilkan Landing Page.");
        }
      } catch (err: any) {
        if (isCancelled) return;
        console.error("Gagal verifikasi sesi utama:", err);
        const currentLiveChatRoute = parseLiveChatRoute(window.location.pathname);
        if (currentLiveChatRoute?.mode === 'invite') {
          setUser(null);
          setLiveChatRoomId(currentLiveChatRoute.roomId);
          setAppState('live-chat-invite');
          return;
        }
        const currentFrostRouteCatch = parseFrostPassRoute(window.location.pathname);
        if (currentFrostRouteCatch) {
          try {
            localStorage.setItem(
              TMPA_POST_LOGIN_REDIRECT_KEY,
              currentFrostRouteCatch === 'mini-game' ? '/frost-pass/mini-game' : '/frost-pass'
            );
          } catch {}
          setUser(null);
          setAppState('landing');
          setSessionLostModal({ isOpen: true, reason: 'login_required' });
          return;
        }
        const hasLocalSessions = localStorage.getItem('tmpa_chat_sessions');
        const lastSessionId = localStorage.getItem('tmpa_last_active_session_id');
        setUser(null);
        setAppState('landing');
        if ((hasLocalSessions && hasLocalSessions !== '[]') || lastSessionId) {
          setSessionLostModal({ isOpen: true, reason: 'session_lost' });
        }
      } finally {
        if (!isCancelled) {
          setAuthChecking(false);
        }
      }
    }

    checkAuthAndCallback();

    // Listener perubahan state auth (hanya bereaksi pada SIGNED_OUT nyata, bukan event transien)
    const { data: authListener } = supabase.auth.onAuthStateChange((event, session) => {
      if (isCancelled) return;
      console.log("🔔 Auth Event terjadi:", event);
      if (session?.user) {
        hadActiveSessionRef.current = true;
        setUser(session.user);
        setSessionLostModal({ isOpen: false, reason: 'session_lost' });
        const path = window.location.pathname;
        if (path.startsWith('/ticket')) {
          window.history.replaceState({}, document.title, window.location.origin + '/');
        }
        const frostRoute = parseFrostPassRoute(path);
        if (frostRoute) {
          if (hasSessionPassAccess(session.user)) {
            setFrostPassView(frostRoute);
            setAppState('frost-pass');
          } else {
            window.history.replaceState({}, document.title, window.location.origin + '/');
            setAppState('chat');
          }
        } else if (
          !path.startsWith('/verify') &&
          !path.startsWith('/integrations') &&
          !path.startsWith('/invite/live-chat/') &&
          !path.startsWith('/live-chat/')
        ) {
          setAppState('chat');
        }
      } else if (event === 'SIGNED_OUT') {
        setUser(null);
        if (isManualLogoutRef.current) {
          setAppState('landing');
        } else {
          setSessionLostModal({ isOpen: true, reason: 'session_lost' });
        }
      }
    });

    return () => {
      isCancelled = true;
      if (authListener && authListener.subscription) {
        authListener.subscription.unsubscribe();
      }
    };
  }, []);

  // Watchdog kehilangan sesi (hanya jika Supabase Auth benar-benar mengonfirmasi tidak ada sesi)
  useEffect(() => {
    if (typeof window === 'undefined') return;

    const handleSessionLostEvent = async () => {
      if (isManualLogoutRef.current || authChecking || isSyncingSSO) return;
      try {
        const { data: { session } } = await supabase.auth.getSession();
        if (session?.user) {
          return;
        }
        const { data: { user: activeAuthUser } } = await supabase.auth.getUser();
        if (activeAuthUser) {
          return;
        }
      } catch {}
      setUser(null);
      setSessionLostModal({ isOpen: true, reason: 'session_lost' });
    };

    const verifyActiveSession = async () => {
      if (authChecking || isSyncingSSO || isManualLogoutRef.current || isLoading) return;
      if (appState !== 'chat' || sharedAccessMode === 'read') return;
      try {
        const { data: { session } } = await supabase.auth.getSession();
        if (session?.user) return;

        const { data: refreshed } = await supabase.auth.refreshSession();
        if (refreshed?.session?.user) {
          setUser(refreshed.session.user);
          return;
        }

        const { data: { user: activeAuthUser } } = await supabase.auth.getUser();
        if (activeAuthUser) {
          setUser(activeAuthUser);
          return;
        }

        setUser(null);
        setSessionLostModal({ isOpen: true, reason: 'session_lost' });
      } catch {
        // Jangan keluarkan user hanya karena gangguan jaringan sesaat
      }
    };

    const onVisibilityOrFocus = () => {
      if (!document.hidden) {
        verifyActiveSession();
      }
    };

    window.addEventListener('tmpa_session_lost', handleSessionLostEvent);
    document.addEventListener('visibilitychange', onVisibilityOrFocus);
    window.addEventListener('focus', onVisibilityOrFocus);
    const interval = setInterval(verifyActiveSession, 45000);

    // Jika sedang di ruang chat namun user null dan bukan mode baca publik, cek getSession terlebih dahulu sebelum memunculkan popup
    if (appState === 'chat' && !authChecking && !isSyncingSSO && !user && sharedAccessMode !== 'read' && !isManualLogoutRef.current) {
      verifyActiveSession();
    }

    return () => {
      window.removeEventListener('tmpa_session_lost', handleSessionLostEvent);
      document.removeEventListener('visibilitychange', onVisibilityOrFocus);
      window.removeEventListener('focus', onVisibilityOrFocus);
      clearInterval(interval);
    };
  }, [appState, authChecking, isSyncingSSO, user, sharedAccessMode, isLoading]);

  useEffect(() => {
    if (user && hasValidConfig) {
      const fetchTierAndLimits = async () => {
        try {
          // Gunakan .maybeSingle() agar PostgREST tidak mengembalikan status HTTP 406 (Not Acceptable) jika baris user belum dibuat
          const { data: profil, error } = await supabase
            .from('users')
            .select('plan')
            .eq('id', user.id)
            .maybeSingle();

          if (!error && profil?.plan) {
            setUserTier(profil.plan.toUpperCase());
          } else if (user.user_metadata?.plan || (user as any).app_metadata?.plan) {
            setUserTier((user.user_metadata?.plan || (user as any).app_metadata?.plan).toUpperCase());
          } else {
            setUserTier("FREE (DEFAULT)");
          }
        } catch {
          setUserTier("FREE (DEFAULT)");
        }

        // Sinkronisasi limit dari tabel user_limits
        try {
          const limits = await getUserLimits(user.id);
          if (limits) {
            setDbLimits({
              used5h: limits.used_5h,
              usedWeekly: limits.used_weekly,
            });
          }
        } catch (lErr) {
          console.warn("Gagal inisialisasi user_limits:", lErr);
        }
      };
      fetchTierAndLimits();
      syncSessionsFromSupabase();
    }
  }, [user, syncSessionsFromSupabase]);

  const handleCustomInstructionChange = (val: string) => {
    setCustomInstruction(val);
    localStorage.setItem('tmpa_custom_instruction', val);
  };

  const scrollToBottom = () => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  };

  const prevIsLoadingRef = useRef(isLoading);
  const prevMessagesCountRef = useRef(messages.length);

  useEffect(() => {
    // 1. Scroll langsung saat user mengirim pesan baru
    const lastMsg = messages[messages.length - 1];
    const isNewUserMsg = messages.length > prevMessagesCountRef.current && lastMsg?.role === 'user';
    
    // 2. Scroll ke bawah hanya saat AI baru selesai mengetik/menjawab (isLoading berubah dari true ke false)
    const justFinishedAiResponse = prevIsLoadingRef.current && !isLoading;

    if (isNewUserMsg || justFinishedAiResponse) {
      scrollToBottom();
    }
    // Animasi scroll dihentikan selama AI sedang mengetik (isLoading === true) agar stabil dan tidak melompat

    prevIsLoadingRef.current = isLoading;
    prevMessagesCountRef.current = messages.length;
  }, [messages, isLoading]);

  // Realtime & Load Chat History integration with Supabase (Anti-duplicate logic)
  useEffect(() => {
    if (appState !== 'chat' || !currentSessionId) return;

    const convId = currentSessionId;

    // Helper deduplikasi pesan
    const mergeWithoutDuplicates = (existing: Message[], incoming: Message[]): Message[] => {
      const result = [...existing];
      for (const inc of incoming) {
        const incText = (inc.text || '').trim();
        const idx = result.findIndex(
          (m) => m.id === inc.id || (m.role === inc.role && m.text.trim() === incText && incText.length > 0)
        );
        if (idx === -1) {
          result.push(inc);
        } else {
          result[idx] = { ...result[idx], id: inc.id };
        }
      }
      return result;
    };

    // Ambil Riwayat Chat saat pertama kali membuka room dari tabel message_bluefox
    loadChatSession(convId).then((res) => {
      const historyMsgs = parseBluefoxMessages(res);
      if (historyMsgs && historyMsgs.length > 0) {
        setMessages((prev) => {
          if (prev.length === 0) return historyMsgs;
          return mergeWithoutDuplicates(prev, historyMsgs);
        });
      } else {
        // Fallback ke tabel legacy jika ada
        loadChatHistory(convId).then((data) => {
          if (data && data.length > 0) {
            const legacyMsgs: Message[] = data.map((item: any) => ({
              id: item.id?.toString() || Date.now().toString() + Math.random(),
              role: (item.role === 'assistant' || item.role === 'model') ? 'model' : 'user',
              text: item.content || item.text || '',
            }));
            
            setMessages((prev) => {
              if (prev.length === 0) return legacyMsgs;
              return mergeWithoutDuplicates(prev, legacyMsgs);
            });
          }
        }).catch(() => {});
      }
    }).catch((e) => {
      console.warn("Gagal memuat histori dari Supabase:", e);
    });

    // Mendengarkan Pesan Masuk secara REALTIME tanpa duplikasi
    const unsubscribe = listenToRealtimeMessages(convId, (newMessage) => {
      console.log("[Realtime] Pesan baru diterima dari Supabase:", newMessage);
      const incText = (newMessage.content || newMessage.text || '').trim();
      const uiRole = (newMessage.role === 'assistant' || newMessage.role === 'model') ? 'model' : 'user';
      const uiId = newMessage.id?.toString() || Date.now().toString();

      setMessages((prev) => {
        // Cek apakah pesan sudah ada di state (berdasarkan id atau isi teks & role)
        const existsIndex = prev.findIndex(
          (m) => m.id === uiId || (m.role === uiRole && m.text.trim() === incText && incText.length > 0)
        );

        if (existsIndex !== -1) {
          // Update id agar tersinkron dengan DB tanpa membuat duplikat bubble
          const updated = [...prev];
          updated[existsIndex] = { ...updated[existsIndex], id: uiId };
          return updated;
        }

        const uiMsg: Message = {
          id: uiId,
          role: uiRole,
          text: newMessage.content || newMessage.text || '',
        };
        return [...prev, uiMsg];
      });

      if (uiRole === 'model') {
        setIsLoading(false);
      }
    });

    // Mendengarkan Pesan Masuk dua arah dari message_bluefox (sinkronisasi Web <-> Telegram Bot)
    const unsubscribeBluefox = listenToBluefoxSessionMessages(convId, (row) => {
      console.log("[Realtime Bluefox] Pesan baru dari Telegram/Web:", row);
      if (row.user_message) {
        setMessages(prev => {
          const exists = prev.some(m => m.role === 'user' && m.text.trim() === row.user_message.trim());
          if (exists) return prev;
          return [...prev, {
            id: `${row.id}_u`,
            role: 'user',
            text: row.user_message
          }];
        });
      }
      if (row.ai_response) {
        setMessages(prev => {
          const exists = prev.some(m => m.role === 'model' && m.text.trim() === row.ai_response.trim());
          if (exists) return prev;
          return [...prev, {
            id: `${row.id}_a`,
            role: 'model',
            text: row.ai_response
          }];
        });
        setIsLoading(false);
      }
    });

    return () => {
      unsubscribe();
      unsubscribeBluefox();
    };
  }, [appState, currentSessionId]);

  const handleTogglePinChat = (session: ChatSession) => {
    const isCurrentlyPinned = Boolean(session.isPinned);
    const updatedSessions = chatSessions.map(s => 
      s.id === session.id ? { ...s, isPinned: !isCurrentlyPinned, updatedAt: Date.now() } : s
    );
    saveSessionsToLocal(updatedSessions);
    setShowActionToast(!isCurrentlyPinned ? t.chatPinned : t.chatUnpinned);
    setTimeout(() => setShowActionToast(null), 2500);
    setContextMenuSession(null);
  };

  const handleDeleteChatSession = async (session: ChatSession) => {
    await deleteSessionById(session.id);
    const updatedSessions = chatSessions.filter(s => s.id !== session.id);
    setChatSessions(updatedSessions);
    saveSessionsToLocal(updatedSessions);
    if (currentSessionId === session.id) {
      startNewChat();
    }
    setShowActionToast(t.chatDeleted);
    setTimeout(() => setShowActionToast(null), 2500);
    setContextMenuSession(null);
  };

  const startLongPress = (session: ChatSession) => {
    if (longPressTimeoutRef.current) clearTimeout(longPressTimeoutRef.current);
    isLongPressRef.current = false;
    longPressTimeoutRef.current = setTimeout(() => {
      isLongPressRef.current = true;
      setContextMenuSession(session);
      if (typeof navigator !== 'undefined' && navigator.vibrate) {
        try { navigator.vibrate(60); } catch {}
      }
    }, 1000); // Tahan tepat 1 detik (1000ms)
  };

  const cancelLongPress = () => {
    if (longPressTimeoutRef.current) {
      clearTimeout(longPressTimeoutRef.current);
      longPressTimeoutRef.current = null;
    }
  };

  // Handler untuk membuka halaman media fullscreen (/screen-:id)
  const handleOpenMediaScreen = (mediaItem: MediaAttachment) => {
    const mediaId = mediaItem.id || 'media-' + Math.random().toString(36).substring(2, 9);
    const resolvedMedia: MediaAttachment = { ...mediaItem, id: mediaId };
    try {
      localStorage.setItem(`tmpa_media_${mediaId}`, JSON.stringify(resolvedMedia));
    } catch {
      // Jika penyimpanan penuh, langsung bersihkan media lama untuk memberi ruang
      autoPurgeMediaIfStorageFull();
      try {
        localStorage.setItem(`tmpa_media_${mediaId}`, JSON.stringify(resolvedMedia));
      } catch {}
    }
    if (typeof window !== 'undefined') {
      window.history.pushState({ screenId: mediaId }, '', `/screen-${mediaId}`);
    }
    setFullscreenMedia(resolvedMedia);
  };

  const handleCloseMediaScreen = () => {
    setFullscreenMedia(null);
    if (typeof window !== 'undefined' && window.location.pathname.startsWith('/screen-')) {
      window.history.pushState(null, '', '/');
    }
  };

  // Event listener untuk sinkronisasi pembersihan storage secara global
  useEffect(() => {
    const handleMediaCleared = () => {
      // Bersihkan base64 url dari state aktif agar hemat memori
      setMessages(prev => prev.map(m => {
        let updatedMedia = m.media;
        if (updatedMedia) {
          if (Array.isArray(updatedMedia)) {
            updatedMedia = updatedMedia.map(item => item.url?.startsWith('data:') ? { ...item, url: '' } : item);
          } else if (updatedMedia.url?.startsWith('data:')) {
            updatedMedia = { ...updatedMedia, url: '' };
          }
        }
        return { ...m, media: updatedMedia };
      }));
    };

    const handleSessionsCleared = () => {
      setChatSessions([]);
      setMessages([]);
      setCurrentSessionId(null);
    };

    const handleAutoPurged = () => {
      setShowActionToast(t.used ? 'Memori penuh: Media otomatis dibersihkan' : 'Storage full: Media auto-cleared');
      setTimeout(() => setShowActionToast(null), 3000);
    };

    window.addEventListener('tmpa_media_cleared', handleMediaCleared);
    window.addEventListener('tmpa_sessions_cleared', handleSessionsCleared);
    window.addEventListener('tmpa_storage_auto_purged', handleAutoPurged);

    return () => {
      window.removeEventListener('tmpa_media_cleared', handleMediaCleared);
      window.removeEventListener('tmpa_sessions_cleared', handleSessionsCleared);
      window.removeEventListener('tmpa_storage_auto_purged', handleAutoPurged);
    };
  }, [t]);

  // Deteksi rute URL /screen-:id secara langsung (saat dibuka / direfresh)
  useEffect(() => {
    if (typeof window === 'undefined') return;

    const handlePopState = () => {
      const path = window.location.pathname;
      if (path.startsWith('/screen-')) {
        const sId = path.replace(/^\/screen-/, '');
        try {
          const cached = localStorage.getItem(`tmpa_media_${sId}`);
          if (cached) {
            setFullscreenMedia(JSON.parse(cached));
            return;
          }
        } catch {}

        // Cari di seluruh riwayat sesi
        const found = chatSessions
          .flatMap(s => s.messages)
          .flatMap(m => (m.media ? (Array.isArray(m.media) ? m.media : [m.media]) : []))
          .find(m => m.id === sId || (m.url && m.url.includes(sId)));

        if (found) {
          setFullscreenMedia(found);
        }
      } else {
        setFullscreenMedia(null);
      }
    };

    window.addEventListener('popstate', handlePopState);
    handlePopState();
    return () => window.removeEventListener('popstate', handlePopState);
  }, [chatSessions]);

  // Deteksi rute URL /share-(ID) untuk mode: Read, Remix, Edit
  useEffect(() => {
    if (typeof window === 'undefined') return;

    const handleCheckSharedRoute = async () => {
      const { sessionId, mode, snapshotData } = parseSharedDataFromUrl();
      if (!sessionId) return;

      console.log('🔗 [Share Route Detected]', { sessionId, mode, hasSnapshot: Boolean(snapshotData) });

      // Pastikan tampilan diarahkan langsung ke percakapan dan tutup splash
      setShowSplash(false);
      setAppState('chat');

      const resolvedMode: ShareMode = mode || 'read';

      // 1. Ekstrak pesan dari snapshotData, registry lokal, chatSessions, atau Supabase
      let loadedMessages: Message[] = [];
      let sessionTitle = 'Obrolan Dibagikan';
      let sessionModel: SupportedModel = selectedModel;

      const registry = getSharedChatsRegistry();
      const recorded = registry[sessionId] || Object.values(registry).find(r => r.id === sessionId || r.sessionId === sessionId);

      if (snapshotData && Array.isArray(snapshotData.messages) && snapshotData.messages.length > 0) {
        loadedMessages = snapshotData.messages;
        if (snapshotData.title) sessionTitle = snapshotData.title;
        if (snapshotData.model) sessionModel = snapshotData.model;
      } else if (recorded && recorded.messagesSnapshot && recorded.messagesSnapshot.length > 0) {
        loadedMessages = recorded.messagesSnapshot;
        sessionTitle = recorded.title;
      } else {
        const localMatch = chatSessions.find(s => s.id === sessionId || (recorded && s.id === recorded.sessionId));
        if (localMatch && localMatch.messages && localMatch.messages.length > 0) {
          loadedMessages = localMatch.messages;
          sessionTitle = localMatch.title;
        } else {
          try {
            const res = await openChatRoom(sessionId);
            if (res && Array.isArray(res) && res.length > 0) {
              loadedMessages = res.map((m: any) => ({
                id: m.id || `msg_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`,
                role: (m.sender === 'user' || m.role === 'user') ? 'user' : 'model',
                text: m.content || m.message || m.text || '',
              }));
            }
          } catch (err) {
            console.warn('Gagal memuat pesan share dari Supabase:', err);
          }
        }
      }

      // Pastikan sensor data sensitif jika opsi sensor aktif
      const shouldCensor = Boolean(snapshotData?.censorSensitive || recorded?.censorSensitive);
      if (shouldCensor && loadedMessages.length > 0) {
        loadedMessages = censorSessionMessages(loadedMessages);
      }

      if (loadedMessages.length > 0) {
        setMessages(loadedMessages);
      }

      if (resolvedMode === 'read') {
        // Mode Read: Hanya bisa baca, input prompt hilang, sesi tidak disimpan di chat user
        setSharedAccessMode('read');
        setCurrentSessionId(sessionId);
      } else if (resolvedMode === 'remix') {
        // Mode Remix: Semua konteks window terbawa ke bawah, sesi awal tidak disimpan ke list sampai user chat
        setSharedAccessMode('remix');
        setCurrentSessionId(`remix_${sessionId}`);
      } else if (resolvedMode === 'edit') {
        // Mode Edit: Melanjutkan sesi chat sepenuhnya, langsung tersimpan di riwayat user walaupun belum mengetik
        setSharedAccessMode(null);
        setCurrentSessionId(sessionId);

        setChatSessions((prev) => {
          const exists = prev.some(s => s.id === sessionId);
          if (exists) return prev;
          const newSession: ChatSession = {
            id: sessionId,
            title: sessionTitle,
            model: sessionModel,
            updatedAt: Date.now(),
            messages: loadedMessages,
            isPinned: false,
          };
          const updated = [newSession, ...prev];
          safeSaveSessionsToLocal(updated);
          try {
            localStorage.setItem('tmpa_last_active_session_id', sessionId);
          } catch {}
          return updated;
        });
      }
    };

    handleCheckSharedRoute();
    window.addEventListener('popstate', handleCheckSharedRoute);
    return () => window.removeEventListener('popstate', handleCheckSharedRoute);
  }, []);

  const handleEditMessage = (id: string, newText: string) => {
    const editIndex = messages.findIndex(m => m.id === id);
    if (editIndex === -1) return;

    const baseHistory = messages.slice(0, editIndex);
    handleSendMessage(newText, baseHistory);
  };

  const handleRetryMessage = (aiMessageId: string) => {
    const aiIdx = messages.findIndex(m => m.id === aiMessageId);
    if (aiIdx === -1) return;

    // Temukan pesan user terdekat sebelum pesan AI ini
    const prevUserMsg = [...messages.slice(0, aiIdx)].reverse().find(m => m.role === 'user');
    if (!prevUserMsg) return;

    // Ambil index pesan user tersebut untuk menentukan base history sebelum pesan user
    const userIdx = messages.findIndex(m => m.id === prevUserMsg.id);
    const baseHistory = userIdx > 0 ? messages.slice(0, userIdx) : [];

    // Potong state pesan sampai sebelum pesan user tersebut, lalu kirim ulang
    setMessages(baseHistory);
    handleSendMessage(prevUserMsg.text, baseHistory, null, prevUserMsg.media);
  };

  const handleProceedScriptInBluefox = (gateMessageId: string) => {
    if (isLoading) return;
    const gateIdx = messages.findIndex(m => m.id === gateMessageId);
    if (gateIdx === -1) return;

    const gateMsg = messages[gateIdx];
    const gateData = gateMsg?.scriptGate;
    if (!gateData?.originalPrompt) return;

    const hasPrecedingUserMsg = gateIdx > 0 && messages[gateIdx - 1]?.role === 'user';
    const baseHistory = hasPrecedingUserMsg
      ? messages.slice(0, gateIdx - 1)
      : messages.slice(0, gateIdx);

    setMessages(baseHistory);
    handleSendMessage(
      gateData.originalPrompt,
      baseHistory,
      null,
      gateData.media,
      gateData.motionModelOverride,
      true
    );
  };

  const stopGeneration = () => {
    isUserStoppedRef.current = true;
    if (typewriterIntervalRef.current) {
      clearInterval(typewriterIntervalRef.current);
      typewriterIntervalRef.current = null;
    }
    if (abortControllerRef.current) {
      abortControllerRef.current.abort();
      abortControllerRef.current = null;
    }
    if (motionFinalizeResolverRef.current) {
      motionFinalizeResolverRef.current();
      motionFinalizeResolverRef.current = null;
    }
    setIsMotionLoading(false);
    setIsMotionFinalizing(false);
    setMediaUploadWaitMessage(null);
    setIsLoading(false);
  };

  const handleSendMessage = async (
    text: string, 
    overrideMessages?: Message[], 
    imageUrl?: string | null, 
    media?: MediaAttachment | MediaAttachment[],
    motionModelOverride?: string,
    bypassScriptGate: boolean = false
  ) => {
    isUserStoppedRef.current = false;
    const userText = text.trim();
    const mediaList: MediaAttachment[] = Array.isArray(media) ? media : (media ? [media] : []);
    const hasMedia = mediaList.length > 0;
    if ((!userText && !imageUrl && !hasMedia) || isLoading) return;

    // Wajib memiliki sesi autentikasi aktif (cek user state, session, getUser, atau refreshSession)
    let ensuredUserId = user?.id;
    if (!ensuredUserId) {
      try {
        const { data: { session } } = await supabase.auth.getSession();
        if (session?.user) {
          ensuredUserId = session.user.id;
          setUser(session.user);
        } else {
          const { data: { user: authUser } } = await supabase.auth.getUser();
          if (authUser) {
            ensuredUserId = authUser.id;
            setUser(authUser);
          } else {
            const { data: refreshed } = await supabase.auth.refreshSession();
            if (refreshed?.session?.user) {
              ensuredUserId = refreshed.session.user.id;
              setUser(refreshed.session.user);
            }
          }
        }
      } catch {}
    }
    if (!ensuredUserId) {
      setUser(null);
      setSessionLostModal({ isOpen: true, reason: 'session_lost' });
      return;
    }

    // =========================================================================
    // 0. CEK INTERCEPT SYSTEM CONTROLLER (@image, @video, @bluefox, @theme, @memory standalone)
    // =========================================================================
    const lowerText = userText.toLowerCase();
    const lowerClean = lowerText.replace(/\s+/g, ' ').trim();

    // 0.0. CEK KEYWORD EASTER EGGS (PUMPKIN, SKELETON, GHOST, HEADLESS, HALLOWEEN)
    if (lowerClean.includes('headless horse man') || lowerClean.includes('headless horseman') || lowerClean.includes('kuda setengah manusia')) {
      setActiveHalloweenEasterEgg('headless');
    } else if (lowerClean.includes('halloween')) {
      setActiveHalloweenEasterEgg('all');
    } else if (lowerClean.includes('pumkin') || lowerClean.includes('pumpkin')) {
      setActiveHalloweenEasterEgg('pumpkin');
    } else if (lowerClean.includes('skeleton')) {
      setActiveHalloweenEasterEgg('skeleton');
    } else if (lowerClean.includes('ghost') || lowerClean.includes('hantu')) {
      setActiveHalloweenEasterEgg('ghost');
    }

    // =========================================================================
    // 0.0.0 CEK PERINTAH KHUSUS ADMIN (@motion)
    // =========================================================================
    if (lowerText.includes('@motion') && !isUserAdmin(user)) {
      setShowActionToast(
        lang === 'id' 
          ? 'Perintah @motion / Bluefox Motion dinonaktifkan untuk non-admin (khusus Administrator).'
          : 'Command @motion / Bluefox Motion is disabled for non-admin (Admin only).'
      );
      setTimeout(() => setShowActionToast(null), 4500);
      return;
    }

    // =========================================================================
    // 0.0.1 CEK INTERCEPT IMAGE GENERATION (@image / buat gambar / perintah spesifik)
    // =========================================================================
    if (isImageGenerationIntent(userText) || lowerText.includes('@image')) {
      const isAdmin = isUserAdmin(user);

      // KEBUTUHAN 1: Non-admin dilarang menggunakan @image
      if (!isAdmin) {
        setShowActionToast(
          lang === 'id' 
            ? 'Perintah @image / Image Generator dinonaktifkan untuk non-admin (khusus Administrator).'
            : 'Command @image / Image Generator is disabled for non-admin (Admin only).'
        );
        setTimeout(() => setShowActionToast(null), 4500);
        return;
      }

      const quota = checkImageGenQuota(isAdmin);

      if (!quota.allowed) {
        setShowActionToast(
          lang === 'id' 
            ? 'Batas pembuatan gambar gratis Anda (2 kali) telah habis. Pembuatan gambar tidak dapat dilakukan lagi sampai batas waktu direset.'
            : 'Your free image generation limit (2 times) has been reached. Image generation cannot be performed until the limit is reset.'
        );
        setTimeout(() => setShowActionToast(null), 5000);
        return;
      }

      // Konsumsi kuota harian (gratis 2 kali, dev mode & admin unlimited)
      consumeImageGenQuota(isAdmin);

      const rawSubject = extractImagePrompt(userText);
      const expandedPrompt = expandImagePrompt(rawSubject);

      const baseMessages = overrideMessages ?? messages;
      const userMessage: Message = {
        id: Date.now().toString(),
        role: 'user',
        text: userText,
        media: media,
      };

      const aiMsgId = (Date.now() + 1).toString();
      const initialAiMessage: Message = {
        id: aiMsgId,
        role: 'model',
        text: lang === 'id' ? `Sedang membuat gambar: *"${rawSubject}"*...` : `Generating image for: *"${rawSubject}"*...`,
        isGeneratingImage: true,
        generatedImagePrompt: expandedPrompt,
      };

      const messagesWithPlaceholder = [...baseMessages, userMessage, initialAiMessage];
      setMessages(messagesWithPlaceholder);
      setIsLoading(true);

      let effectiveConvId = currentSessionId || getValidUUID(null);
      if (!currentSessionId) {
        setCurrentSessionId(effectiveConvId);
      }

      try {
        const generateImageStr = rawSubject ? `@image ${rawSubject}` : '@image';
        const imagePromptStr = rawSubject;

        const imageResult = await generateBluefoxImage({
          sessionId: effectiveConvId,
          userMessage: expandedPrompt,
          prompt: expandedPrompt,
          generateImage: generateImageStr,
          imagePrompt: imagePromptStr
        });

        const completedAiMessage: Message = {
          id: aiMsgId,
          role: 'model',
          text: imageResult.imageUrl 
            ? (lang === 'id' 
                ? `Berikut adalah visual gambar yang berhasil dibuat:\n> **"${rawSubject}"**\n\n*Prompt diperluas:* ${expandedPrompt}`
                : `Here is the generated image:\n> **"${rawSubject}"**\n\n*Expanded prompt:* ${expandedPrompt}`)
            : isAdminBadge
              ? (lang === 'id' 
                  ? `### Kendala Pembuatan Gambar\n\n${imageResult.error || 'Server Neosantara / Edge Function tidak mengembalikan visual gambar yang valid.'}` 
                  : `### Image Generation Issue\n\n${imageResult.error || 'Neosantara / Edge Function did not return valid image data.'}`)
              : (lang === 'id'
                  ? `### Pesan Belum Dapat Diproses\n\nMaaf, gambar belum berhasil dibuat saat ini. Silakan coba deskripsi lain atau ulangi beberapa saat lagi.`
                  : `### Request Could Not Be Processed\n\nSorry, the image could not be created right now. Please try another description or try again shortly.`),
          isGeneratingImage: false,
          generatedImageUrl: imageResult.imageUrl,
          generatedImageUrls: imageResult.imageUrls,
          generatedImagePrompt: expandedPrompt,
        };

        const finalMessages = [...baseMessages, userMessage, completedAiMessage];
        setMessages(finalMessages);

        // Simpan sesi ke penyimpanan lokal
        let currentSessions = [...chatSessions];
        const sessionIdx = currentSessions.findIndex(s => s.id === effectiveConvId);
        if (sessionIdx === -1) {
          const newSession = {
            id: effectiveConvId,
            title: rawSubject.length > 30 ? rawSubject.substring(0, 30) + '...' : rawSubject,
            messages: finalMessages,
            updatedAt: Date.now(),
            model: selectedModel
          };
          currentSessions = [newSession, ...currentSessions];
        } else {
          currentSessions[sessionIdx] = {
            ...currentSessions[sessionIdx],
            messages: finalMessages,
            updatedAt: Date.now()
          };
        }
        saveSessionsToLocal(currentSessions);
      } catch (err: any) {
        console.error('Image generation error:', err);
        const errorAiMessage: Message = {
          id: aiMsgId,
          role: 'model',
          text: isAdminBadge
            ? (lang === 'id' 
                ? `### Kendala Pembuatan Gambar (Supabase / Server)\n\n${err?.message || 'Gagal menghubungi Edge Function image generation.'}`
                : `### Image Generation Failed (Supabase / Server)\n\n${err?.message || 'Failed to contact image generation Edge Function.'}`)
            : (lang === 'id' 
                ? `### Pesan Belum Dapat Diproses\n\nMaaf, pembuatan gambar sedang mengalami kendala sementara. Silakan coba lagi beberapa saat.`
                : `### Request Could Not Be Processed\n\nSorry, image creation ran into a temporary issue. Please try again shortly.`),
          isGeneratingImage: false,
          generatedImagePrompt: expandedPrompt,
        };
        const finalMessages = [...baseMessages, userMessage, errorAiMessage];
        setMessages(finalMessages);
      } finally {
        setIsLoading(false);
      }

      return;
    }

    const isBluefoxCmd = lowerText.startsWith('@bluefox');
    const isThemeCmd = lowerText.startsWith('@theme');
    const isMemoryStandalone = lowerText === '@memory' || lowerText.startsWith('@memory list') || lowerText.startsWith('@memory save') || (lowerText.startsWith('@memory ') && !lowerText.includes('?'));

    if (isBluefoxCmd || isThemeCmd || isMemoryStandalone) {
      let systemReply = '';
      let shouldDeleteSession = false;

      const baseMessages = overrideMessages ?? messages;
      const userMessage: Message = {
        id: Date.now().toString(),
        role: 'user',
        text: userText,
        media: media,
      };
      const updatedMessages = [...baseMessages, userMessage];

      // A. COMMAND @bluefox (Tersedia untuk semua pengguna, termasuk tanpa badge & Co-admin)
      if (isBluefoxCmd) {
        const subCmd = lowerText.replace(/^@bluefox\s*/, '').trim();

        if (subCmd.startsWith('profile')) {
          const roleLabel =
            roleBadge === 'admin'
              ? '[ADMINISTRATOR]'
              : roleBadge === 'co-admin'
              ? '[CO-ADMIN]'
              : roleBadge === 'konco'
              ? '[KONCO]'
              : roleBadge === 'taster'
              ? '[TASTER]'
              : '';
          const adminRowEn = roleLabel ? `\n| **Role / Badge** | \`${roleLabel}\` |` : '';
          const adminRowId = roleLabel ? `\n| **Peran / Badge** | \`${roleLabel}\` |` : '';

          systemReply = lang === 'en' ? `### User Profile (Bluefox System Controller)

| Account Data | Information Detail |
| :--- | :--- |
| **User ID** | \`${user?.id || '-'}\` |
| **Active Email** | \`${user?.email || '-'}\` |
| **Tier / Plan** | \`${userTier || 'Tier 1 Pro'}\` |${adminRowEn}
| **Active Session ID** | \`${currentSessionId || 'New Session'}\` |
| **Authentication Status** | \`[VERIFIED & ACTIVE]\` |
| **System Time** | \`${new Date().toLocaleString('en-US')}\` |`
          : `### Profil Pengguna (Bluefox System Controller)

| Data Akun | Detail Informasi |
| :--- | :--- |
| **User ID** | \`${user?.id || '-'}\` |
| **Email Aktif** | \`${user?.email || '-'}\` |
| **Paket / Tier** | \`${userTier || 'Tier 1 Pro'}\` |${adminRowId}
| **Sesi ID Aktif** | \`${currentSessionId || 'Sesi Baru'}\` |
| **Status Autentikasi** | \`[TERVERIFIKASI & AKTIF]\` |
| **Waktu Sistem** | \`${new Date().toLocaleString('id-ID')}\` |`;
        } else if (subCmd.startsWith('activity')) {
          systemReply = lang === 'en' ? `### Activity Log (Bluefox System Controller)

- **Total Saved Sessions:** ${chatSessions.length} sessions
- **Active Session:** ${currentSessionId || 'New'} (${updatedMessages.length} messages)
- **Active Model:** \`${selectedModel}\`

**Recent Sessions:**
${chatSessions.slice(0, 5).map((s, i) => `${i + 1}. **${s.title}** ${s.isPinned ? '[PINNED]' : ''}\n   - Model: \`${s.model || 'Standard'}\` • Messages: ${s.messages?.length || 0}\n   - Last modified: ${new Date(s.updatedAt).toLocaleString('en-US')}`).join('\n\n') || '_No session history recorded yet._'}`
          : `### Log Aktivitas Percakapan (Activity Log)

- **Total Sesi Tersimpan:** ${chatSessions.length} sesi
- **Sesi Aktif:** ${currentSessionId || 'Baru'} (${updatedMessages.length} pesan)
- **Model Aktif:** \`${selectedModel}\`

**Daftar Sesi Terbaru:**
${chatSessions.slice(0, 5).map((s, i) => `${i + 1}. **${s.title}** ${s.isPinned ? '[DISEMATKAN]' : ''}\n   - Model: \`${s.model || 'Standard'}\` • Pesan: ${s.messages?.length || 0}\n   - Terakhir diubah: ${new Date(s.updatedAt).toLocaleString('id-ID')}`).join('\n\n') || '_Belum ada riwayat sesi lain._'}`;
        } else if (subCmd.startsWith('kuota') || subCmd.startsWith('quota')) {
          const koncoDiscountNotice = isKonco ? (
            lang === 'en'
              ? `\n| **Konco Discount** | \`[50% OFF - SUPABASE]\` | Dev Mode unlinked; every answer uses 50% quota via Supabase |`
              : `\n| **Diskon Konco** | \`[DISKON 50% - SUPABASE]\` | Dev Mode dihapus; setiap jawaban potong 50% lewat Supabase |`
          ) : '';
          const devModeNotice = hasNoLimit ? (
            lang === 'en' 
              ? `\n| **No Limit Status** | \`${isCoAdmin && !isDevMode ? '[CO-ADMIN NO LIMIT]' : '[NO LIMIT - ACTIVE]'}\` | Unlimited AI queries active (no usage cap) |`
              : `\n| **Status No Limit** | \`${isCoAdmin && !isDevMode ? '[CO-ADMIN NO LIMIT]' : '[NO LIMIT - AKTIF]'}\` | Akses tanpa batas aktif tanpa pengurangan kuota |`
          ) : '';
          const statusLabelEn = isKonco
            ? '[DISKON 50% - SUPABASE]'
            : hasNoLimit
              ? (isCoAdmin && !isDevMode ? '[NO LIMIT - CO-ADMIN]' : '[NO LIMIT - DEV MODE]')
              : '[NORMAL OPERATIONAL]';
          const statusLabelId = isKonco
            ? '[DISKON 50% - SUPABASE]'
            : hasNoLimit
              ? (isCoAdmin && !isDevMode ? '[NO LIMIT - CO-ADMIN]' : '[NO LIMIT - DEV MODE]')
              : '[OPERASIONAL NORMAL]';
          const tipEn = isKonco
            ? '_Konco Account: Quota is strictly enforced via Supabase with a 50% discount per answer._'
            : '_Developer Tip: Type `@bluefox reset` to reset all AI model usage limits to 0%._';
          const tipId = isKonco
            ? '_Akun Konco: Kuota wajib lewat Supabase dengan diskon 50% setiap jawaban._'
            : '_Tip Pengujian: Ketik `@bluefox reset` untuk mereset seluruh batas penggunaan AI ke 0%._';

          systemReply = lang === 'en' ? `### Quota & Usage Monitor (Bluefox Controller)

| Quota Parameter | Usage Status | Description |
| :--- | :--- | :--- |
| **Rolling Limit (5 Hours)** | \`${dbLimits?.used5h ?? 0}% used\` | Remaining: \`${Math.max(0, 100 - (dbLimits?.used5h ?? 0))}%\` |
| **Weekly Limit** | \`${dbLimits?.usedWeekly ?? 0}% used\` | Remaining: \`${Math.max(0, 100 - (dbLimits?.usedWeekly ?? 0))}%\` |${koncoDiscountNotice}${devModeNotice}
| **System Status** | \`${statusLabelEn}\` | ${isKonco ? 'Supabase quota enforced (50% OFF)' : hasNoLimit ? 'Unlimited AI queries enabled' : 'Auto quota reset window every 5 hours'} |

${tipEn}`
          : `### Indikator Batas Penggunaan (Quota Monitor)

| Parameter Kuota | Status Penggunaan | Keterangan |
| :--- | :--- | :--- |
| **Rolling Limit (5 Jam)** | \`${dbLimits?.used5h ?? 0}% terpakai\` | Sisa: \`${Math.max(0, 100 - (dbLimits?.used5h ?? 0))}%\` |
| **Batas Mingguan (Weekly)** | \`${dbLimits?.usedWeekly ?? 0}% terpakai\` | Sisa: \`${Math.max(0, 100 - (dbLimits?.usedWeekly ?? 0))}%\` |${koncoDiscountNotice}${devModeNotice}
| **Status Sistem** | \`${statusLabelId}\` | ${isKonco ? 'Wajib Supabase (Diskon 50%)' : hasNoLimit ? 'Akses tanpa batas aktif' : 'Reset kuota otomatis tiap 5 jam'} |

${tipId}`;
        } else if (subCmd.startsWith('reset')) {
          if (isKonco) {
            systemReply = lang === 'en'
              ? `### Reset Disabled for Konco Account\n\nDev Mode is unlinked for Konco accounts. Quota is strictly enforced through Supabase with a **50% discount** per answer.`
              : `### Reset Dinonaktifkan untuk Akun Konco\n\nTautan Dev Mode dihapus untuk akun Konco. Kuota wajib melalui Supabase dengan **diskon 50%** setiap jawaban.`;
          } else {
            await handleResetLimits();
            systemReply = lang === 'en' ? `### Quota & Usage Limits Reset Successfully (Dev Mode)

- **Rolling Limit (5 Hours):** \`0% used\` (Remaining 100%)
- **Weekly Limit:** \`0% used\` (Remaining 100%)
- **Database Table \`user_limits\`:** Synchronized back to 0%.

All AI models have been re-enabled and are ready for queries.`
            : `### Kuota & Batas Penggunaan Berhasil Direset (Dev Mode)

- **Rolling Limit (5 Jam):** \`0% terpakai\` (Sisa 100%)
- **Batas Mingguan (Weekly):** \`0% terpakai\` (Sisa 100%)
- **Tabel \`user_limits\`:** Berhasil disinkronisasi ulang ke 0%.

Semua model AI telah aktif kembali dan siap digunakan.`;
          }
        } else if (subCmd.startsWith('personalization')) {
          const instructionText = userText.replace(/^@bluefox\s+personalization\s*/i, '').trim();
          if (instructionText) {
            localStorage.setItem('tmpa_custom_instruction', instructionText);
            setCustomInstruction(instructionText);
            setShowActionToast(lang === 'id' ? 'Personalisasi AI berhasil diperbarui!' : 'AI Personalization updated!');
            setTimeout(() => setShowActionToast(null), 2500);
            systemReply = lang === 'en' ? `### AI Personalization Saved

Your custom system instructions have been updated:
> *"**${instructionText}**"*

The AI model will apply this context to all future responses.`
            : `### Personalisasi AI Berhasil Disimpan

Instruksi sistem kustom Anda telah diperbarui:
> *"**${instructionText}**"*

AI akan menerapkan preferensi ini ke setiap respons percakapan berikutnya.`;
          } else {
            const currentInst = localStorage.getItem('tmpa_custom_instruction') || customInstruction;
            systemReply = lang === 'en' ? `### Current AI Personalization

${currentInst ? `Active instructions:\n> *"**${currentInst}**"*` : '_No custom personalization instruction configured yet._'}

_Tip: Type \`@bluefox personalization [your instructions]\` to update._`
            : `### Personalisasi AI Saat Ini

${currentInst ? `Instruksi aktif:\n> *"**${currentInst}**"*` : '_Belum ada instruksi personalisasi yang tersimpan._'}

_Tip: Ketik \`@bluefox personalization [instruksi kamu]\` untuk mengubah instruksi._`;
          }
        } else if (subCmd.startsWith('download')) {
          const sessionToDl = chatSessions.find(s => s.id === currentSessionId) || {
            title: 'Bluefox Chat Session',
            messages: updatedMessages
          };
          const mdContent = [
            `# Bluefox Chat Export: ${sessionToDl.title}`,
            `> Date: ${new Date().toLocaleString(lang === 'id' ? 'id-ID' : 'en-US')} | Model: ${selectedModel}`,
            '',
            '---',
            '',
            ...updatedMessages.map(m => `### ${m.role === 'user' ? 'User' : 'Bluefox AI'}\n\n${m.text}\n`)
          ].join('\n\n');

          const blob = new Blob([mdContent], { type: 'text/markdown;charset=utf-8' });
          const url = URL.createObjectURL(blob);
          const a = document.createElement('a');
          a.href = url;
          a.download = `${(sessionToDl.title || 'chat').replace(/[^a-zA-Z0-9_-]/g, '_')}_${Date.now()}.md`;
          document.body.appendChild(a);
          a.click();
          document.body.removeChild(a);
          URL.revokeObjectURL(url);

          setShowActionToast(lang === 'id' ? 'Berkas markdown (.md) berhasil diunduh!' : 'Markdown (.md) file downloaded!');
          setTimeout(() => setShowActionToast(null), 2500);
          systemReply = lang === 'en' ? `### Chat Download Completed

This session's conversation has been formatted and exported as a **.md** (Markdown) file.`
          : `### Unduhan Percakapan Berhasil

Percakapan sesi ini telah dikonversi dan diunduh secara otomatis sebagai berkas **.md** (Markdown).`;
        } else if (subCmd.startsWith('delete')) {
          shouldDeleteSession = true;
          setShowActionToast(lang === 'id' ? 'Sesi percakapan berhasil dihapus!' : 'Chat session deleted!');
          setTimeout(() => setShowActionToast(null), 2500);
          systemReply = lang === 'en' ? `### Chat Session Deleted

The current chat session has been permanently removed from system storage.`
          : `### Sesi Percakapan Dihapus

Sesi percakapan ini telah dihapus dari riwayat sistem.`;
        } else if (subCmd.startsWith('pin')) {
          if (currentSessionId) {
            const updatedSessions = chatSessions.map(s => 
              s.id === currentSessionId ? { ...s, isPinned: !s.isPinned } : s
            ).sort((a, b) => {
              if (a.isPinned && !b.isPinned) return -1;
              if (!a.isPinned && b.isPinned) return 1;
              return (b.updatedAt || 0) - (a.updatedAt || 0);
            });
            saveSessionsToLocal(updatedSessions);
            const isNowPinned = updatedSessions.find(s => s.id === currentSessionId)?.isPinned;
            setShowActionToast(isNowPinned ? (lang === 'id' ? 'Chat berhasil disematkan di atas' : 'Chat pinned to top') : (lang === 'id' ? 'Sematkan chat dilepas' : 'Chat unpinned'));
            setTimeout(() => setShowActionToast(null), 2500);
            systemReply = lang === 'en' ? `### Pin Status Updated

This chat session is now **${isNowPinned ? 'PINNED at the top' : 'UNPINNED'}**.`
            : `### Status Pin Diperbarui

Sesi percakapan ini sekarang **${isNowPinned ? 'DISEMATKAN di posisi paling atas' : 'DILEPAS dari sematan'}**.`;
          } else {
            systemReply = lang === 'en' ? `### Pin Session

_Please send at least one message in this chat before pinning it to the top._`
            : `### Sematkan Chat

_Ketik dan kirim setidaknya satu pesan terlebih dahulu untuk menyematkan sesi ini ke daftar riwayat teratas._`;
          }
        } else {
          systemReply = lang === 'en' ? `### Bluefox System Controller

Available commands:
- \`@bluefox profile\` : View account info and session status
- \`@bluefox activity\` : View activity summary and recent chats
- \`@bluefox quota\` : View 5-hour rolling, weekly & custom API limits
- \`@bluefox personalization [text]\` : Set custom system prompt
- \`@bluefox download\` : Export chat history to .md file
- \`@bluefox delete\` : Delete current session
- \`@bluefox pin\` : Pin session to the top of your list`
          : `### Bluefox System Controller

Daftar perintah yang tersedia:
- \`@bluefox profile\` : Tampilkan detail akun & status sesi
- \`@bluefox activity\` : Ringkasan aktivitas percakapan
- \`@bluefox kuota\` : Indikator limit 5 jam, mingguan & custom API
- \`@bluefox personalization [instruksi]\` : Atur prompt sistem kustom
- \`@bluefox download\` : Ekspor riwayat sesi ke berkas .md
- \`@bluefox delete\` : Hapus sesi aktif
- \`@bluefox pin\` : Sematkan sesi ke daftar teratas`;
        }
      } 
      // B. COMMAND @theme
      else if (isThemeCmd) {
        const themeResult = parseThemeCommand(userText);
        setShowActionToast(themeResult.message.split('\n')[0]);
        setTimeout(() => setShowActionToast(null), 2500);
        
        const changesTable = themeResult.changes && themeResult.changes.length > 0 
          ? `\n\n| ${lang === 'en' ? 'Property' : 'Target Properti'} | ${lang === 'en' ? 'Value' : 'Nilai Warna / Styling'} |\n| :--- | :--- |\n${themeResult.changes.map(c => `| **${c.target}** | \`${c.value}\` |`).join('\n')}`
          : '';

        systemReply = lang === 'en' ? `### Visual Customization Controller (@theme)

**Status:** \`${themeResult.success ? '[APPLIED SUCCESSFULLY]' : '[INVALID FORMAT]'}\`

${themeResult.message}${changesTable}

_Tip: You can return to the default clean theme at any time by typing \`@theme reset\`._`
        : `### Visual Customization Controller (@theme)

**Status:** \`${themeResult.success ? '[BERHASIL DITERAPKAN]' : '[FORMAT TIDAK SESUAI]'}\`

${themeResult.message}${changesTable}

_Tip: Anda dapat mereset ke tema default kapan saja dengan mengetik \`@theme reset\`._`;
      }
      // C. COMMAND @memory standalone
      else if (isMemoryStandalone) {
        const memoryContent = userText.replace(/^@memory\s*/i, '').trim();
        if (memoryContent && memoryContent !== 'list') {
          saveActiveMemory(memoryContent);
          setShowActionToast(lang === 'id' ? 'Memori baru tersimpan!' : 'New memory saved!');
          setTimeout(() => setShowActionToast(null), 2500);
          const allMem = getActiveMemories();
          systemReply = lang === 'en' ? `### Conversation Memory Saved

The following context has been saved to your active memory:
> *"**${memoryContent}**"*

**Current Active Memories (${allMem.length}):**
${allMem.map((m, i) => `${i + 1}. ${m}`).join('\n')}

_The AI will automatically reference this context in future queries._`
          : `### Memori Konteks Percakapan Tersimpan

Konteks berikut telah disimpan ke dalam memori aktif:
> *"**${memoryContent}**"*

**Daftar Memori Aktif Saat Ini (${allMem.length}):**
${allMem.map((m, i) => `${i + 1}. ${m}`).join('\n')}

_AI akan secara otomatis mengingat informasi ini pada setiap percakapan mendatang._`;
        } else {
          const allMem = getActiveMemories();
          systemReply = lang === 'en' ? `### Context Memory Manager (@memory)

${allMem.length > 0 ? `**Active Memories (${allMem.length}):**\n${allMem.map((m, i) => `${i + 1}. ${m}`).join('\n')}` : '_No contextual memories saved yet._'}

**Usage:**
- Save memory: \`@memory I am a software engineer\`
- Clear memories: \`@memory clear\``
          : `### Manajer Memori Konteks (@memory)

${allMem.length > 0 ? `**Daftar Memori Aktif (${allMem.length}):**\n${allMem.map((m, i) => `${i + 1}. ${m}`).join('\n')}` : '_Belum ada memori kontekstual yang tersimpan._'}

**Cara Penggunaan:**
- Simpan memori baru: \`@memory Saya seorang frontend engineer\`
- Bersihkan memori: \`@memory clear\``;
        }
      }

      const systemMessage: Message = {
        id: (Date.now() + 1).toString(),
        role: 'model',
        text: systemReply,
      };

      if (shouldDeleteSession && currentSessionId) {
        const targetSession = chatSessions.find(s => s.id === currentSessionId);
        if (targetSession) {
          handleDeleteChatSession(targetSession);
        }
        return;
      }

      const finalMessages = [...updatedMessages, systemMessage];
      setMessages(finalMessages);

      let sessionId = getValidUUID(currentSessionId);
      let currentSessions = [...chatSessions];
      const sessionIdx = currentSessions.findIndex(s => s.id === sessionId);
      if (sessionIdx === -1) {
        const newSession = {
          id: sessionId,
          title: userText.length > 30 ? userText.substring(0, 30) + '...' : userText,
          messages: finalMessages,
          updatedAt: Date.now(),
          model: selectedModel
        };
        currentSessions = [newSession, ...currentSessions];
      } else {
        currentSessions[sessionIdx] = {
          ...currentSessions[sessionIdx],
          messages: finalMessages,
          updatedAt: Date.now()
        };
      }
      saveSessionsToLocal(currentSessions);
      return;
    }

    // 1. Tampilkan UI loading & bersihkan error state
    const isMotionReq = lowerText.includes('@motion');

    // KEBUTUHAN 5: Bluefox Motion berstatus "Not available now", khusus admin masih bisa
    if (isMotionReq && !isUserAdmin(user)) {
      setShowActionToast(
        lang === 'id' 
          ? 'Fitur Bluefox Motion saat ini tidak tersedia (Not available now). Fitur ini sedang dibatasi khusus untuk Admin.'
          : 'Bluefox Motion is currently not available (Not available now). This feature is reserved for Admin.'
      );
      setTimeout(() => setShowActionToast(null), 4500);
      return;
    }

    // Intercept permintaan pembuatan script / kode / program sebelum dikirim ke AI
    if (!bypassScriptGate && !isMotionReq && isScriptCreationIntent(userText)) {
      const baseMessages = overrideMessages ?? messages;
      const userMessage: Message = {
        id: Date.now().toString(),
        role: 'user',
        text: userText,
        media: media,
      };
      const gateMessage: Message = {
        id: (Date.now() + 1).toString(),
        role: 'model',
        text: '',
        scriptGate: {
          originalPrompt: userText,
          motionModelOverride,
          media,
        },
      };
      setMessages([...baseMessages, userMessage, gateMessage]);
      return;
    }

    setIsMotionLoading(isMotionReq);
    setIsMotionFinalizing(false);
    setIsLoading(true);
    setErrorState(null);

    let timeoutId: any = null;
    let requestTimeoutSec = isMotionReq ? 600 : 80;
    let aiReplyText = '';
    let effectiveConvId = currentSessionId || getValidUUID(null);

    try {
      // Ambil UUID user yang sedang login secara dinamis (wajib terautentikasi)
      let activeUserId = user?.id;
      if (!activeUserId) {
        const { data: sessionData } = await supabase.auth.getSession();
        activeUserId = sessionData?.session?.user?.id;
      }
      if (!activeUserId) {
        const { data: authData } = await supabase.auth.getUser();
        activeUserId = authData?.user?.id;
      }
      if (!activeUserId) {
        const { data: refreshed } = await supabase.auth.refreshSession();
        activeUserId = refreshed?.session?.user?.id;
      }
      if (!activeUserId) {
        setIsLoading(false);
        setIsMotionLoading(false);
        setUser(null);
        setSessionLostModal({ isOpen: true, reason: 'session_lost' });
        return;
      }

      // 3 model bawaan Bluefox (Bluefox Pro, Bluefox Standard, Bluefox Dilo)
      const currentModelName = (selectedModel || 'agnes-2.5-flash').trim();
      const isBluefoxNative = true;

      // Filter gambar nyata (WebP, PNG, GIF, JPG/JPEG, termasuk seluruh frame video tanpa batas) untuk vision
      const imageAttachments = mediaList.filter(m => 
        m.type === 'image' || 
        (m.url && m.url.startsWith('data:image/'))
      );
      const mediaBundles = mediaList.filter(
        m => m.type === 'video' || m.type === 'audio' || m.audioPayloadJson || m.imagesPayloadJson || (m.extractedFrames && m.extractedFrames.length > 0)
      );

      const collectedImageUrls: string[] = [];
      const seenImageUrls = new Set<string>();
      for (const img of imageAttachments) {
        if (img.url && !seenImageUrls.has(img.url)) {
          seenImageUrls.add(img.url);
          collectedImageUrls.push(img.url);
        }
      }
      for (const bundle of mediaBundles) {
        if (bundle.extractedFrames && bundle.extractedFrames.length > 0) {
          for (const frame of bundle.extractedFrames) {
            if (frame.dataUrl && !seenImageUrls.has(frame.dataUrl)) {
              seenImageUrls.add(frame.dataUrl);
              collectedImageUrls.push(frame.dataUrl);
            }
          }
        }
      }
      if (collectedImageUrls.length === 0 && imageUrl) {
        collectedImageUrls.push(imageUrl);
      }

      const pdfAttachments = mediaList.filter(
        m => m.mediaType === 'pdf' || Boolean(m.pdfName) || Boolean(m.pdfText)
      );
      const isPdfBatch = pdfAttachments.length > 0;
      const isVideoBatch = mediaBundles.some(m => m.type === 'video');
      const onlyImageUrl = collectedImageUrls.length > 0 ? collectedImageUrls[0] : null;
      const hasRealImage = collectedImageUrls.length > 0;
      const shouldUseProcessMedia = Boolean(
        hasRealImage || isVideoBatch || isPdfBatch
      );
      requestTimeoutSec = isMotionReq ? 600 : (shouldUseProcessMedia ? 150 : 80);

      // KEBUTUHAN 3: Analisis apa yang dikirim pengguna
      // Jika prompt berisi format JSON, MD, TXT, YML, YAML atau tidak ada gambar nyata, mode Vision HARUS nonaktif
      const hasTextOrDataFormats = /```(json|ya?ml|markdown|md|txt|text)[:\s]/i.test(text) ||
        mediaList.some(m => /\.(json|ya?ml|md|markdown|txt)$/i.test(m.name || ''));

      const isVisionNow = Boolean(hasRealImage && !hasTextOrDataFormats);

      if (hasTextOrDataFormats && isVisionActive) {
        setIsVisionActive(false);
        try {
          localStorage.setItem('tmpa_vision_active', 'false');
        } catch {}
      }

      // Vision menggunakan dan dikunci ke Bluefox Pro (agnes-3.0-flash)
      const currentEffectiveModel = isVisionNow 
        ? 'agnes-3.0-flash' 
        : (selectedModel || 'agnes-2.5-flash');

      // =========================================================================
      // B. PENGECEKAN LIMIT KLIEN: CEK LANGSUNG KE TABEL public.user_limits DI SUPABASE
      // =========================================================================
      // 1. Cek apakah mode dev atau Co-admin No Limit aktif (dinonaktifkan khusus untuk akun Konco)
      const isKoncoUser = isUserKonco(user);
      const isDevModeLocal = !isKoncoUser && typeof window !== 'undefined' && localStorage.getItem('tmpa_dev_mode') === 'true';
      const isCoAdminQuotaBypass = !isKoncoUser && (isUserCoAdmin(user) || hasUnlimitedQuotaAccess(user));

      if (!isKoncoUser && (isDevModeLocal || isDevMode || isCoAdminQuotaBypass)) {
        console.log('No Limit aktif (Dev Mode / Co-admin). Melewati pengecekan kuota.');
      } else {
        // 2. Ambil user UUID jika login
        let userUuid = user?.id;
        if (!userUuid) {
          const { data: { user: authUser } } = await supabase.auth.getUser();
          userUuid = authUser?.id;
        }

        if (userUuid) {
          // Panggil consumeAiLimit yang memeriksa langsung ke tabel public.user_limits
          const limitResult = await consumeAiLimit(userUuid, currentEffectiveModel, isVisionNow);

          // Jika sesi login hilang/tidak valid, blokir dan minta login ulang
          if (limitResult.isSessionMissing) {
            setIsLoading(false);
            setIsMotionLoading(false);
            setUser(null);
            setSessionLostModal({ isOpen: true, reason: 'session_lost' });
            return;
          }

          // HANYA jika kuota di tabel public.user_limits benar-benar telah mencapai 100%
          if (limitResult.isLimitExceeded) {
            setIsLoading(false);
            setIsMotionLoading(false);
            const errorMessage = limitResult.message || (lang === 'id' ? 'Batas penggunaan kuota Anda telah tercapai.' : 'Your usage limit has been reached.');
            setErrorState(errorMessage);
            setQuotaModalInfo({
              isOpen: true,
              title: lang === 'id' ? 'Batas Penggunaan Tercapai' : 'Usage Limit Reached',
              message: errorMessage,
              used5h: limitResult.used_5h ?? 100,
              usedWeekly: limitResult.used_weekly ?? 100
            });
            return; // Hentikan eksekusi, pesan tidak dikirim ke AI
          }

          // Sinkronkan data persentase terbaru dari tabel public.user_limits ke state UI
          if (limitResult.used_5h !== undefined || limitResult.used_weekly !== undefined) {
            setDbLimits({
              used5h: limitResult.used_5h ?? 0,
              usedWeekly: limitResult.used_weekly ?? 0
            });
          }

          if (limitResult.isDevMode && !isKoncoUser) {
            setIsDevMode(true);
          }
        }
      }

      // =========================================================================
      // ENRICH AI PROMPT UNTUK PERINTAH MODUL AI (@verifyai, @deep verify, @creative)
      // =========================================================================
      const baseMessages = overrideMessages ?? messages;
      let effectiveAiPrompt = userText;

      if (lowerText.startsWith('@verifyai')) {
        const lastAiMsg = [...baseMessages].reverse().find(m => m.role === 'model');
        const focusText = userText.replace(/^@verifyai\s*/i, '').trim();
        effectiveAiPrompt = `[VERIFY-AI PROTOKOL KOREKSI & VALIDASI MANDIRI]\nMohon evaluasi ulang dan koreksi jawaban AI sebelumnya secara kritis dan komprehensif. Periksa kebenaran fakta, data numerik, rumus, logika inferensi, dan jika terdapat kesalahan atau hal yang kurang tepat, perbaiki secara transparan dan detail.\n\n${lastAiMsg ? `Konteks Jawaban AI Sebelumnya:\n"""\n${lastAiMsg.text}\n"""\n` : ''}${focusText ? `Fokus Evaluasi Khusus: ${focusText}` : 'Lakukan evaluasi menyeluruh dan berikan jawaban yang sudah dikoreksi.'}`;
      } else if (lowerText.startsWith('@deep verify')) {
        const query = userText.replace(/^@deep\s+verify\s*/i, '').trim();
        effectiveAiPrompt = `[DEEP REASONING & VERIFICATION PROTOCOL]\nLakukan analisis mendalam dan pemikiran bertahap (step-by-step reasoning) yang terstruktur secara analitis, kritis, dan terverifikasi secara logis sebelum memberikan kesimpulan akhir.\n\nTopik/Pertanyaan:\n${query}`;
      } else if (lowerText.startsWith('@creative')) {
        const query = userText.replace(/^@creative\s*/i, '').trim();
        effectiveAiPrompt = `[CREATIVE DYNAMIC STYLE PROTOCOL]\nAktifkan parameter kreasi ide eksploratif, variasi diksi yang kaya dan ekspresif, eksploratif, serta hasilkan ide-ide inovatif dan out-of-the-box.\n\nTopik/Instruksi:\n${query}`;
      } else if (lowerText.includes('@motion')) {
        // Mode @motion: Menggunakan System Prompt khusus Bluefox Motion
        const motionQuery = userText.replace(/@motion\s*/gi, '').trim();
        effectiveAiPrompt = `${BLUEFOX_MOTION_SYSTEM_PROMPT}\n\nInstruksi Animasi Pengguna:\n${motionQuery || userText}`;
      }

      const activeMemories = getActiveMemories();
      if (activeMemories.length > 0 && !lowerText.startsWith('@verifyai')) {
        effectiveAiPrompt = `[KONTEKS MEMORI PENGGUNA YANG TERSIMPAN:\n${activeMemories.map(m => `- ${m}`).join('\n')}]\n\n${effectiveAiPrompt}`;
      }

      const userMessageId = Date.now().toString();
      const userMessage: Message = {
        id: userMessageId,
        role: 'user',
        text: userText,
        media: media,
      };

      const updatedMessages = [...baseMessages, userMessage];
      setMessages(updatedMessages);

      // Simpan berkas lampiran ke Local Storage dan siapkan attachmentMetadata untuk database
      const attachmentMetadata: any[] = [];
      for (const m of mediaList) {
        if (m.id?.startsWith('video-frame-')) {
          attachmentMetadata.push({
            local_id: m.id,
            name: m.name,
            type: 'image',
            size: m.size || 0,
          });
        } else if (m.url && !m.url.startsWith('blob:')) {
          const saved = saveBase64ToLocalStorage(m.url, m.name || 'image.png', m.type || 'image/png', m.size);
          if (saved) {
            attachmentMetadata.push({
              local_id: saved.local_id,
              name: saved.name,
              type: saved.type,
              size: saved.size,
              pageCount: (m as any).pageCount,
            });
          }
        } else if (m.type === 'video' || m.type === 'audio') {
          attachmentMetadata.push({
            local_id: m.id || `media_${Date.now()}`,
            name: m.name,
            type: m.type,
            size: m.size || 0,
            duration: m.duration || 0,
          });
        }
      }

      // Pastikan sessionId konsisten dan WAJIB terdaftar di tabel session_bluefox sebelum Edge Function dipanggil
      const sessionTitle = userText.length > 30 ? userText.substring(0, 30) + '...' : (userText || 'Percakapan Baru');
      if (sharedAccessMode === 'remix') {
        const forkedId = getValidUUID(null);
        effectiveConvId = forkedId;
        setSharedAccessMode(null);
      } else if (!currentSessionId) {
        try {
          const sessionResult = await createNewSession(sessionTitle, effectiveConvId);
          if (sessionResult && sessionResult.id) {
            effectiveConvId = sessionResult.id;
          }
        } catch (err) {
          console.warn("Info createNewSession di session_bluefox:", err);
        }
      } else {
        effectiveConvId = currentSessionId;
      }

      // Pastikan 100% baris session_bluefox ada (mencegah HTTP 500 foreign key 23503 message_bluefox_session_id_fkey)
      const confirmedSessionId = await ensureSessionExistsInSupabase(effectiveConvId, sessionTitle, activeUserId);
      if (confirmedSessionId) {
        effectiveConvId = confirmedSessionId;
      }

      setCurrentSessionId(effectiveConvId);
      setSupabaseSessionId(effectiveConvId);
      try {
        localStorage.setItem('tmpa_last_active_session_id', effectiveConvId);
      } catch {}

      let currentSessions = [...chatSessions];
      const sessionIdx = currentSessions.findIndex(s => s.id === effectiveConvId);
      if (sessionIdx === -1) {
        const sessionTitle = userText.length > 30 ? userText.substring(0, 30) + '...' : (userText || 'Percakapan Baru');
        const newSession = {
          id: effectiveConvId,
          title: sessionTitle,
          messages: updatedMessages,
          updatedAt: Date.now(),
          model: selectedModel
        };
        currentSessions = [newSession, ...currentSessions];
      } else {
        currentSessions[sessionIdx] = {
          ...currentSessions[sessionIdx],
          messages: updatedMessages,
          updatedAt: Date.now()
        };
      }
      
      saveSessionsToLocal(currentSessions);

      // Kompatibilitas backup
      sendMessageToSupabase(userText, effectiveConvId, 'user').catch(err => {
        console.warn("Info sendMessageToSupabase pengguna:", err);
      });

      abortControllerRef.current = new AbortController();
      timeoutId = setTimeout(() => abortControllerRef.current?.abort(), requestTimeoutSec * 1000);

      // =========================================================================
      // DUAL-ENGINE FALLBACK WEB SEARCH INTENT DETECTION & CONTEXT INJECTION (3-5 MULTI-SEARCH + ADVANCE)
      // =========================================================================
      let attachedSources: SearchSource[] = [];
      let attachedEngine: 'tavily' | 'duckduckgo' | string | undefined = undefined;

      const isSearchTriggered = detectSearchIntent(userText) || lowerText.startsWith('@search') || lowerText.startsWith('@web') || lowerText.startsWith('@cari');
      if (isSearchTriggered) {
        try {
          const searchPayload = await executeDualEngineSearch(userText, {
            forceSearch: true,
            signal: abortControllerRef.current?.signal,
          });

          const mode: SearchModeType = searchPayload.searchMode || 'standard';
          updateUsage(currentEffectiveModel, isVisionNow, mode);

          if (searchPayload.has_sources && searchPayload.sources.length > 0) {
            attachedSources = searchPayload.sources;
            attachedEngine = searchPayload.search_engine_used || 'tavily';
            if (searchPayload.contextSnippet) {
              effectiveAiPrompt += `\n\n${searchPayload.contextSnippet}`;
            }
          }
        } catch (searchErr) {
          console.warn("Client-side search error:", searchErr);
        }
      }

      // Setup placeholder message for real-time streaming typewriter display
      const currentReasoningEffort = getSmartSelectEffort(currentEffectiveModel, smartSelectLevel);

      const aiMessageId = (Date.now() + 1).toString();
      const initialAiMessage: Message = {
        id: aiMessageId,
        role: 'model',
        text: '',
        reasoningEffort: currentReasoningEffort,
        has_sources: attachedSources.length > 0,
        search_engine_used: attachedEngine,
        sources: attachedSources.length > 0 ? attachedSources : undefined,
      };
      setMessages([...updatedMessages, initialAiMessage]);

      // Siapkan konteks langsung dari hasil ekstraksi video/audio (tanpa JSZip)
      const primaryMediaBundle = mediaBundles[0] || null;
      let promptForMedia = '';

      if (primaryMediaBundle) {
        promptForMedia = effectiveAiPrompt.trim() || (
          primaryMediaBundle.type === 'video'
            ? 'Ringkas video ini dan jelaskan kelanjutannya berdasarkan transkrip.'
            : 'Tolong jelaskan dan analisis berkas audio ini berdasarkan transkripsi berikut.'
        );
      }

      // Ekstrak teks dari lampiran file multi-format (TXT, MD, JSON, YAML, kode sumber)
      const docTexts = mediaList
        .filter(m => m.textContent && m.textContent.trim().length > 0)
        .map(m => `\n\n--- [Isi Berkas Lampiran: ${m.name}${m.pageCount ? ` (${m.pageCount} Halaman)` : ''}] ---\n${m.textContent}\n--- [Akhir Berkas: ${m.name}] ---`)
        .join('\n');

      let promptToSend = effectiveAiPrompt;
      if (primaryMediaBundle) {
        const frameCount = collectedImageUrls.length || primaryMediaBundle.extractedFrames?.length || 0;
        const durationSec = Math.round((primaryMediaBundle.duration || 0) * 100) / 100;
        const timelineList = primaryMediaBundle.audioTimeline || [];
        const yesCount = primaryMediaBundle.yesAudioCount ?? timelineList.filter(t => t.status === 'YES AUDIO').length;
        const noCount = primaryMediaBundle.noAudioCount ?? timelineList.filter(t => t.status === 'NO AUDIO').length;
        const timelineLines = timelineList.length > 0
          ? timelineList.map(t => `  - ${t.timestamp} (detik ${t.detik}): ${t.status}`).join('\n')
          : '  - Tidak ada data timeline audio';

        const specialMediaPrompt = [
          '[ANALISIS MEDIA LANGSUNG - MODEL VISION AGNES & TRANSKRIP WHISPER]',
          `Pengguna melampirkan ${primaryMediaBundle.type === 'video' ? `video dengan ${frameCount} frame gambar JPG langsung ke model Vision` : 'berkas audio'}.`,
          `- source_file: ${primaryMediaBundle.name}`,
          `- duration_seconds: ${durationSec}`,
          `- total_frames_vision: ${frameCount}`,
          primaryMediaBundle.transcriptionText
            ? `[HASIL TRANSKRIPSI WHISPER (whisper-large-v3-turbo)]\n"""\n${primaryMediaBundle.transcriptionText}\n"""`
            : '[HASIL TRANSKRIPSI WHISPER]: Tidak ada ucapan/suara yang tertranskripsi.',
          ...(timelineList.length > 0
            ? [`- deteksi_audio_per_detik: ${yesCount} detik YES AUDIO, ${noCount} detik NO AUDIO`, '', '[TIMELINE STATUS AUDIO PER DETIK]', timelineLines]
            : []),
          '',
          `Instruksi / Prompt Pengguna:`,
          promptForMedia,
        ].join('\n');

        promptToSend = `${specialMediaPrompt}${docTexts ? `\n${docTexts}` : ''}`;
      } else if (isPdfBatch) {
        promptToSend = effectiveAiPrompt.trim() || 'Ringkas isi dokumen PDF ini secara lengkap.';
      } else if (docTexts) {
        if (effectiveAiPrompt.trim()) {
          promptToSend = `${effectiveAiPrompt}\n\n${docTexts}`;
        } else {
          const fileNames = mediaList.map(m => m.name).join(', ');
          promptToSend = `Berikut adalah berkas lampiran (${fileNames}) yang saya unggah:\n${docTexts}\n\nTolong baca, telaah, dan berikan analisis atau ringkasan lengkap dari isi berkas di atas.`;
        }
      } else if (!promptToSend.trim() && onlyImageUrl) {
        promptToSend = 'Deskripsikan gambar ini.';
      } else if (!promptToSend.trim()) {
        promptToSend = 'Halo';
      }

      // Siapkan riwayat pesan sebelumnya untuk konteks backend
      const formattedHistory = baseMessages
        .filter(m => !m.scriptGate && Boolean(m.text?.trim()))
        .slice(-10)
        .map(m => ({
          role: m.role === 'user' ? 'user' : 'assistant',
          text: m.text,
          content: m.text,
          message: m.text
        }));

      // =========================================================================
      // STRICT VERIFICATION: 3 MODEL BAWAAN BLUEFOX VS MODEL CUSTOM API
      // 1. Identifikasi apakah nama model yang dipilih cocok dengan 3 model bawaan Bluefox:
      //    - agnes-3.0-flash (Bluefox Pro)
      //    - agnes-2.5-flash (Bluefox Standard)
      //    - glm-4.7-flash (Bluefox Dilo)
      // =========================================================================
      // Ambil nama model yang dipilih user
      const rawChosenName = (currentEffectiveModel || selectedModel || 'agnes-2.5-flash').trim();

      // Cek kecocokan terhadap model aktif Bluefox
      const isProMatch =
        rawChosenName === 'agnes-3.0-flash' ||
        rawChosenName === 'bluefox_pro' ||
        rawChosenName === 'bluefox-pro' ||
        rawChosenName === 'pro';

      const isStandardMatch = 
        rawChosenName === 'agnes-2.5-flash' || 
        rawChosenName === 'bluefox_standard' || 
        rawChosenName === 'bluefox-standard' || 
        rawChosenName === 'tencent-hy3-free' || 
        rawChosenName === 'jev' || 
        rawChosenName === 'tmpa_v1';

      const isDiloMatch = 
        rawChosenName === 'glm-4.7-flash' || 
        rawChosenName === 'deepseek-v4.1-flash-free' || 
        rawChosenName === 'bluefox_dilo' || 
        rawChosenName === 'bluefox-dilo' || 
        rawChosenName === 'dilo' || 
        rawChosenName === 'glm' ||
        rawChosenName === 'laguna-s-2.1' || 
        rawChosenName === 'longcat-2.0-free';

      const isMotionTriggered = isUserAdmin(user) && lowerText.includes('@motion');
      const activeSystemPrompt = isMotionTriggered
        ? `${BLUEFOX_SYSTEM_PROMPT}\n\n${BLUEFOX_MOTION_SYSTEM_PROMPT}`
        : BLUEFOX_SYSTEM_PROMPT;
      const effectiveCustomInstruction = isMotionTriggered
        ? (customInstruction ? `${customInstruction}\n\n${BLUEFOX_MOTION_SYSTEM_PROMPT}` : BLUEFOX_MOTION_SYSTEM_PROMPT)
        : (customInstruction || "");

      let internalModelId = 'agnes-2.5-flash';
      if (isVisionNow || isProMatch) {
        internalModelId = 'agnes-3.0-flash';
      } else if (isDiloMatch) {
        internalModelId = 'glm-4.7-flash';
      } else if (isStandardMatch) {
        internalModelId = 'agnes-2.5-flash';
      }

      const effectiveEffort = getSmartSelectEffort(internalModelId, smartSelectLevel);

      const chatPayload: any = {
        sessionId: effectiveConvId,
        userMessage: promptToSend,
        message: promptToSend,
        prompt: promptToSend,
        history: formattedHistory,
        conversation_id: effectiveConvId,
        session_id: effectiveConvId,
        user_id: activeUserId || user?.id || null,
        userId: activeUserId || user?.id || null,
        is_bluefox_native: true,
        isBluefoxNative: true,
        model: internalModelId,
        model_id: internalModelId,
        modelId: internalModelId,
        id_model: internalModelId,
        selected_model: internalModelId,
        selected_model_id: internalModelId,
        selectedModel: internalModelId,
        raw_model: currentEffectiveModel || internalModelId,
        raw_model_id: currentEffectiveModel || internalModelId,
        resolved_model: internalModelId,
        resolvedModel: internalModelId,
        model_name: getModelDisplayName(internalModelId),
        is_vision: isVisionNow,
        isVision: isVisionNow,
        reasoning_mode: smartSelectLevel === 'high' || smartSelectLevel === 'max' ? 'penalaran' : 'standar',
        reasoningMode: smartSelectLevel === 'high' || smartSelectLevel === 'max' ? 'penalaran' : 'standar',
        reasoning_effort: effectiveEffort,
        reasoningEffort: effectiveEffort,
        effort: effectiveEffort,
        smart_select_level: smartSelectLevel,
        smartSelectLevel: smartSelectLevel,
        customInstruction: effectiveCustomInstruction,
        custom_instruction: effectiveCustomInstruction,
        system_prompt: activeSystemPrompt,
        systemPrompt: activeSystemPrompt,
        stream: false
      };

      if (onlyImageUrl) {
        // Format standar + format multimodal OpenAI/Neosantara resmi untuk agnes-3.0-flash Vision:
        // content: [{ type: "text", text }, { type: "image_url", image_url: { url } }]
        const agnesVisionContentParts: Array<
          | { type: 'text'; text: string }
          | { type: 'image_url'; image_url: { url: string } }
        > = [
          { type: 'text', text: promptToSend },
          ...collectedImageUrls.map((imgUrl) => ({
            type: 'image_url' as const,
            image_url: { url: imgUrl },
          })),
        ];

        const visionMessages = [
          ...formattedHistory.map((h: any) => ({
            role: h.role,
            content: h.text || h.content || '',
          })),
          {
            role: 'user',
            content: agnesVisionContentParts,
          },
        ];

        chatPayload.vision_format = 'openai_multimodal';
        chatPayload.content_parts = agnesVisionContentParts;
        chatPayload.multimodal_content = agnesVisionContentParts;
        chatPayload.vision_messages = visionMessages;
        chatPayload.messages = visionMessages;
        chatPayload.image_url = onlyImageUrl;
        chatPayload.imageUrl = onlyImageUrl;
        chatPayload.image = onlyImageUrl;
        chatPayload.image_urls = collectedImageUrls;
        chatPayload.imageUrls = collectedImageUrls;
        chatPayload.images = collectedImageUrls;
        if (onlyImageUrl.includes('base64,')) {
          const b64 = onlyImageUrl.split('base64,')[1];
          chatPayload.image_base64 = b64;
          chatPayload.base64_image = b64;
        }
      }

      if (primaryMediaBundle) {
        chatPayload.user_prompt = promptForMedia;
        chatPayload.media_type = primaryMediaBundle.type;
        chatPayload.transcript = primaryMediaBundle.transcriptionText || '';
        chatPayload.transcription_text = primaryMediaBundle.transcriptionText || null;
        chatPayload.audio_timeline = primaryMediaBundle.audioTimeline || [];
        chatPayload.total_frames = collectedImageUrls.length || primaryMediaBundle.extractedFrames?.length || 0;
        chatPayload.yes_audio_seconds = primaryMediaBundle.yesAudioCount ?? 0;
        chatPayload.no_audio_seconds = primaryMediaBundle.noAudioCount ?? 0;
      }

      if (shouldUseProcessMedia) {
        const framesPayload: Array<{
          second?: number;
          page?: number;
          file_name: string;
          mime_type: string;
          size_kb?: number;
          base64: string;
        }> = [];
        const seenFrameData = new Set<string>();

        if (primaryMediaBundle?.extractedFrames?.length) {
          for (const frame of primaryMediaBundle.extractedFrames) {
            if (frame.dataUrl && !seenFrameData.has(frame.dataUrl)) {
              seenFrameData.add(frame.dataUrl);
              framesPayload.push({
                second: frame.detik,
                ...(frame.page !== undefined ? { page: frame.page } : {}),
                file_name: frame.nama_file_gambar || `video_frame_${String(framesPayload.length + 1).padStart(2, '0')}.jpg`,
                mime_type: 'image/jpeg',
                size_kb: frame.ukuran_kb,
                base64: frame.dataUrl,
              });
            }
          }
        }

        for (const img of imageAttachments) {
          if (img.url && !seenFrameData.has(img.url)) {
            seenFrameData.add(img.url);
            const idx = framesPayload.length;
            const computedSizeKb = img.sizeKb ?? (img.size ? Number((img.size / 1024).toFixed(1)) : undefined);
            framesPayload.push({
              ...(img.pageNumber !== undefined ? { page: img.pageNumber } : { second: idx }),
              file_name: img.name || `frame_${String(idx + 1).padStart(2, '0')}.jpg`,
              mime_type: 'image/jpeg',
              ...(computedSizeKb !== undefined ? { size_kb: computedSizeKb } : {}),
              base64: img.url,
            });
          }
        }

        for (const rawUrl of collectedImageUrls) {
          if (rawUrl && !seenFrameData.has(rawUrl)) {
            seenFrameData.add(rawUrl);
            const idx = framesPayload.length;
            framesPayload.push({
              second: idx,
              file_name: `frame_${String(idx + 1).padStart(2, '0')}.jpg`,
              mime_type: 'image/jpeg',
              base64: rawUrl,
            });
          }
        }

        chatPayload.session_title = sessionTitle;
        chatPayload.frames = framesPayload;

        if (isVideoBatch) {
          chatPayload.media_type = 'video';
          chatPayload.transcript = primaryMediaBundle?.transcriptionText || '';
        } else if (isPdfBatch) {
          const combinedPdfText = pdfAttachments.map(p => p.pdfText).filter(Boolean).join('\n\n');
          const primaryPdfName = pdfAttachments.find(p => p.pdfName)?.pdfName || pdfAttachments[0]?.name || 'document.pdf';
          chatPayload.media_type = 'pdf';
          chatPayload.pdf_name = primaryPdfName;
          chatPayload.pdf_text = combinedPdfText;
        } else {
          chatPayload.media_type = 'image';
        }

        chatPayload.user_prompt = effectiveAiPrompt.trim() || promptForMedia || promptToSend;
      }

      // Panggil Supabase Edge Function:
      // Pemicu Edge Function function-calling-bluefox jika prompt berupa slash command (misal /google workspace)
      if (userText.trim().startsWith('/') && activeUserId) {
        callFunctionCallingEdge({
          sessionId: effectiveConvId,
          userId: activeUserId,
          userMessage: userText
        }).catch(err => {
          console.warn('[function-calling-bluefox execution ping]:', err);
        });
      }

      // Khusus untuk @motion memanggil 'motion-generator' (mencegah timeout proses generate animasi yang lama)
      let response: Response;
      let motionEdgeData: any = null;
      let motionMessageId: string | undefined = undefined;

      if (isMotionTriggered) {
        const chosenMotionModel = motionModelOverride || selectedMotionModel || 'agnes-2.5-flash';

        // 1. Simpan pesan user terlebih dahulu ke tabel message_bluefox
        try {
          const { data: insertedMsg, error: insertError } = await supabase
            .from('message_bluefox')
            .insert({
              session_id: effectiveConvId,
              user_message: userText,
              model: chosenMotionModel,
              ai_response: 'Memulai proses...'
            })
            .select()
            .single();

          if (!insertError && insertedMsg) {
            motionMessageId = insertedMsg.id;
            console.log('[message_bluefox] Pesan @motion berhasil disimpan, ID:', insertedMsg.id, 'Model:', chosenMotionModel);
          } else if (insertError) {
            console.warn('[message_bluefox] Info simpan pesan awal @motion:', insertError.message);
          }
        } catch (dbErr) {
          console.warn('[message_bluefox] Error simpan awal @motion:', dbErr);
        }

        // 2. Panggil Edge Function motion-generator secara asinkron
        try {
          motionEdgeData = await invokeMotionGenerator({
            ...chatPayload,
            message_id: motionMessageId,
            prompt: userText,
            system_prompt: activeSystemPrompt,
            model: chosenMotionModel,
            session_id: effectiveConvId
          }, abortControllerRef.current?.signal);
        } catch (motionErr: any) {
          if (abortControllerRef.current?.signal.aborted) {
            throw new DOMException('Request aborted', 'AbortError');
          }
          console.warn("⚠️ Direct motion-generator error, fallback to bluefox-processor:", motionErr?.message);
          motionEdgeData = await invokeBluefoxProcessor({
            ...chatPayload,
            model: chosenMotionModel
          }, abortControllerRef.current?.signal);
        }

        // KETIKA WEBSITE MENDAPATKAN RESPON AI DARI @MOTION:
        // Otomatis kasih animasi "rander full code & preview" selama 20 detik baru diberikan ke user
        setIsMotionFinalizing(true);
        await new Promise<void>((resolve) => {
          motionFinalizeResolverRef.current = resolve;
          // Guard timeout 21 detik jika komponen unmount
          setTimeout(() => {
            if (motionFinalizeResolverRef.current) {
              motionFinalizeResolverRef.current();
              motionFinalizeResolverRef.current = null;
            }
          }, 21000);
        });

        response = new Response(JSON.stringify(motionEdgeData), {
          status: 200,
          headers: { "Content-Type": "application/json" }
        });
      } else {
        try {
          const edgeData = shouldUseProcessMedia
            ? await invokeProcessMedia(chatPayload, abortControllerRef.current.signal)
            : await invokeBluefoxProcessor(chatPayload, abortControllerRef.current.signal);
          response = new Response(JSON.stringify(edgeData), {
            status: 200,
            headers: { "Content-Type": "application/json" }
          });
        } catch (edgeErr: any) {
          if (abortControllerRef.current?.signal.aborted) {
            throw new DOMException('Request aborted', 'AbortError');
          }
          console.warn("⚠️ Direct Edge Function error:", edgeErr?.message);

        const isAuthError = edgeErr?.status === 401 || edgeErr?.status === 403 || /autentikasi|unauthorized|jwt|token/i.test(edgeErr?.message || '');
        let fallbackHandled = false;

        // Coba fallback ke /api/chat HANYA jika bukan auth error (karena 401 harus ditangani oleh Supabase, bukan /api/chat)
        if (!isAuthError) {
          try {
            const chatRes = await fetch("/api/chat", {
              method: "POST",
              headers: {
                "Content-Type": "application/json"
              },
              credentials: "include",
              body: JSON.stringify(chatPayload),
              signal: abortControllerRef.current.signal
            });
            // Abaikan respons 405 (Method Not Allowed) atau 404 (Not Found) yang umum terjadi pada hosting statis seperti Vercel / Cloudflare Pages
            if (chatRes.status !== 405 && chatRes.status !== 404) {
              response = chatRes;
              fallbackHandled = true;
            } else {
              console.warn(`⚠️ Rute /api/chat tidak aktif di host ini (HTTP ${chatRes.status}). Mengabaikan fallback static.`);
            }
          } catch (chatFetchErr) {
            console.warn("⚠️ Fallback /api/chat gagal:", chatFetchErr);
          }
        }

        if (!fallbackHandled) {
          // Gunakan status & detail error asli dari Supabase Edge Function
          const errorStatus = edgeErr?.status || (isAuthError ? 401 : 500);
          const errorPayload = {
            success: false,
            error: edgeErr?.message || (isAuthError ? "Autentikasi gagal" : "Edge function error"),
            status: errorStatus,
            endpoint: edgeErr?.endpoint,
            rawResponse: edgeErr?.rawResponse,
            supabaseData: edgeErr?.data
          };
          response = new Response(JSON.stringify(errorPayload), {
            status: errorStatus,
            headers: { "Content-Type": "application/json" }
          });
        }
      }
    }

    if (abortControllerRef.current?.signal.aborted) {
        throw new DOMException('Request aborted', 'AbortError');
      }

      let result: any = {};
      try {
        const textResp = await response.text();
        try {
          result = JSON.parse(textResp);
        } catch {
          result = { rawText: textResp };
        }
      } catch {
        result = {};
      }

      // Ekstraksi jawaban teks universal dari berbagai format respons AI
      // (OpenAI choices[0].message.content, Router Bynara, Supabase Edge, nested data, Gemini candidates, dan SSE rawText)
      let extractedReply = '';

      if (typeof result?.reply === 'string' && result.reply.trim()) {
        extractedReply = result.reply;
      } else if (typeof result?.text === 'string' && result.text.trim()) {
        extractedReply = result.text;
      } else if (typeof result?.response === 'string' && result.response.trim()) {
        extractedReply = result.response;
      } else if (typeof result?.message_text === 'string' && result.message_text.trim()) {
        extractedReply = result.message_text;
      } else if (result?.choices?.[0]?.message?.content) {
        extractedReply = result.choices[0].message.content;
      } else if (result?.choices?.[0]?.text) {
        extractedReply = result.choices[0].text;
      } else if (result?.choices?.[0]?.delta?.content) {
        extractedReply = result.choices[0].delta.content;
      } else if (result?.data?.reply) {
        extractedReply = result.data.reply;
      } else if (result?.data?.choices?.[0]?.message?.content) {
        extractedReply = result.data.choices[0].message.content;
      } else if (result?.data?.content) {
        extractedReply = result.data.content;
      } else if (result?.data?.text) {
        extractedReply = result.data.text;
      } else if (typeof result?.message === 'string' && result.message.trim() && result.success !== false && !result.error) {
        extractedReply = result.message;
      } else if (result?.message?.content && typeof result.message.content === 'string') {
        extractedReply = result.message.content;
      } else if (typeof result?.content === 'string' && result.content.trim()) {
        extractedReply = result.content;
      } else if (typeof result?.output === 'string' && result.output.trim()) {
        extractedReply = result.output;
      } else if (typeof result?.result === 'string' && result.result.trim()) {
        extractedReply = result.result;
      } else if (typeof result?.answer === 'string' && result.answer.trim()) {
        extractedReply = result.answer;
      } else if (result?.candidates?.[0]?.content?.parts?.[0]?.text) {
        extractedReply = result.candidates[0].content.parts[0].text;
      } else if (typeof result?.rawText === 'string' && result.rawText.trim()) {
        const raw = result.rawText;
        const sseMatches = raw.match(/data:\s*(\{.*\})/g);
        if (sseMatches && sseMatches.length > 0) {
          let combinedStream = '';
          for (const m of sseMatches) {
            try {
              const parsed = JSON.parse(m.replace(/^data:\s*/, ''));
              const delta = parsed.choices?.[0]?.delta?.content || parsed.choices?.[0]?.message?.content || parsed.delta || parsed.reply || '';
              combinedStream += delta;
            } catch {}
          }
          if (combinedStream.trim()) {
            extractedReply = combinedStream;
          }
        }
        if (!extractedReply && !raw.startsWith('{') && raw.length > 5) {
          extractedReply = raw;
        }
      }

      // Khusus untuk respons @motion dari generate-animation:
      // Pastikan kode terbungkus dalam [BLUEFOX_MOTION] jika edge function mengembalikan kode langsung
      if (isMotionTriggered) {
        const directCode = result?.code || result?.animation || result?.generated_code || result?.html || motionEdgeData?.code || motionEdgeData?.animation || motionEdgeData?.generated_code || motionEdgeData?.html;
        if (directCode && typeof directCode === 'string' && !extractedReply.includes('[BLUEFOX_MOTION]')) {
          extractedReply = `Tentu, berikut adalah animasi visual berbasis kode yang telah dibuat:\n\n[BLUEFOX_MOTION]\n${directCode.trim()}\n[/BLUEFOX_MOTION]`;
        } else if (extractedReply && !extractedReply.includes('[BLUEFOX_MOTION]')) {
          if (extractedReply.includes('<!DOCTYPE') || extractedReply.includes('<html') || (extractedReply.includes('<style') && extractedReply.includes('<div')) || extractedReply.includes('<svg')) {
            extractedReply = `Berikut animasi visual berbasis kode yang siap dirender:\n\n[BLUEFOX_MOTION]\n${extractedReply.trim()}\n[/BLUEFOX_MOTION]`;
          }
        }
      }

      if (result?.data?.sources && Array.isArray(result.data.sources) && result.data.sources.length > 0) {
        attachedSources = result.data.sources;
        if (result.data.search_engine_used) {
          attachedEngine = result.data.search_engine_used;
        }
      }

      const hasValidText = Boolean(extractedReply && extractedReply.trim().length > 0);
      const isExplicitError = !response.ok || result.success === false || (result.error && !hasValidText);

      if (isExplicitError) {
        const status = response.status;
        const rawError = String(
          result.error ||
            result.supabaseData?.error ||
            result.supabaseData?.message ||
            (result.success === false && result.message) ||
            result.rawResponse ||
            result.rawText ||
            ''
        ).trim();
        const endpointInfo = String(
          result.endpoint ||
            (shouldUseProcessMedia
              ? 'https://jjlanjshpyklqayjzxyy.supabase.co/functions/v1/process-media'
              : 'https://jjlanjshpyklqayjzxyy.supabase.co/functions/v1/bluefox-processor-')
        );
        const isId = lang === 'id';

        // Jika HTTP 401, pastikan ke Supabase Auth apakah sesi benar-benar berakhir sebelum memunculkan popup login
        if (status === 401) {
          try {
            const { data: { user: activeAuthUser } } = await supabase.auth.getUser();
            if (!activeAuthUser) {
              setSessionLostModal({ isOpen: true, reason: 'session_lost' });
            }
          } catch {}
        }

        if (isAdminBadge) {
          let errorCategory = isId ? `Error Supabase / Edge Function (HTTP ${status || 'Error'})` : `Supabase / Edge Function Error (HTTP ${status || 'Error'})`;
          let friendlyReason = rawError || (isId ? 'Supabase mengembalikan respons error tanpa pesan detail.' : 'Supabase returned an error without details.');
          let suggestion = isId ? 'Periksa log Edge Function di Dashboard Supabase atau status upstream API.' : 'Check Edge Function logs in Supabase Dashboard or upstream API status.';

          if (status === 400 || /bad request|invalid request/i.test(rawError)) {
            errorCategory = isId ? 'Supabase / Edge HTTP 400 Bad Request' : 'Supabase / Edge HTTP 400 Bad Request';
          } else if (status === 404 || /not found/i.test(rawError)) {
            errorCategory = isId ? 'Supabase / Edge HTTP 404 Not Found' : 'Supabase / Edge HTTP 404 Not Found';
            suggestion = isId ? 'Pastikan nama dan URL Edge Function Supabase sudah ter-deploy dan aktif.' : 'Verify the Supabase Edge Function URL is deployed and active.';
          } else if (status === 413 || /payload|too large|request entity|size/i.test(rawError)) {
            errorCategory = isId ? 'Supabase / Edge HTTP 413 Payload Too Large' : 'Supabase / Edge HTTP 413 Payload Too Large';
          } else if (status === 429 || /rate limit|quota|exceeded|too many/i.test(rawError)) {
            errorCategory = isId ? 'Supabase / Upstream HTTP 429 Rate Limit' : 'Supabase / Upstream HTTP 429 Rate Limit';
          } else if (status === 401 || status === 403 || /jwt|unauthorized/i.test(rawError)) {
            errorCategory = isId ? `Supabase Auth / Edge Error (HTTP ${status || 401})` : `Supabase Auth / Edge Error (HTTP ${status || 401})`;
          } else if (status === 502 || /bad gateway/i.test(rawError)) {
            errorCategory = isId ? 'Supabase Edge HTTP 502 Bad Gateway' : 'Supabase Edge HTTP 502 Bad Gateway';
          } else if (status === 504 || /timeout|gateway/i.test(rawError)) {
            errorCategory = isId ? 'Supabase Edge HTTP 504 Gateway Timeout' : 'Supabase Edge HTTP 504 Gateway Timeout';
          } else if (status >= 500) {
            errorCategory = isId ? `Supabase Internal Error (HTTP ${status})` : `Supabase Internal Error (HTTP ${status})`;
          }

          const rawJsonDetails = result.rawResponse || (result.supabaseData ? JSON.stringify(result.supabaseData) : rawError);
          const formattedAdminError = [
            `### Detail Error: ${errorCategory}`,
            '',
            friendlyReason,
            '',
            `| Parameter | ${isId ? 'Detail Supabase' : 'Supabase Detail'} |`,
            '| :--- | :--- |',
            `| **Endpoint** | \`${endpointInfo}\` |`,
            `| **${isId ? 'Status HTTP' : 'HTTP Status'}** | \`${status || 'Error'}\` |`,
            `| **${isId ? 'Respons Mentah Supabase' : 'Raw Supabase Response'}** | \`${String(rawJsonDetails || (isId ? 'Tidak ada respons tambahan' : 'No additional response')).slice(0, 400)}\` |`,
            mediaList.length > 0 ? `| **${isId ? 'Berkas Terkait' : 'Associated Files'}** | ${mediaList.map(m => `\`${m.name}\``).join(', ')} |` : '',
            '',
            `> **${isId ? 'Catatan Developer:' : 'Developer Note:'}**`,
            `> ${suggestion}`
          ].filter(Boolean).join('\n');

          throw new Error(formattedAdminError);
        }

        // Pesan error sederhana dan ramah untuk pengguna biasa (non-badge, tanpa istilah Supabase/HTTP/server teknis)
        let userFriendlyMessage = isId
          ? 'Maaf, permintaan Anda belum dapat diproses saat ini. Silakan coba kirim ulang beberapa saat lagi.'
          : 'Sorry, your request could not be processed right now. Please try again in a moment.';

        if (status === 413 || /payload|too large|request entity|size/i.test(rawError)) {
          userFriendlyMessage = isId
            ? 'Ukuran teks atau file yang Anda lampirkan terlalu besar. Coba kurangi ukurannya atau kirim bagian yang lebih ringkas.'
            : 'The text or file you attached is too large. Please try reducing its size or sending a shorter excerpt.';
        } else if (status === 429 || /rate limit|quota|exceeded|too many/i.test(rawError)) {
          userFriendlyMessage = isId
            ? 'Layanan sedang menerima banyak permintaan. Mohon tunggu sekitar 1 hingga 2 menit lalu coba kirim lagi.'
            : 'The service is currently busy. Please wait 1 to 2 minutes and try sending again.';
        } else if (status === 504 || /timeout|gateway/i.test(rawError)) {
          userFriendlyMessage = isId
            ? 'Proses membutuhkan waktu lebih lama dari biasanya. Coba ajukan pertanyaan yang lebih singkat atau ulangi sebentar lagi.'
            : 'Processing took longer than usual. Please try a shorter question or try again shortly.';
        } else if (/vision|image|unsupported|mime/i.test(rawError)) {
          userFriendlyMessage = isId
            ? 'Format file atau gambar yang Anda kirim belum didukung. Pastikan formatnya benar lalu coba kembali.'
            : 'The uploaded file or image format is not supported. Please check the format and try again.';
        } else if (status === 400 || /bad request|invalid request/i.test(rawError)) {
          userFriendlyMessage = isId
            ? 'Pesan atau lampiran Anda belum dapat dibaca dengan benar. Periksa kembali isinya lalu coba kirim ulang.'
            : 'Your message or attachment could not be read properly. Please check it and try sending again.';
        } else if (status === 401 || status === 403) {
          userFriendlyMessage = isId
            ? 'Akses sesi Anda perlu disegarkan. Coba kirim ulang pesan Anda, atau login kembali ke TMPA jika kendala masih muncul.'
            : 'Your session needs a quick refresh. Please try sending again, or log back in to TMPA if the issue persists.';
        }

        const formattedUserError = [
          `### ${isId ? 'Pesan Belum Dapat Diproses' : 'Request Could Not Be Processed'}`,
          '',
          userFriendlyMessage,
        ].join('\n');

        throw new Error(formattedUserError);
      }

      if (hasValidText) {
        let fullReply = extractedReply;
        const rawThinking = result.thinking || result.reasoning || result.reasoning_content || result.thought || '';
        if (rawThinking && !fullReply.includes('<think>')) {
          fullReply = `<think>${rawThinking}</think>\n\n${fullReply}`;
        }

        // If edge response already returns sources, use them
        if (result.sources && Array.isArray(result.sources)) {
          attachedSources = result.sources;
          attachedEngine = result.search_engine_used || attachedEngine || 'tavily';
        }

        // Tampilkan teks dengan efek ketikan (Typewriter Streaming) per kata seperti GPT / Gemini
        const tokens = fullReply.match(/\S+\s*/g) || [fullReply];
        let currentTyped = '';

        await new Promise<void>((resolve) => {
          let tokenIndex = 0;
          const chunkSize = Math.max(1, Math.floor(tokens.length / 80));
          const intervalMs = 16;

          typewriterIntervalRef.current = setInterval(() => {
            if (abortControllerRef.current?.signal.aborted) {
              if (typewriterIntervalRef.current) clearInterval(typewriterIntervalRef.current);
              typewriterIntervalRef.current = null;
              resolve();
              return;
            }

            for (let i = 0; i < chunkSize && tokenIndex < tokens.length; i++) {
              currentTyped += tokens[tokenIndex];
              tokenIndex++;
            }

            aiReplyText = currentTyped;
            setMessages(prev => {
              const next = [...prev];
              const targetIdx = next.findIndex(m => m.id === aiMessageId);
              if (targetIdx !== -1) {
                next[targetIdx] = { 
                  ...next[targetIdx], 
                  text: currentTyped,
                  reasoningEffort: currentReasoningEffort,
                  has_sources: attachedSources.length > 0,
                  search_engine_used: attachedEngine,
                  sources: attachedSources.length > 0 ? attachedSources : undefined
                };
              }
              return next;
            });

            if (tokenIndex >= tokens.length) {
              if (typewriterIntervalRef.current) clearInterval(typewriterIntervalRef.current);
              typewriterIntervalRef.current = null;
              resolve();
            }
          }, intervalMs);
        });
      }

      if (!aiReplyText.trim()) {
        aiReplyText = lang === 'id' ? "Respons AI tidak menghasilkan teks." : "AI response produced no text.";
        setMessages(prev => {
          const next = [...prev];
          const targetIdx = next.findIndex(m => m.id === aiMessageId);
          if (targetIdx !== -1) {
            next[targetIdx] = { 
              ...next[targetIdx], 
              text: aiReplyText,
              reasoningEffort: currentReasoningEffort,
              has_sources: attachedSources.length > 0,
              search_engine_used: attachedEngine,
              sources: attachedSources.length > 0 ? attachedSources : undefined
            };
          }
          return next;
        });
      }

      // Hidrasi media_url dari Edge Function process-media / message_bluefox & hindari duplikasi baris DB
      let resolvedMediaUrls = normalizeMediaUrls(
        result?.media_url ?? result?.data?.media_url ?? result?.uploaded_urls ?? result?.urls,
        result?.image_url ?? result?.data?.image_url
      );
      let processMediaSavedInDb = Boolean(
        shouldUseProcessMedia && (result?.saved_to_db || result?.message_id || result?.data?.message_id)
      );

      if (shouldUseProcessMedia) {
        try {
          const dbRows = await openChatRoom(effectiveConvId);
          const rowsArr = Array.isArray(dbRows) ? dbRows : [];
          const latestRow = rowsArr.length > 0 ? rowsArr[rowsArr.length - 1] : null;
          const latestDbMediaUrls = latestRow
            ? normalizeMediaUrls(latestRow.media_url, latestRow.image_url)
            : [];

          if (latestDbMediaUrls.length > 0) {
            resolvedMediaUrls = latestDbMediaUrls;
          }

          if (
            latestRow &&
            (latestDbMediaUrls.length > 0 ||
              latestRow.id === (result?.message_id || result?.data?.message_id) ||
              latestRow.user_message === userText ||
              latestRow.user_message === promptForMedia)
          ) {
            processMediaSavedInDb = true;
          }
        } catch (syncMediaErr) {
          console.warn('Info sinkronisasi media_url dari message_bluefox:', syncMediaErr);
        }
      }

      let hydratedUserMedia = media;
      if (resolvedMediaUrls.length > 0) {
        const preservedNonImage = mediaList.filter(
          (m) => m.type !== 'image' && !(m.url && m.url.startsWith('data:image/'))
        );
        const remoteImageAttachments: MediaAttachment[] = resolvedMediaUrls.map((url, idx) => ({
          id: `media_url_${userMessageId}_${idx}`,
          name: resolvedMediaUrls.length > 1 ? `Frame ${idx + 1}` : 'Gambar',
          type: 'image',
          size: 0,
          url,
        }));
        hydratedUserMedia = [...preservedNonImage, ...remoteImageAttachments];
      }

      const finalUpdatedMessages = hydratedUserMedia !== media
        ? updatedMessages.map((m) =>
            m.id === userMessageId ? { ...m, media: hydratedUserMedia } : m
          )
        : updatedMessages;

      if (hydratedUserMedia !== media) {
        setMessages((prev) =>
          prev.map((m) => (m.id === userMessageId ? { ...m, media: hydratedUserMedia } : m))
        );
      }

      // Simpan percakapan ke tabel message_bluefox & perbarui timestamp session_bluefox
      if (motionMessageId) {
        (async () => {
          try {
            await supabase
              .from('message_bluefox')
              .update({
                ai_response: aiReplyText,
                attachments: attachmentMetadata || []
              })
              .eq('id', motionMessageId);
            console.log('[Supabase message_bluefox] Baris berhasil diperbarui dengan respon akhir AI');
          } catch (err) {
            console.warn("⚠️ [Supabase message_bluefox] Info update respon AI:", err);
          }
        })();
      } else if (!processMediaSavedInDb) {
        saveChatTurn(effectiveConvId, userText, aiReplyText, attachmentMetadata, resolvedMediaUrls).catch(err => {
          console.warn("⚠️ [Supabase message_bluefox] Info simpan pesan (saveChatTurn):", err);
        });
      }
      sendMessageToSupabase(aiReplyText, effectiveConvId, 'assistant').catch(err => {
        console.warn("⚠️ [Supabase] Info simpan pesan asisten:", err);
      });

      // Ekstrak kode animasi [BLUEFOX_MOTION] dari respon AI
      const parsedMotion = parseAiResponse(aiReplyText);
      const detectedMotionCode = (parsedMotion.hasMotionCode && parsedMotion.codeToRender)
        ? parsedMotion.codeToRender
        : undefined;

      if (detectedMotionCode) {
        // Otomatis buka panel samping & suntikkan kode ke iframe srcdoc sesuai alur eksekusi Bluefox
        setActiveMotionCode(detectedMotionCode);
        setIsMotionPanelOpen(true);
      }

      const finalMessages = [...finalUpdatedMessages, {
        id: aiMessageId,
        role: 'model' as const,
        text: aiReplyText,
        reasoningEffort: currentReasoningEffort,
        has_sources: attachedSources.length > 0,
        search_engine_used: attachedEngine,
        sources: attachedSources.length > 0 ? attachedSources : undefined,
        motionCode: detectedMotionCode
      }];

      if (detectedMotionCode) {
        setMessages(finalMessages);
      }

      setChatSessions(prev => {
        const next = [...prev];
        const updateIdx = next.findIndex(s => s.id === effectiveConvId);
        if (updateIdx !== -1) {
          next[updateIdx] = {
            ...next[updateIdx],
            id: effectiveConvId,
            messages: finalMessages,
            updatedAt: Date.now()
          };
        } else {
          next.unshift({
            id: effectiveConvId,
            title: userText.length > 30 ? userText.substring(0, 30) + '...' : userText,
            messages: finalMessages,
            updatedAt: Date.now(),
            model: selectedModel
          });
        }
        saveSessionsToLocal(next);
        return next;
      });

      // Sinkronisasi ringan daftar sesi untuk memperbarui judul di sidebar tanpa mengganggu chat aktif
      fetchUserSessions().then((dbSessions) => {
        if (dbSessions && dbSessions.length > 0) {
          const formatted: ChatSession[] = dbSessions.map((s: any) => ({
            id: s.id,
            title: s.title || 'Percakapan',
            messages: s.id === effectiveConvId ? finalMessages : [],
            updatedAt: s.updated_at ? new Date(s.updated_at).getTime() : Date.now(),
            model: 'agnes-2.5-flash',
            isPinned: false
          }));

          setChatSessions((prev) => {
            const pinnedMap = new Map(prev.filter(p => p.isPinned).map(p => [p.id, true]));
            const prevMessagesMap = new Map(prev.map(p => [p.id, p.messages || []]));
            const combined = formatted.map(f => ({
              ...f,
              isPinned: pinnedMap.has(f.id),
              messages: f.id === effectiveConvId ? finalMessages : (prevMessagesMap.get(f.id) || [])
            }));
            return sortSessions(combined);
          });
        }
      }).catch(() => {});
    } catch (err: any) {
      if (err.name === 'AbortError') {
        if (isUserStoppedRef.current) {
          console.log('Request stopped by user');
          if (aiReplyText && aiReplyText.trim()) {
            sendMessageToSupabase(aiReplyText, effectiveConvId, 'assistant').catch(() => {});
          }
          return;
        }

        // Penanganan waktu tunggu timeout
        const isId = lang === 'id';
        const timeoutMsg = isAdminBadge
          ? [
              `### ${isId ? `Waktu Tunggu Supabase Edge Function Habis (Timeout ${requestTimeoutSec} Detik)` : `Supabase Edge Function Timeout (${requestTimeoutSec}s Timeout)`}`,
              '',
              isId 
                ? `Edge Function Supabase membutuhkan waktu lebih dari ${requestTimeoutSec} detik untuk merespons sehingga koneksi dihentikan otomatis.`
                : `The Supabase Edge Function took more than ${requestTimeoutSec} seconds to respond and the connection was aborted.`,
              '',
              `| Parameter | ${isId ? 'Keterangan' : 'Detail'} |`,
              '| :--- | :--- |',
              `| **${isId ? 'Batas Waktu' : 'Time Limit'}** | ${requestTimeoutSec} ${isId ? 'Detik' : 'Seconds'} |`,
              mediaList.length > 0 ? `| **${isId ? 'Berkas Lampiran' : 'Attachment Files'}** | ${mediaList.map(m => `\`${m.name}\``).join(', ')} |` : '',
            ].filter(Boolean).join('\n')
          : [
              `### ${isId ? 'Waktu Tunggu Habis' : 'Request Timed Out'}`,
              '',
              isId
                ? 'Proses membutuhkan waktu lebih lama dari biasanya. Coba kirim pertanyaan yang lebih singkat atau ulangi beberapa saat lagi.'
                : 'The request took longer than usual. Please try a shorter question or try again in a moment.',
            ].join('\n');

        const errorMessage: Message = {
          id: (Date.now() + 1).toString(),
          role: 'model',
          text: timeoutMsg,
        };
        setMessages(prev => {
          const filtered = prev.filter(m => m.text.trim() !== '');
          return [...filtered, errorMessage];
        });
        showToast(isId ? "Waktu tunggu habis" : "Request timed out");
        return;
      }

      console.error("[FRONTEND CRASH ERROR]:", err);
      const isId = lang === 'id';
      const rawErrMsg = String(err?.message || (isId ? "Gagal memproses pesan dari Supabase Edge Function." : "Failed to process message from Supabase Edge Function.")).trim();
      const isAlreadyFormatted = rawErrMsg.includes('### ') || rawErrMsg.includes('| :--- |');

      const fullDisplay = isAlreadyFormatted
        ? rawErrMsg
        : isAdminBadge
          ? [
              `### ${isId ? 'Detail Error Supabase / Jaringan' : 'Supabase / Network Error Details'}`,
              '',
              rawErrMsg,
              '',
              `| Parameter | ${isId ? 'Detail Supabase' : 'Supabase Detail'} |`,
              '| :--- | :--- |',
              err?.endpoint ? `| **Endpoint** | \`${err.endpoint}\` |` : '',
              err?.status ? `| **Status HTTP** | \`${err.status}\` |` : '',
              err?.rawResponse ? `| **Respons Mentah Supabase** | \`${String(err.rawResponse).slice(0, 400)}\` |` : '',
              mediaList.length > 0 ? `| **${isId ? 'Berkas Terkait' : 'Associated Files'}** | ${mediaList.map(m => `\`${m.name}\``).join(', ')} |` : '',
            ].filter(Boolean).join('\n')
          : [
              `### ${rawErrMsg.includes('Failed to fetch') ? (isId ? 'Koneksi Terganggu' : 'Connection Interrupted') : (isId ? 'Pesan Belum Dapat Diproses' : 'Request Could Not Be Processed')}`,
              '',
              rawErrMsg.includes('Failed to fetch')
                ? (isId
                    ? 'Tidak dapat terhubung ke layanan. Periksa koneksi internet Anda lalu coba kirim ulang.'
                    : 'Unable to connect right now. Please check your internet connection and try again.')
                : (isId
                    ? 'Maaf, terjadi gangguan sementara saat memproses permintaan Anda. Silakan coba kirim ulang sebentar lagi.'
                    : 'Sorry, a temporary issue occurred while processing your request. Please try sending again shortly.'),
            ].join('\n');

      setErrorState(rawErrMsg);
      showToast(isId ? "Terjadi kendala saat mengirim pesan" : "Could not send message");

      const errorMessage: Message = {
        id: (Date.now() + 1).toString(),
        role: 'model',
        text: fullDisplay,
      };
      setMessages(prev => {
        const filtered = prev.filter(m => m.text.trim() !== '');
        return [...filtered, errorMessage];
      });
    } finally {
      if (timeoutId) {
        clearTimeout(timeoutId);
      }
      if (typewriterIntervalRef.current) {
        clearInterval(typewriterIntervalRef.current);
        typewriterIntervalRef.current = null;
      }
      // Matikan loading animasi (...) dalam kondisi apapun
      setMediaUploadWaitMessage(null);
      setIsLoading(false);
      setIsMotionLoading(false);
      setIsMotionFinalizing(false);
      abortControllerRef.current = null;

      // Tandai prompt yang baru dikirim telah berhasil diselesaikan
      try {
        const lastSentRaw = localStorage.getItem('tmpa_recent_sent_prompt');
        if (lastSentRaw) {
          const lastSent = JSON.parse(lastSentRaw);
          lastSent.completed = true;
          localStorage.setItem('tmpa_recent_sent_prompt', JSON.stringify(lastSent));
        }
      } catch {}
    }
  };

  const handleClear = () => {
    if (confirm("Hapus seluruh percakapan?")) {
      setMessages([]);
    }
  };

  const exportChat = (format: 'markdown' | 'json') => {
    if (messages.length === 0) return;
    const fileName = `chat-export-${Date.now()}`;
    let content = '';

    if (format === 'json') {
      content = JSON.stringify(messages, null, 2);
    } else {
      content = messages.map(m => `**${m.role === 'user' ? 'You' : 'AI'}**: \n${m.text}`).join('\n\n---\n\n');
    }

    const blob = new Blob([content], { type: format === 'json' ? 'application/json' : 'text/markdown' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${fileName}.${format === 'json' ? 'json' : 'md'}`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  const [isExportDropdownOpen, setIsExportDropdownOpen] = useState(false);
  const lastAiMessage = [...messages].reverse().find(m => m.role === 'model');
  const maxExpectedLength = 4000;
  const progressPercent = lastAiMessage ? Math.min((lastAiMessage.text.length / maxExpectedLength) * 100, 100) : 0;

  const generateLiveChatRoomForPopup = async () => {
    if (isCreatingLiveChat) return;
    if (!user?.id) {
      setLiveChatPopup((prev) => ({ ...prev, isOpen: false }));
      setSessionLostModal({ isOpen: true, reason: 'login_required' });
      return;
    }

    setIsCreatingLiveChat(true);
    setLiveChatPopup({
      isOpen: true,
      roomId: null,
      inviteUrl: '',
      copied: false,
      error: null,
    });

    try {
      const displayName =
        (user.user_metadata?.display_name as string | undefined) ||
        (user.user_metadata?.full_name as string | undefined) ||
        (user.user_metadata?.name as string | undefined) ||
        user.name ||
        user.email?.split('@')[0] ||
        undefined;

      const { data, error } = await supabase.functions.invoke(
        'create-live-chat-room',
        {
          body: displayName ? { display_name: displayName } : {},
        }
      );

      if (error || !data?.success) {
        let serverErrorMsg: string | undefined = data?.error;
        if (
          !serverErrorMsg &&
          (error as any)?.context &&
          typeof (error as any).context.json === 'function'
        ) {
          try {
            const parsed = await (error as any).context.json();
            if (parsed?.error) serverErrorMsg = String(parsed.error);
          } catch {}
        }
        throw new Error(
          serverErrorMsg || error?.message || 'Gagal membuat room Live Chat.'
        );
      }

      const createdRoomId = String(data.room_id || '');
      const origin = typeof window !== 'undefined' ? window.location.origin : 'https://bluefox.tmpa.my.id';
      const inviteUrl = String(
        data.invite_url || `${origin}/invite/live-chat/${encodeURIComponent(createdRoomId)}`
      );

      setLiveChatPopup({
        isOpen: true,
        roomId: createdRoomId,
        inviteUrl,
        copied: false,
        error: null,
      });
    } catch (err) {
      console.error('Gagal membuat room Live Chat:', err);
      setLiveChatPopup({
        isOpen: true,
        roomId: null,
        inviteUrl: '',
        copied: false,
        error:
          err instanceof Error
            ? err.message
            : 'Gagal membuat room dan tautan undangan. Silakan coba lagi.',
      });
    } finally {
      setIsCreatingLiveChat(false);
    }
  };

  const handleOpenLiveChatPopup = () => {
    if (!isAdminBadge) {
      setIsSidebarOpen(false);
      return;
    }
    if (!user?.id) {
      setIsSidebarOpen(false);
      setSessionLostModal({ isOpen: true, reason: 'login_required' });
      return;
    }
    setIsSidebarOpen(false);
    if (liveChatPopup.roomId && liveChatPopup.inviteUrl && !liveChatPopup.error) {
      setLiveChatPopup((prev) => ({ ...prev, isOpen: true, copied: false }));
      return;
    }
    generateLiveChatRoomForPopup();
  };

  const handleEnterGeneratedLiveChatRoom = () => {
    if (!liveChatPopup.roomId) return;
    const targetRoomId = liveChatPopup.roomId;
    setLiveChatPopup({
      isOpen: false,
      roomId: null,
      inviteUrl: '',
      copied: false,
      error: null,
    });
    if (typeof window !== 'undefined') {
      window.history.pushState({}, '', `/live-chat/${encodeURIComponent(targetRoomId)}`);
    }
    setLiveChatRoomId(targetRoomId);
    setAppState('live-chat-room');
  };

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const onPopState = () => {
      const liveRoute = parseLiveChatRoute(window.location.pathname);
      if (liveRoute) {
        setLiveChatRoomId(liveRoute.roomId);
        setAppState(liveRoute.mode === 'invite' ? 'live-chat-invite' : 'live-chat-room');
      } else if (appState === 'live-chat-invite' || appState === 'live-chat-room') {
        setLiveChatRoomId(null);
        setAppState(user ? 'chat' : 'landing');
      }
    };
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, [appState, user]);

  useEffect(() => {
    const onFrostPopState = () => {
      const route = parseFrostPassRoute(window.location.pathname);
      if (!route) {
        setAppState((prev) => (prev === 'frost-pass' ? (user ? 'chat' : 'landing') : prev));
        return;
      }
      if (!user) {
        try {
          localStorage.setItem(
            TMPA_POST_LOGIN_REDIRECT_KEY,
            route === 'mini-game' ? '/frost-pass/mini-game' : '/frost-pass'
          );
        } catch {}
        setAppState('landing');
        setSessionLostModal({ isOpen: true, reason: 'login_required' });
        return;
      }
      if (hasSessionPassAccess(user)) {
        setFrostPassView(route);
        setAppState('frost-pass');
      } else {
        window.history.replaceState({}, document.title, window.location.origin + '/');
        setAppState('chat');
      }
    };
    window.addEventListener('popstate', onFrostPopState);
    return () => window.removeEventListener('popstate', onFrostPopState);
  }, [user]);

  const handleScroll = (e: React.UIEvent<HTMLElement>) => {
    const target = e.target as HTMLElement;
    const distanceToBottom = target.scrollHeight - target.scrollTop - target.clientHeight;
    if (distanceToBottom > 150) {
      setIsScrolledUp(true);
    } else {
      setIsScrolledUp(false);
    }
  };

  return (
    <>
      {showSplash && <SplashScreen onComplete={() => setShowSplash(false)} />}
      
      {!showSplash && isSyncingSSO && (
        <div className="min-h-screen flex flex-col justify-center items-center bg-[#00050b] text-white px-6">
          <div className="max-w-md w-full bg-gray-900/40 border border-blue-500/10 p-8 rounded-2xl backdrop-blur-2xl text-center space-y-6 shadow-2xl">
            <div className="relative flex justify-center">
              {/* Pulsing deep glow ring */}
              <div className="absolute inset-0 w-16 h-16 bg-blue-500/20 rounded-full filter blur-xl animate-pulse mx-auto"></div>
              {/* Spinner */}
              <div className="relative flex items-center justify-center">
                <Loader2 className="w-12 h-12 text-blue-500 animate-spin" />
              </div>
            </div>
            
            <div className="space-y-2">
              <h2 className="text-xl font-semibold tracking-tight text-white bg-gradient-to-r from-blue-400 via-indigo-300 to-white bg-clip-text text-transparent">
                Sinkronisasi Akun...
              </h2>
              <p className="text-gray-400 text-sm font-medium">
                {syncStatus}
              </p>
            </div>
            
            <div className="pt-2">
              <span className="text-[10px] text-gray-500 uppercase tracking-widest font-mono">
                Sistem Otentikasi Terenkripsi TMPA
              </span>
            </div>
          </div>
        </div>
      )}

      {!showSplash && !isSyncingSSO && authChecking && (
        <div className="min-h-screen flex flex-col justify-center items-center bg-[#00050b] text-white">
          <Loader2 className="w-10 h-10 text-blue-500 animate-spin mb-4" />
          <p className="text-gray-400 font-medium text-sm">Memverifikasi sesi dari website utama, silakan tunggu...</p>
        </div>
      )}

      {!showSplash && !authChecking && authError && (
        <div className="min-h-screen flex flex-col justify-center items-center bg-[#00050b] text-white px-6 text-center">
          <div className="max-w-md w-full bg-gray-900/50 border border-red-500/20 p-8 rounded-2xl backdrop-blur-xl">
            <h2 className="text-xl font-bold text-red-400 mb-3">Gagal Memverifikasi Sesi</h2>
            <p className="text-gray-400 text-sm mb-6 leading-relaxed">
              {authError}
            </p>
            <div className="flex flex-col gap-2.5">
              <button
                onClick={() => redirectToTmpaRelogin()}
                className="w-full bg-blue-600 hover:bg-blue-500 text-white px-6 py-3 rounded-xl font-semibold transition-all cursor-pointer"
              >
                {lang === 'id' ? 'Login kembali ke TMPA' : 'Log back in to TMPA'}
              </button>
              <button
                onClick={() => { setAuthError(null); setAppState('landing'); }}
                className="w-full bg-gray-800 hover:bg-gray-700 text-gray-200 px-6 py-2.5 rounded-xl text-sm font-medium transition-all cursor-pointer"
              >
                {lang === 'id' ? 'Kembali ke Beranda' : 'Back to Home'}
              </button>
            </div>
          </div>
        </div>
      )}
      
      {!showSplash && !authChecking && !authError && appState === 'verify' && (
        <VerifyPage />
      )}

      {!showSplash && !authChecking && !authError && appState === 'integrations' && (
        <IntegrationsPage onBack={() => setAppState(user ? 'chat' : 'landing')} user={user} />
      )}

      {!showSplash && !authChecking && !authError && appState === 'frost-pass' && user && hasSessionPassAccess(user) && (
        <FrostPassModal
          isOpen={true}
          isAdmin={isAdminBadge}
          canAccess={hasSessionPassAccess(user)}
          initialView={frostPassView}
          onViewChange={(view) => {
            setFrostPassView(view);
            if (typeof window !== 'undefined') {
              const target = view === 'mini-game' ? '/frost-pass/mini-game' : '/frost-pass';
              if (window.location.pathname !== target) {
                window.history.pushState({}, '', target);
              }
            }
          }}
          onClose={() => {
            if (typeof window !== 'undefined') {
              window.history.pushState({}, '', '/');
            }
            setAppState('chat');
          }}
          onNotify={(msg) => {
            setShowActionToast(msg);
            setTimeout(() => setShowActionToast(null), 3000);
          }}
        />
      )}

      {!showSplash && !authChecking && !authError && appState === 'live-chat-invite' && liveChatRoomId && (
        <LiveChatInvitePage
          roomId={liveChatRoomId}
          onJoinedRoom={(joinedRoomId) => {
            if (typeof window !== 'undefined') {
              window.history.replaceState({}, document.title, `/live-chat/${encodeURIComponent(joinedRoomId)}`);
            }
            setLiveChatRoomId(joinedRoomId);
            setAppState('live-chat-room');
          }}
          onRedirectLogin={(redirectPath) => {
            try {
              localStorage.setItem(TMPA_POST_LOGIN_REDIRECT_KEY, redirectPath);
            } catch {}
            redirectToTmpaRelogin();
          }}
          onBackToHome={() => {
            if (typeof window !== 'undefined') {
              window.history.replaceState({}, document.title, '/');
            }
            setLiveChatRoomId(null);
            setAppState(user ? 'chat' : 'landing');
          }}
        />
      )}

      {!showSplash && !authChecking && !authError && appState === 'live-chat-room' && liveChatRoomId && user?.id && (
        <BluefoxLiveChatRoom
          roomId={liveChatRoomId}
          currentUserId={user.id}
          currentUserName={
            (user.user_metadata?.display_name as string | undefined) ||
            (user.user_metadata?.full_name as string | undefined) ||
            (user.user_metadata?.name as string | undefined) ||
            user.name ||
            user.email?.split('@')[0] ||
            'Member'
          }
          initialModel={selectedModel}
          onBack={() => {
            if (typeof window !== 'undefined') {
              window.history.pushState({}, '', '/');
            }
            setLiveChatRoomId(null);
            setAppState('chat');
          }}
          onKickedOut={() => {
            if (typeof window !== 'undefined') {
              window.history.replaceState({}, document.title, '/');
            }
            setLiveChatRoomId(null);
            setAppState('chat');
            setShowActionToast(
              lang === 'id'
                ? 'Anda telah dikeluarkan dari room Live Chat oleh host.'
                : 'You were removed from the Live Chat room by the host.'
            );
            setTimeout(() => setShowActionToast(null), 3500);
          }}
        />
      )}

      {!showSplash && !authChecking && !authError && appState === 'landing' && (
        <LandingPage onStart={handleLandingStart} />
      )}
      
      {!showSplash && !authChecking && !authError && appState === 'login' && (
        <LoginPage
          onLoginSuccess={async () => {
            try {
              const { data: { session } } = await supabase.auth.getSession();
              if (session?.user) {
                setUser(session.user);
              }
            } catch {}
            setAppState('chat');
          }}
          onBack={() => setAppState('landing')}
        />
      )}
      
      {!showSplash && !authChecking && !authError && appState === 'chat' && (
        <div className={cn(
          "flex flex-col h-screen font-sans selection:bg-blue-600/20 overflow-hidden relative transition-colors",
          isBlueRilis 
            ? "bg-[#070b14] text-slate-100" 
            : isWinter
              ? "bg-[#6f92bd] text-[#0b2545]"
              : "bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 app-clean-grid"
        )}>
          {/* Subtle light & dark blue backdrop glow for Blue Rilis Home */}
          {isBlueRilis && (
            <div className="absolute inset-0 pointer-events-none overflow-hidden z-0">
              <div className="absolute -top-32 left-1/2 -translate-x-1/2 w-[650px] h-[350px] bg-gradient-to-b from-blue-600/20 via-cyan-500/10 to-transparent blur-3xl rounded-full" />
              <div className="absolute -bottom-40 right-10 w-[500px] h-[350px] bg-gradient-to-t from-blue-900/30 via-blue-800/10 to-transparent blur-3xl rounded-full" />
              <div className="absolute -bottom-40 left-10 w-[500px] h-[350px] bg-gradient-to-t from-indigo-950/25 via-sky-900/10 to-transparent blur-3xl rounded-full" />
            </div>
          )}

          {/* Winter 2026 Bluefox pine forest SVG scene & falling snowflakes */}
          {isWinter && <WinterHomeScene />}

        {/* Header */}
        <header className={cn(
          "sticky top-0 z-20 backdrop-blur-xl shadow-xs transition-colors",
          isBlueRilis 
            ? "bg-[#090f1d]/85 border-b border-blue-500/25 text-white" 
            : isWinter
              ? "winter-home-header text-[#1672b8]"
              : "bg-white/90 dark:bg-slate-950/90 border-b border-slate-200/80 dark:border-slate-800/80"
        )}>
        <div className="max-w-5xl mx-auto px-3 md:px-4 h-14 flex items-center justify-between">
          <div className="flex items-center gap-1.5">
            <button 
              onClick={() => setIsSidebarOpen(true)}
              className={cn(
                "w-10 h-10 -ml-1 rounded-xl flex items-center justify-center transition-colors cursor-pointer",
                isBlueRilis 
                  ? "text-slate-300 hover:text-white hover:bg-slate-800/60" 
                  : isWinter
                    ? "winter-ic-btn"
                    : "text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800/60"
              )}
              title={lang === 'id' ? "Buka Menu & Riwayat" : "Open Menu"}
            >
              <Menu size={20} />
            </button>
            <button 
              onClick={startNewChat}
              className={cn(
                "w-10 h-10 rounded-xl flex items-center justify-center transition-colors cursor-pointer",
                isBlueRilis 
                  ? "text-slate-300 hover:text-white hover:bg-slate-800/60" 
                  : isWinter
                    ? "winter-ic-btn"
                    : "text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800/60"
              )}
              title={lang === 'id' ? "Percakapan Baru" : "New Chat"}
            >
              <SquarePen size={18} />
            </button>
          </div>

          {/* Model Selector Trigger & Dev Mode Badge */}
          <div className="flex items-center gap-2">
            {(() => {
              const modelDisplayName = selectedModel === 'agnes-3.0-flash'
                ? 'bluefox pro' 
                : selectedModel === 'agnes-2.5-flash' 
                ? 'bluefox standard' 
                : 'bluefox Dilo';
              const currentEffort = getSmartSelectEffort(selectedModel, smartSelectLevel);
              const effortLabel = currentEffort.charAt(0).toUpperCase() + currentEffort.slice(1);

              return (
                <div 
                  onClick={() => setIsModelSelectorOpen(true)}
                  className={cn(
                    "flex items-center gap-2 px-3 py-1.5 rounded-full transition-colors cursor-pointer text-xs font-semibold active:scale-95 shadow-xs",
                    isBlueRilis 
                      ? "bg-slate-900/80 hover:bg-slate-850 border border-blue-500/30 text-slate-200" 
                      : isWinter
                        ? "winter-model-pill"
                        : "bg-slate-50 dark:bg-slate-900 hover:bg-slate-100 dark:hover:bg-slate-850 border border-slate-200 dark:border-slate-800 text-slate-700 dark:text-slate-200"
                  )}
                  title="Pilih Model AI & Smart Select"
                >
                  <img
                    src={getModelLogoUrl(selectedModel)}
                    alt={modelDisplayName}
                    className="w-5 h-5 rounded-md object-cover bg-white border border-slate-200 dark:border-slate-700 shrink-0"
                  />
                  <span className="flex items-center gap-1.5">
                    <strong className="text-blue-600 dark:text-blue-400 font-bold">{modelDisplayName}</strong>
                    <span className="text-slate-500 dark:text-slate-400 font-medium">
                      ({effortLabel})
                    </span>
                  </span>
                  {isVisionActive && (
                    <span className="p-1 rounded-full bg-blue-50 dark:bg-blue-950/50 text-blue-600 dark:text-blue-400 border border-blue-200 dark:border-blue-800 shadow-2xs flex items-center justify-center shrink-0" title="Mode Vision Aktif">
                      <Eye size={12} />
                    </span>
                  )}
                  <ChevronDown size={14} className="text-slate-400 shrink-0" />
                </div>
              );
            })()}

            {hasNoLimit && (
              <span
                onClick={() => setIsSettingsOpen(true)}
                className="hidden sm:inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-400 border border-emerald-300 dark:border-emerald-800 text-[10px] font-bold font-mono tracking-tight cursor-pointer hover:bg-emerald-100 transition-colors shadow-2xs"
                title={isCoAdmin && !isDevMode ? 'Badge Co-admin: Batas No Limit Tanpa Batas Aktif' : 'Mode Development (No Limit) Aktif di Browser Ini'}
              >
                <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse" />
                {isCoAdmin && !isDevMode ? 'CO-ADMIN NO LIMIT' : 'NO LIMIT'}
              </span>
            )}
          </div>

          <div className="relative shrink-0 flex items-center gap-1.5">
            {/* Fitur Bagikan ketika AI menjawab sesi chat untuk pertama kali di sebelah tombol download */}
            {messages.some(m => m.role === 'model' && m.text.trim().length > 0) && (
              <button
                onClick={() => setIsShareModalOpen(true)}
                className="h-9 px-2.5 sm:px-3 rounded-xl flex items-center gap-1.5 text-blue-600 dark:text-blue-400 bg-blue-50/80 dark:bg-blue-950/40 hover:bg-blue-100 dark:hover:bg-blue-900/50 border border-blue-200 dark:border-blue-800 text-xs font-semibold transition-all cursor-pointer shadow-xs active:scale-95"
                title={lang === 'id' ? "Bagikan Obrolan" : "Share Chat"}
              >
                <Share2 size={15} />
                <span className="hidden sm:inline">{lang === 'id' ? "Bagikan" : "Share"}</span>
              </button>
            )}

            {/* Tombol Panel Samping Bluefox Motion */}
            {activeMotionCode && (
              <button
                onClick={() => setIsMotionPanelOpen(!isMotionPanelOpen)}
                className={cn(
                  "h-9 px-2.5 sm:px-3 rounded-xl flex items-center gap-1.5 text-xs font-semibold transition-all cursor-pointer shadow-xs active:scale-95 border",
                  isMotionPanelOpen
                    ? "text-white bg-blue-600 border-blue-600 hover:bg-blue-700"
                    : "text-blue-600 dark:text-blue-400 bg-blue-50/80 dark:bg-blue-950/40 hover:bg-blue-100 dark:hover:bg-blue-900/50 border-blue-200 dark:border-blue-800"
                )}
                title={lang === 'id' ? "Buka/Tutup Panel Animasi (Motion)" : "Toggle Motion Panel"}
              >
                <Film size={15} />
                <span className="hidden sm:inline">Motion</span>
              </button>
            )}

            <button
              onClick={() => setIsExportDropdownOpen(!isExportDropdownOpen)}
              className={cn(
                "w-10 h-10 rounded-xl flex items-center justify-center transition-colors cursor-pointer",
                isWinter
                  ? "winter-ic-btn"
                  : "text-slate-500 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800/60"
              )}
              title={lang === 'id' ? "Export Konversasi" : "Export Chat"}
            >
              <Download size={18} />
            </button>
            <AnimatePresence>
              {isExportDropdownOpen && (
                <>
                  <div 
                    className="fixed inset-0 z-10" 
                    onClick={() => setIsExportDropdownOpen(false)}
                  />
                  <motion.div
                    initial={{ opacity: 0, y: -5, scale: 0.95 }}
                    animate={{ opacity: 1, y: 0, scale: 1 }}
                    exit={{ opacity: 0, y: -5, scale: 0.95 }}
                    transition={{ duration: 0.15 }}
                    className={cn(
                      "absolute right-0 top-12 w-52 rounded-xl shadow-xl z-20 py-1.5",
                      isWinter
                        ? "winter-export-menu"
                        : "bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 overflow-hidden"
                    )}
                  >
                    <div className={cn(
                      "px-3 py-2 mb-1",
                      isWinter
                        ? "winter-export-title"
                        : "border-b border-slate-100 dark:border-slate-800"
                    )}>
                      <p className={cn(
                        "text-xs",
                        isWinter
                          ? "font-bold text-[#174a73] winter-subheading"
                          : "font-semibold text-slate-500 dark:text-slate-400"
                      )}>{lang === 'id' ? 'Export Chat' : 'Export Chat'}</p>
                    </div>
                    <button
                      onClick={() => { exportChat('markdown'); setIsExportDropdownOpen(false); }}
                      className={cn(
                        "w-full text-left px-3 py-2 text-sm transition-colors cursor-pointer",
                        isWinter
                          ? "text-[#0f3a63] font-medium hover:bg-[#d8eeff] active:bg-[#c2e4ff]"
                          : "text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800"
                      )}
                    >
                      Format Markdown (.md)
                    </button>
                    <button
                      onClick={() => { exportChat('json'); setIsExportDropdownOpen(false); }}
                      className={cn(
                        "w-full text-left px-3 py-2 text-sm transition-colors cursor-pointer",
                        isWinter
                          ? "text-[#0f3a63] font-medium hover:bg-[#d8eeff] active:bg-[#c2e4ff]"
                          : "text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800"
                      )}
                    >
                      Format JSON (.json)
                    </button>
                  </motion.div>
                </>
              )}
            </AnimatePresence>
          </div>
        </div>
      </header>

      {/* Progress Bar (AI response length indicator) */}
      {messages.length > 0 && lastAiMessage && (
        <div className="w-full h-0.5 bg-slate-200 dark:bg-slate-800 z-10 shrink-0 select-none pointer-events-none">
          <motion.div 
            className="h-full bg-blue-600 rounded-r-full shadow-[0_0_8px_rgba(37,99,235,0.4)]"
            initial={{ width: 0 }}
            animate={{ width: `${progressPercent}%` }}
            transition={{ duration: 0.6, ease: "easeOut" }}
          />
        </div>
      )}

      {/* Container Kolom Chat & Panel Samping Bluefox Motion */}
      <div className="flex-1 flex overflow-hidden w-full relative z-10">
        <div className="flex-1 flex flex-col min-w-0 overflow-hidden relative">
          {/* Main Chat Area */}
          <main
            onScroll={handleScroll}
            className={cn(
              "flex-1 overflow-y-auto w-full scroll-smooth relative",
              isWinter && messages.length > 0 && "winter-chatting"
            )}
          >
        {messages.length === 0 ? (
          <div className="min-h-full flex flex-col items-center justify-center px-4 py-10 max-w-2xl mx-auto">
            <h2 className={cn(
              "font-bold tracking-tight text-center leading-tight",
              isWinter
                ? "winter-home-title text-2xl sm:text-3xl md:text-4xl mb-6"
                : "text-xl md:text-3xl text-slate-900 dark:text-slate-100 mb-3"
            )}>
              {lang === 'id' ? 'Apa yang bisa saya bantu hari ini?' : 'How can I assist you today?'}
            </h2>
            <p className={cn(
              "max-w-md text-center text-xs md:text-sm leading-relaxed",
              isWinter
                ? "winter-home-subtitle px-4 py-2.5 mb-7"
                : "text-slate-500 dark:text-slate-400 mb-8 px-4 md:px-0"
            )}>
              {lang === 'id' 
                ? 'Asisten AI cerdas untuk bertukar ide, penulisan kode, penelusuran web real-time, dan otomasi tugas.' 
                : 'Intelligent AI assistant for coding, real-time web search, data synthesis, and task automation.'}
            </p>
            
            <div className={cn(
              "grid grid-cols-1 md:grid-cols-2 w-full",
              isWinter ? "gap-4 md:gap-4" : "gap-2 md:gap-3"
            )}>
              {(lang === 'id' ? [
                "Tuliskan draf email lamaran kerja",
                "@search berita teknologi AI terkini hari ini",
                "Buat rencana jadwal belajar 1 minggu",
                "Jelaskan konsep machine learning sederhana"
              ] : [
                "Draft a professional job application email",
                "@search latest AI tech news today",
                "Create a 1-week study schedule plan",
                "Explain core machine learning concepts simply"
              ]).map((suggestion, idx) => (
                <button
                  key={idx}
                  onClick={() => handleSendMessage(suggestion)}
                  className={cn(
                    "transition-all rounded-2xl p-3.5 md:p-4 text-left group flex items-center justify-between cursor-pointer",
                    isWinter
                      ? "winter-chip hover:brightness-[1.03] active:scale-[0.99]"
                      : "bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 hover:border-blue-500 dark:hover:border-blue-500 hover:shadow-sm rounded-xl"
                  )}
                >
                  <span className={cn(
                    "text-sm font-medium leading-snug",
                    isWinter
                      ? "text-[#123a60]"
                      : "text-slate-700 dark:text-slate-200 group-hover:text-blue-600 dark:group-hover:text-blue-400"
                  )}>{suggestion}</span>
                  <Sparkles size={14} className={cn(
                    "opacity-0 group-hover:opacity-100 transition-opacity shrink-0 ml-2",
                    isWinter ? "text-[#1672b8]" : "text-blue-500"
                  )} />
                </button>
              ))}
            </div>
          </div>
        ) : (
          <div className={cn("pb-4", isWinter && "relative z-[6]")}>
            {messages.map(msg => (
              <ChatMessage 
                key={msg.id} 
                message={msg} 
                isAdminBadge={isAdminBadge}
                isWinter={isWinter}
                onEdit={handleEditMessage} 
                onRetry={handleRetryMessage}
                onStop={isLoading ? stopGeneration : undefined} 
                onOpenMediaScreen={handleOpenMediaScreen}
                onOpenMotionPanel={(code) => {
                  setActiveMotionCode(code);
                  setIsMotionPanelOpen(true);
                }}
                onProceedScriptInBluefox={handleProceedScriptInBluefox}
              />
            ))}
            {isLoading && (
              isMotionLoading ? (
                <MotionLoadingProgress
                  isFinalizing={isMotionFinalizing}
                  onFinalizeComplete={() => {
                    if (motionFinalizeResolverRef.current) {
                      motionFinalizeResolverRef.current();
                      motionFinalizeResolverRef.current = null;
                    }
                  }}
                  onStop={stopGeneration}
                />
              ) : (
                <motion.div 
                  initial={{ opacity: 0 }} 
                  animate={{ opacity: 1 }}
                  className={cn(
                    "flex w-full",
                    isWinter ? "relative z-[6] py-2 px-3 sm:px-6" : "py-4 sm:py-5 px-4 sm:px-8"
                  )}
                >
                  <div className={cn(
                    isWinter
                      ? "winter-loading-pill"
                      : "max-w-3xl mx-auto flex w-full items-center gap-3 pl-1 sm:pl-2"
                  )}>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <div className={cn("w-2.5 h-2.5 rounded-full animate-bounce", isWinter ? "bg-[#0f4c75]" : "bg-blue-600")} style={{ animationDelay: '0ms' }} />
                      <div className={cn("w-2.5 h-2.5 rounded-full animate-bounce", isWinter ? "bg-[#0f4c75]" : "bg-blue-600")} style={{ animationDelay: '150ms' }} />
                      <div className={cn("w-2.5 h-2.5 rounded-full animate-bounce", isWinter ? "bg-[#0f4c75]" : "bg-blue-600")} style={{ animationDelay: '300ms' }} />
                    </div>
                    {mediaUploadWaitMessage && (
                      <span className={cn(
                        "text-xs sm:text-sm font-medium",
                        isWinter ? "text-[#0b2545]" : "text-slate-600 dark:text-slate-300"
                      )}>
                        {mediaUploadWaitMessage}
                      </span>
                    )}
                  </div>
                </motion.div>
              )
            )}
            <div ref={messagesEndRef} />
          </div>
        )}
      </main>

      {/* Floating scroll to bottom button */}
      <AnimatePresence>
        {isScrolledUp && messages.length > 0 && (
          <motion.div 
            initial={{ opacity: 0, y: 10, scale: 0.9 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 10, scale: 0.9 }}
            className="absolute bottom-[140px] sm:bottom-[150px] right-5 sm:right-8 z-30"
          >
            <button
              onClick={scrollToBottom}
              className="bg-white dark:bg-slate-800 text-slate-700 dark:text-white p-2.5 rounded-full shadow-lg border border-slate-200 dark:border-slate-700 transition-colors group cursor-pointer"
            >
              <ArrowDown size={18} className="group-hover:text-blue-600 transition-colors" />
            </button>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Dev Mode Limit Alert Banner */}
      {isUsageLimitReached && (
        <div className="bg-rose-50 dark:bg-rose-950/80 border-t border-b border-rose-200 dark:border-rose-800/80 px-4 py-2.5 flex items-center justify-between gap-3 text-rose-800 dark:text-rose-200 text-xs sm:text-sm z-20 shadow-sm">
          <div className="flex items-center gap-2">
            <span className="w-2 h-2 rounded-full bg-rose-500 animate-pulse" />
            <span className="font-semibold">{lang === 'id' ? 'Batas Kuota Tercapai (100%)' : 'Usage Limit Reached (100%)'}</span>
            <span className="hidden sm:inline opacity-80">{lang === 'id' ? '— Semua model AI sementara dijeda.' : '— All AI models are temporarily paused.'}</span>
          </div>
          <button
            onClick={handleResetLimits}
            className="px-3.5 py-1.5 rounded-lg bg-rose-600 hover:bg-rose-500 text-white font-semibold text-xs shadow-sm transition-all shrink-0 flex items-center gap-1.5 cursor-pointer active:scale-95"
            title={lang === 'id' ? "Reset batas penggunaan AI untuk tahap develop / pengujian" : "Reset AI usage limits for testing"}
          >
            <RotateCcw size={13} />
            <span>{lang === 'id' ? 'Reset Limit (Dev)' : 'Reset Quota (Dev)'}</span>
          </button>
        </div>
      )}

      {/* Input Form / Read Mode Indicator */}
      <footer className={cn(
        "border-t shrink-0 relative z-20",
        isWinter
          ? "winter-footer pt-4"
          : "bg-white dark:bg-slate-950 border-slate-200/80 dark:border-slate-800/80 pt-2"
      )}>
        {sharedAccessMode === 'read' ? (
          <div className="py-5 px-4 flex flex-col items-center justify-center gap-2.5 max-w-xl mx-auto text-center">
            <div className="inline-flex items-center gap-2 px-4 py-2 rounded-2xl bg-blue-50 dark:bg-blue-950/50 border border-blue-200 dark:border-blue-800 text-blue-700 dark:text-blue-300 text-xs font-semibold shadow-xs">
              <Eye size={15} />
              <span>
                {lang === 'id' 
                  ? 'Mode Baca (Read) — Anda hanya dapat membaca obrolan ini. Input prompt disembunyikan dan sesi tidak disimpan ke akun Anda.' 
                  : 'Read Mode — You can only read this conversation. Prompt input is hidden and session is not saved.'}
              </span>
            </div>
            <button
              onClick={() => {
                setSharedAccessMode(null);
                startNewChat();
              }}
              className="text-xs text-blue-600 dark:text-blue-400 hover:underline font-semibold cursor-pointer"
            >
              {lang === 'id' ? 'Mulai Percakapan Baru Saya Sendiri' : 'Start My Own New Conversation'}
            </button>
          </div>
        ) : (
          <>
            {sharedAccessMode === 'remix' && (
              <div className="px-4 pb-1.5 max-w-4xl mx-auto flex items-center justify-between">
                <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-purple-50 dark:bg-purple-950/50 border border-purple-200 dark:border-purple-800 text-purple-700 dark:text-purple-300 text-[11px] font-semibold">
                  <span className="w-1.5 h-1.5 rounded-full bg-purple-500 animate-pulse" />
                  <span>
                    {lang === 'id'
                      ? 'Mode Remix: Semua konteks percakapan terbawa ke bawah. Kirim pesan untuk membuat dan menyimpan sesi cabang baru Anda.'
                      : 'Remix Mode: Full conversation context retained. Send a message to fork and save into your own session.'}
                  </span>
                </div>
              </div>
            )}
            <ChatInput 
              onSend={(text, media, motionModel) => handleSendMessage(text, undefined, undefined, media, motionModel)} 
              onSubmitManualMotion={handleManualMotionSubmit}
              isLoading={isLoading} 
              onStop={stopGeneration} 
              connectors={connectors}
              onToggleConnector={toggleConnector}
              onShowAllConnectors={() => setIsConnectorsModalOpen(true)}
              onAutoEnableVision={handleEnableVision}
              onDisableVision={handleDisableVision}
              isVisionActive={isVisionActive}
              disabled={isUsageLimitReached}
              onOpenMotionManual={() => setIsMotionManualModalOpen(true)}
              onOpenMotionPanel={() => setIsMotionPanelOpen(true)}
              onOpenBluefoxLive={handleOpenBluefoxLive}
              appStyle={appStyle}
              user={user}
              sessionId={currentSessionId || undefined}
              selectedMotionModel={selectedMotionModel}
              onSelectMotionModel={(m) => {
                setSelectedMotionModel(m);
                try {
                  localStorage.setItem('tmpa_motion_model', m);
                } catch {}
              }}
            />
          </>
        )}
      </footer>
    </div>

    {/* Panel Samping Bluefox Motion */}
    {isMotionPanelOpen && (
      <MotionPanel
        isOpen={isMotionPanelOpen}
        onClose={() => setIsMotionPanelOpen(false)}
        motionCode={activeMotionCode}
        onUpdateCode={(newCode) => setActiveMotionCode(newCode)}
      />
    )}
  </div>

      {/* Slide-down Model Selector Overlay (Half-screen Dropdown from the Top) */}
      <AnimatePresence>
        {isSidebarOpen && (
          <>
            <motion.div 
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.2 }}
              onClick={() => setIsSidebarOpen(false)}
              className="fixed inset-0 bg-black/60 z-40"
            />
            <motion.div
              initial={{ x: "-100%" }}
              animate={{ x: 0 }}
              exit={{ x: "-100%" }}
              transition={{ duration: 0.26, ease: [0.16, 1, 0.3, 1] }}
              style={{ willChange: "transform" }}
              className={cn(
                "fixed top-0 left-0 bottom-0 z-50 flex flex-col shadow-2xl",
                isHistoryFullScreen 
                  ? "w-full max-w-full right-0 inset-0" 
                  : "w-[280px] sm:w-[320px]",
                isBlueRilis 
                  ? "bg-[#090f1d] border-r border-blue-500/20 text-slate-100 shadow-[0_0_50px_rgba(15,23,42,0.8)]" 
                  : isWinter
                    ? "winter-sidebar"
                    : "bg-white border-r border-slate-200 text-slate-900"
              )}
            >
              <div className="p-4 pt-6 flex-1 min-h-0 flex flex-col gap-1 overflow-y-auto">
                {/* Mode Fullscreen Header Info */}
                {isHistoryFullScreen && (
                  <div className="flex items-center justify-between pb-3 mb-2 border-b border-slate-200 dark:border-slate-800">
                    <div className="flex items-center gap-2">
                      <span className="font-bold text-sm text-slate-900 dark:text-slate-100">
                        {lang === 'id' ? 'Riwayat Percakapan (Layar Penuh)' : 'Chat History (Full Screen)'}
                      </span>
                      <span className="text-xs text-slate-500 dark:text-slate-400 font-mono">
                        ({chatSessions.length} {lang === 'id' ? 'obrolan' : 'chats'})
                      </span>
                    </div>
                    <button 
                      type="button"
                      onClick={() => setIsHistoryFullScreen(false)}
                      className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 transition-colors cursor-pointer"
                    >
                      <Minimize2 size={14} />
                      <span>{lang === 'id' ? 'Kecilkan' : 'Minimize'}</span>
                    </button>
                  </div>
                )}

                {/* 1. BAGIAN ATAS: Chat Baru & Menu Utama (Store, MCP, Web Utama, Setting) */}
                {!isHistoryFullScreen && (
                  <div className="shrink-0 flex flex-col">
                    <button 
                      onClick={startNewChat} 
                      className={cn(
                        "flex items-center gap-3 px-4 py-3 rounded-xl transition-colors text-sm font-semibold mb-2.5 shadow-sm cursor-pointer",
                        isWinter
                          ? "winter-sidebar-new"
                          : "text-white bg-blue-600 hover:bg-blue-700 active:bg-blue-800"
                      )}
                    >
                      <Sparkles size={18} />
                      <span>{t.newChat}</span>
                    </button>

                    {isAdminBadge && (
                      <button
                        onClick={handleOpenLiveChatPopup}
                        className={cn(
                          "flex items-center gap-3 px-4 py-2.5 rounded-xl transition-colors text-sm font-semibold mb-2.5 cursor-pointer",
                          isWinter
                            ? "winter-sidebar-row-card"
                            : "text-slate-800 bg-slate-100 hover:bg-slate-200"
                        )}
                      >
                        <Users size={18} className={isWinter ? "text-[#1672b8]" : "text-blue-600"} />
                        <span>{lang === 'id' ? 'Live Chat' : 'Live Chat'}</span>
                      </button>
                    )}

                    <div className="space-y-1 mb-3">
                      {/* 1. Store (di bawah new chat) */}
                      <button 
                        onClick={() => {
                          setShowActionToast(lang === 'id' ? 'Membuka TMPA Store...' : 'Opening TMPA Store...');
                          setTimeout(() => setShowActionToast(null), 2000);
                        }}
                        className="w-full flex items-center gap-3 px-3.5 py-2.5 text-slate-700 hover:text-slate-900 hover:bg-slate-100 rounded-xl transition-colors text-sm font-medium cursor-pointer"
                      >
                        <Store size={18} className="text-amber-500" />
                        <span>{t.store}</span>
                      </button>

                      {/* 2. File history (di bawah store) */}
                      <button 
                        onClick={() => { setIsFileHistoryOpen(true); setIsSidebarOpen(false); }} 
                        className="w-full flex items-center gap-3 px-3.5 py-2.5 text-slate-700 hover:text-slate-900 hover:bg-slate-100 rounded-xl transition-colors text-sm font-medium cursor-pointer"
                      >
                        <ImageIcon size={18} className="text-cyan-600" />
                        <span>{t.fileHistory || (lang === 'id' ? 'File history' : 'File history')}</span>
                      </button>

                      {/* 3. Setting (di bawah file history) */}
                      <button 
                        onClick={() => { setIsSettingsOpen(true); setIsSidebarOpen(false); }} 
                        className="w-full flex items-center gap-3 px-3.5 py-2.5 text-slate-700 hover:text-slate-900 hover:bg-slate-100 rounded-xl transition-colors text-sm font-medium cursor-pointer"
                      >
                        <Settings size={18} className="text-purple-600" />
                        <span>{t.settings}</span>
                      </button>

                      {/* 4. Load more (di bawah setting) */}
                      <button 
                        onClick={() => setIsMenuLoadMoreOpen(prev => !prev)} 
                        className="w-full flex items-center justify-between px-3.5 py-2.5 text-slate-700 hover:text-slate-900 hover:bg-slate-100 rounded-xl transition-colors text-sm font-medium cursor-pointer"
                      >
                        <div className="flex items-center gap-3">
                          <ChevronDown size={18} className={`text-slate-400 transition-transform duration-200 ${isMenuLoadMoreOpen ? 'rotate-180 text-blue-600' : ''}`} />
                          <span>Load more</span>
                        </div>
                      </button>

                      {/* Isi Load more: Website utama dan MCP */}
                      {isMenuLoadMoreOpen && (
                        <div className="pl-3.5 space-y-1 pt-1 pb-1 border-l-2 border-slate-200 ml-4">
                          {/* Website utama */}
                          <button 
                            onClick={() => { window.location.href = "https://tmpa.my.id"; }}
                            className="w-full flex items-center gap-3 px-3 py-2 text-slate-700 hover:text-slate-900 hover:bg-slate-100 rounded-lg transition-colors text-sm font-medium cursor-pointer"
                          >
                            <Globe size={16} className="text-blue-600" />
                            <span>{lang === 'id' ? 'Website utama' : 'Main Website'}</span>
                          </button>

                          {/* MCP */}
                          <button 
                            onClick={() => { setAppState('integrations'); setIsSidebarOpen(false); }}
                            className="w-full flex items-center gap-3 px-3 py-2 text-slate-700 hover:text-slate-900 hover:bg-slate-100 rounded-lg transition-colors text-sm font-medium cursor-pointer"
                          >
                            <Layers size={16} className="text-emerald-600" />
                            <span>MCP</span>
                          </button>
                        </div>
                      )}
                    </div>

                    <div className={cn("my-1 shrink-0", isWinter ? "winter-icicle-hr" : "border-t border-slate-200")} />
                  </div>
                )}

                {/* 2. BAGIAN TENGAH: Riwayat Chat User (Dengan Search, Mode Fullscreen, Pin Priority, dan Tahan 1 Detik untuk Pin/Hapus) */}
                <div className={cn(
                  "flex flex-col pt-2",
                  isHistoryFullScreen ? "flex-1 min-h-0" : "flex-1 shrink-0 min-h-[260px]"
                )}>
                  <div className="flex items-center justify-between px-3 mb-2 shrink-0">
                    <span className={cn(
                      "text-[11px] font-bold uppercase tracking-wider",
                      isWinter ? "winter-subheading" : "text-slate-500"
                    )}>
                      {t.chatHistory}
                    </span>
                    <span className={cn(
                      "text-[10px] font-mono",
                      isWinter ? "text-[#477399]" : "text-slate-400"
                    )}>
                      {lang === 'id' ? 'Tahan 1dtk: Opsi' : 'Hold 1s: Options'}
                    </span>
                  </div>

                  <div className="flex items-center gap-1.5 mb-2.5 px-2 shrink-0">
                    <div className={cn("relative flex-1", isWinter && "winter-sidebar-search")}>
                      <Search size={14} className={cn("absolute left-3 top-1/2 -translate-y-1/2 z-10", isWinter ? "text-[#1672b8]" : "text-slate-400")} />
                      <input 
                        type="text" 
                        placeholder={t.searchHistory} 
                        value={searchQuery}
                        onChange={(e) => setSearchQuery(e.target.value)}
                        className="w-full bg-slate-50 border border-slate-200 rounded-lg pl-8 pr-3 py-1.5 text-xs text-slate-800 placeholder:text-slate-400 focus:bg-white focus:outline-none focus:border-blue-500"
                      />
                    </div>
                    {/* Tombol Mode Full Screen di samping kanan search */}
                    <button
                      type="button"
                      onClick={() => setIsHistoryFullScreen(prev => !prev)}
                      className={cn(
                        "p-1.5 rounded-lg transition-colors shrink-0 cursor-pointer",
                        isWinter
                          ? "winter-ico-tile"
                          : "border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-200"
                      )}
                      title={isHistoryFullScreen ? (lang === 'id' ? 'Kecilkan riwayat' : 'Exit full screen') : (lang === 'id' ? 'Layar penuh riwayat chat' : 'Full screen chat history')}
                      aria-label="Mode Layar Penuh Riwayat Chat"
                    >
                      {isHistoryFullScreen ? <Minimize2 size={15} /> : <Maximize2 size={15} />}
                    </button>
                  </div>

                  {/* Chat Session List: Sorted so pinned always stays at top */}
                  <div className={cn(
                    "flex-1 overflow-y-auto pr-1",
                    isHistoryFullScreen 
                      ? "grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-2.5 auto-rows-max p-1" 
                      : "min-h-[180px] space-y-1"
                  )}>
                    {chatSessions.length === 0 ? (
                      <div className="p-4 text-center text-xs text-slate-400">
                        {lang === 'id' ? 'Belum ada riwayat percakapan' : 'No chat history yet'}
                      </div>
                    ) : (
                      chatSessions
                        .filter((session) => session.title.toLowerCase().includes(searchQuery.toLowerCase()))
                        .sort((a, b) => {
                          if (a.isPinned && !b.isPinned) return -1;
                          if (!a.isPinned && b.isPinned) return 1;
                          return (b.updatedAt || 0) - (a.updatedAt || 0);
                        })
                        .map((session) => {
                          const isActive = currentSessionId === session.id;
                          const isPinned = Boolean(session.isPinned);

                          return (
                            <div
                              key={session.id}
                              onMouseDown={() => startLongPress(session)}
                              onMouseUp={cancelLongPress}
                              onMouseLeave={cancelLongPress}
                              onTouchStart={() => startLongPress(session)}
                              onTouchEnd={cancelLongPress}
                              onTouchMove={cancelLongPress}
                              onContextMenu={(e) => {
                                e.preventDefault();
                                cancelLongPress();
                                setContextMenuSession(session);
                              }}
                              onClick={() => {
                                if (isLongPressRef.current) {
                                  isLongPressRef.current = false;
                                  return;
                                }
                                loadSession(session.id);
                                if (isHistoryFullScreen) {
                                  setIsSidebarOpen(false);
                                  setIsHistoryFullScreen(false);
                                }
                              }}
                              className={`group relative flex items-center justify-between gap-2 px-3 py-2.5 rounded-xl transition-all text-sm font-medium cursor-pointer select-none
                                ${isActive ? 'bg-blue-50 border border-blue-200 text-blue-700 font-semibold dark:bg-blue-950/40 dark:border-blue-800 dark:text-blue-300' : 'text-slate-700 hover:text-slate-900 hover:bg-slate-100 border border-transparent dark:text-slate-200 dark:hover:bg-slate-800'}
                                ${isPinned ? 'bg-amber-50/70 border-amber-200 text-amber-900 dark:bg-amber-950/30 dark:border-amber-800 dark:text-amber-300' : ''}`}
                            >
                              <div className="flex items-center gap-2 min-w-0 flex-1">
                                {isPinned && (
                                  <Pin size={13} className="text-amber-500 flex-shrink-0 rotate-45" />
                                )}
                                <span className={`truncate text-xs ${isPinned ? 'text-amber-900 font-bold' : ''}`}>
                                  {session.title}
                                </span>
                              </div>

                              {/* Tombol Opsi Cepat / Context Menu Trigger */}
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  cancelLongPress();
                                  setContextMenuSession(session);
                                }}
                                className="p-1 text-slate-400 hover:text-slate-700 opacity-0 group-hover:opacity-100 transition-opacity rounded-md hover:bg-slate-200/60 cursor-pointer flex-shrink-0"
                                title={lang === 'id' ? 'Opsi Percakapan' : 'Chat Options'}
                              >
                                <MoreVertical size={14} />
                              </button>
                            </div>
                          );
                        })
                    )}
                  </div>
                </div>
              </div>

              {/* 3. BAGIAN BAWAH: Profil User & Logout */}
              <div
                ref={accountPanelRef}
                className={cn(
                  "relative shrink-0 overflow-x-clip border-t transition-colors",
                  isBlueRilis
                    ? "border-blue-500/20 bg-slate-900/60"
                    : isWinter
                      ? "winter-sidebar-foot winter-sidebar-icicle-top"
                      : "border-slate-200 bg-slate-50/50"
                )}
              >
                <div
                  ref={accountContentRef}
                  className={cn("p-4 flex flex-col gap-3", isWinter && "pt-6")}
                >
                  <div className="flex items-center gap-3 px-2">
                    <UserGradientAvatar 
                      userId={user?.id}
                      email={user?.email}
                      name={user?.user_metadata?.full_name}
                      size="md"
                      className="w-10 h-10 rounded-xl"
                    />
                    <div className="flex flex-col min-w-0 flex-1">
                      <div className="flex items-center justify-between gap-1">
                        <span className={cn(
                          "text-sm font-semibold truncate",
                          isBlueRilis ? "text-slate-100" : isWinter ? "text-[#0f3247]" : "text-slate-900"
                        )}>
                          {user?.user_metadata?.full_name || user?.email?.split('@')[0] || 'TMPA User'}
                        </span>
                        <div className="flex flex-col items-end shrink-0">
                          <span className={cn("text-[10px] uppercase font-bold tracking-wider", isWinter ? "text-[#17577c]" : "text-blue-500")}>
                            {userTier}
                          </span>
                          {roleBadge && (
                            <RoleBadgePill role={roleBadge} size="xs" className="mt-0.5" />
                          )}
                        </div>
                      </div>
                      <span className={cn(
                        "text-xs truncate",
                        isBlueRilis ? "text-slate-400" : isWinter ? "text-[#285a78]" : "text-slate-500"
                      )} title={user?.email || ''}>
                        {user?.email || (lang === 'id' ? 'Sesi tidak aktif' : 'No active session')}
                      </span>
                      <div className="flex items-center gap-1.5 mt-0.5">
                        <span className="text-[10px] font-mono text-slate-400 truncate" title={user?.id || 'UUID'}>
                          ID: {user?.id ? `${user.id.slice(0, 8)}...${user.id.slice(-4)}` : (lang === 'id' ? 'Tidak ada sesi' : 'No session')}
                        </span>
                        {user?.id && (
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              accountIceAnimRef.current?.notifyActivity();
                              navigator.clipboard.writeText(user.id);
                              setShowActionToast(lang === 'id' ? 'ID Pengguna disalin!' : 'User ID copied!');
                              setTimeout(() => setShowActionToast(null), 2000);
                            }}
                            className="text-slate-400 hover:text-slate-600 p-0.5 rounded cursor-pointer transition-colors"
                            title={lang === 'id' ? 'Salin UUID' : 'Copy UUID'}
                          >
                            <Copy size={11} />
                          </button>
                        )}
                      </div>
                    </div>
                  </div>
                  
                  {/* DUA TOMBOL DI BAWAH ACCOUNT USER */}
                  <div className="flex flex-col gap-2 pt-1">
                    {/* 1. Chos account */}
                    <button 
                      type="button"
                      onClick={() => {
                        setIsChooseAccountOpen(true);
                        setIsSidebarOpen(false);
                      }}
                      className={cn(
                        "flex items-center justify-between w-full px-3.5 py-2.5 rounded-xl border text-sm font-semibold cursor-pointer shadow-2xs group transition-all",
                        isBlueRilis 
                          ? "border-blue-500/30 bg-slate-800/60 hover:bg-slate-750 text-slate-200 hover:text-white" 
                          : isWinter
                            ? "winter-sidebar-row-card"
                            : "border-slate-200 bg-white hover:bg-blue-50/70 hover:border-blue-300 text-slate-700 hover:text-blue-700"
                      )}
                    >
                      <div className="flex items-center gap-2.5">
                        <Users size={17} className="text-blue-500 group-hover:scale-110 transition-transform" />
                        <span>{lang === 'id' ? 'Chos account' : 'Choose account'}</span>
                      </div>
                      <ChevronDown size={15} className="text-slate-400 group-hover:text-blue-500 -rotate-90 transition-transform" />
                    </button>

                    {/* 2. Logout pada umumnya */}
                    <button 
                      type="button"
                      onClick={handleLogout}
                      className="flex items-center w-full gap-2.5 px-3.5 py-2.5 text-rose-600 hover:text-rose-700 hover:bg-rose-50 rounded-xl transition-colors text-sm font-semibold cursor-pointer border border-transparent hover:border-rose-200"
                    >
                      <LogOut size={17} />
                      <span>{t.logout}</span>
                    </button>
                  </div>
                </div>

                {/* Animasi es & musim dingin pada bagian akun (es muncul di detik ke-3) */}
                <AccountIceAnimation
                  ref={accountIceAnimRef}
                  containerRef={accountPanelRef}
                  contentRef={accountContentRef}
                  freezeDelayMs={3000}
                  isBlueRilis={isBlueRilis}
                />
              </div>
            </motion.div>
          </>
        )}
      </AnimatePresence>

      {/* Setengah Layar Bottom Sheet: Choose Account */}
      <AnimatePresence>
        {isChooseAccountOpen && (
          <ChooseAccountModal
            isOpen={isChooseAccountOpen}
            onClose={() => setIsChooseAccountOpen(false)}
            currentUser={user}
            currentTier={userTier}
            onSwitchAccount={handleSwitchAccount}
            onAddAccount={handleAddAccount}
            onCreateAccount={handleCreateAccount}
          />
        )}
      </AnimatePresence>

      <AnimatePresence>
        {isModelSelectorOpen && (
          <div className="fixed inset-0 z-30 flex flex-col justify-start">
            {/* Backdrop */}
            <motion.div 
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              className="absolute inset-0 bg-black/40 backdrop-blur-xs" 
              onClick={() => setIsModelSelectorOpen(false)}
            />
            
            {/* Panel (Drops from the Top down to ~half screen) */}
            <motion.div
              initial={{ y: "-100%" }}
              animate={{ y: 0 }}
              exit={{ y: "-100%" }}
              transition={{ type: "spring", damping: 25, stiffness: 200 }}
              className={cn(
                "relative w-full max-h-[78vh] md:max-h-[60vh] border-b shadow-2xl z-40 overflow-y-auto",
                isWinter
                  ? "winter-modal-sheet"
                  : "bg-white border-slate-200 text-slate-900"
              )}
            >
              {isWinter && <WinterOverlaySnow showDrift={true} count={20} />}
              <div className="relative z-10 max-w-3xl mx-auto px-4 md:px-8 py-6 md:py-8">
                <div className={cn(
                  "flex items-center justify-between",
                  isWinter ? "mb-1 pb-2" : "mb-4 pb-3 border-b border-slate-200"
                )}>
                  <div>
                    <h3 className={cn(
                      "text-base md:text-lg font-bold tracking-tight",
                      isWinter ? "winter-heading-outline text-xl md:text-2xl" : "text-slate-900"
                    )}>Pilih Model AI</h3>
                  </div>
                  <div className="flex items-center gap-2">
                    <button 
                      onClick={() => {
                        setIsModelSelectorOpen(false);
                        setIsVisionSelectorOpen(true);
                      }}
                      className={cn(
                        "p-2 rounded-full transition-all cursor-pointer flex items-center justify-center",
                        isWinter
                          ? isVisionActive ? "winter-ico-tile-active" : "winter-pill-btn"
                          : isVisionActive 
                            ? 'text-cyan-700 bg-cyan-50 border border-cyan-300 hover:bg-cyan-100 shadow-xs' 
                            : 'text-slate-600 hover:text-slate-900 bg-slate-100 border border-slate-200 hover:bg-slate-200'
                      )}
                      title={isVisionActive ? 'Mode Vision (Aktif)' : 'Pengaturan Mode Vision'}
                      aria-label="Pengaturan Mode Vision"
                    >
                      {isVisionActive ? <Eye size={16} className={isWinter ? "text-white" : "text-cyan-600"} /> : <EyeOff size={16} />}
                    </button>
                    <button 
                      onClick={() => {
                        setIsModelSelectorOpen(false);
                        setIsSmartSelectOpen(true);
                      }}
                      className={cn(
                        "text-xs font-semibold px-3 py-1.5 rounded-full transition-all cursor-pointer flex items-center gap-1.5",
                        isWinter
                          ? "winter-pill-purple"
                          : "text-purple-700 hover:text-purple-800 bg-purple-50 border border-purple-200 hover:bg-purple-100"
                      )}
                      title="Atur tingkat penalaran"
                    >
                      <SlidersHorizontal size={14} />
                      <span>{getSmartSelectEffort(selectedModel, smartSelectLevel).toUpperCase()}</span>
                    </button>
                    <button 
                      onClick={() => setIsModelSelectorOpen(false)}
                      className={cn(
                        "text-xs font-semibold px-3 py-1.5 rounded-full transition-all cursor-pointer",
                        isWinter
                          ? "winter-pill-btn"
                          : "text-slate-700 hover:text-slate-900 bg-slate-100 border border-slate-200 hover:bg-slate-200"
                      )}
                    >
                      Tutup
                    </button>
                  </div>
                </div>
                {isWinter && <div className="winter-icicle-hr mb-5" aria-hidden="true" />}

                {visionLockedNotice && (
                  <motion.div 
                    initial={{ opacity: 0, y: -6 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0 }}
                    className="mb-4 p-3 rounded-xl bg-cyan-50 border border-cyan-200 text-cyan-800 text-xs flex items-center gap-2"
                  >
                    <Lock size={14} className="text-cyan-600 shrink-0" />
                    <span>{visionLockedNotice}</span>
                  </motion.div>
                )}
                
                <div className="grid grid-cols-1 md:grid-cols-3 gap-4 md:gap-4 pt-1">
                  {/* Bluefox Pro (agnes-3.0-flash) Choice - ACTIVE & VISION */}
                  <button 
                    onClick={() => handleSelectModel('agnes-3.0-flash')}
                    className={cn(
                      "flex flex-col text-left p-4 md:p-5 rounded-2xl border transition-all relative cursor-pointer",
                      isWinter
                        ? selectedModel === 'agnes-3.0-flash'
                          ? "winter-snow-card winter-snow-card-sel"
                          : "winter-snow-card"
                        : selectedModel === 'agnes-3.0-flash'
                          ? 'bg-blue-50/70 border-2 border-blue-600 shadow-sm' 
                          : 'bg-white border-slate-200 hover:border-slate-300 hover:bg-slate-50'
                    )}
                  >
                    <div className="flex items-center justify-between mb-3.5 md:mb-4">
                      <img
                        src={getModelLogoUrl('agnes-3.0-flash')}
                        alt="Bluefox Pro"
                        className={cn(
                          "w-10 h-10 md:w-11 md:h-11 rounded-xl object-cover shrink-0 shadow-2xs p-0.5",
                          isWinter ? "winter-ico-tile" : "border border-slate-200 bg-white"
                        )}
                      />
                      <div className="flex items-center gap-1.5 flex-wrap justify-end">
                        {(() => {
                          const effort = getSmartSelectEffort('agnes-3.0-flash', smartSelectLevel);
                          return (
                            <span className={cn(
                              "text-[10px] font-bold px-2 py-0.5 rounded-full flex items-center gap-1 border",
                              isWinter
                                ? (effort === 'max' || effort === 'high' ? "winter-pill-purple" : "winter-pill-btn")
                                : effort === 'max' ? 'bg-fuchsia-100 dark:bg-fuchsia-950/60 text-fuchsia-700 dark:text-fuchsia-300 border-fuchsia-200 dark:border-fuchsia-800' :
                                  effort === 'high' ? 'bg-purple-100 dark:bg-purple-950/60 text-purple-700 dark:text-purple-300 border-purple-200 dark:border-purple-800' :
                                  effort === 'medium' ? 'bg-blue-100 dark:bg-blue-950/60 text-blue-700 dark:text-blue-300 border-blue-200 dark:border-blue-800' :
                                  'bg-sky-100 dark:bg-sky-950/60 text-sky-700 dark:text-sky-300 border-sky-200 dark:border-sky-800'
                            )}>
                              <Sliders size={10} /> {effort.toUpperCase()}
                            </span>
                          );
                        })()}
                        {isVisionActive && (
                          <span className={cn(
                            "text-[10px] font-bold px-2 py-0.5 rounded-full flex items-center gap-1 border",
                            isWinter ? "winter-pill-btn" : "bg-cyan-50 text-cyan-700 border-cyan-200"
                          )}>
                            <Eye size={10} /> Vision
                          </span>
                        )}
                      </div>
                    </div>
                    <h4 className={cn("font-bold text-sm md:text-base leading-snug", isWinter ? "winter-subheading" : "text-slate-900")}>Bluefox Pro</h4>
                    <span className={cn("text-[10px] font-bold tracking-wider uppercase mt-1", isWinter ? "text-[#1672b8]" : "text-blue-600")}>power by agnes-3.0-flash</span>
                  </button>

                  {/* Bluefox Standard (agnes-2.5-flash) Choice */}
                  <button 
                    onClick={() => handleSelectModel('agnes-2.5-flash')}
                    className={cn(
                      "flex flex-col text-left p-4 md:p-5 rounded-2xl border transition-all relative",
                      isWinter
                        ? isVisionActive
                          ? "winter-snow-card opacity-60 cursor-not-allowed"
                          : selectedModel === 'agnes-2.5-flash'
                            ? "winter-snow-card winter-snow-card-sel cursor-pointer"
                            : "winter-snow-card cursor-pointer"
                        : isVisionActive
                          ? 'opacity-60 bg-slate-50 border-slate-200 cursor-not-allowed'
                          : selectedModel === 'agnes-2.5-flash'
                            ? 'bg-blue-50/70 border-2 border-blue-600 shadow-sm cursor-pointer' 
                            : 'bg-white border-slate-200 hover:border-slate-300 hover:bg-slate-50 cursor-pointer'
                    )}
                  >
                    <div className="flex items-center justify-between mb-3.5 md:mb-4">
                      <img
                        src={getModelLogoUrl('agnes-2.5-flash')}
                        alt="Bluefox Standard"
                        className={cn(
                          "w-10 h-10 md:w-11 md:h-11 rounded-xl object-cover shrink-0 shadow-2xs p-0.5",
                          isWinter ? "winter-ico-tile" : "border border-slate-200 bg-white"
                        )}
                      />
                      <div className="flex items-center gap-1.5 flex-wrap justify-end">
                        {(() => {
                          const effort = getSmartSelectEffort('agnes-2.5-flash', smartSelectLevel);
                          return (
                            <span className={cn(
                              "text-[10px] font-bold px-2 py-0.5 rounded-full flex items-center gap-1 border",
                              isWinter
                                ? (effort === 'high' ? "winter-pill-purple" : "winter-pill-btn")
                                : effort === 'high' ? 'bg-purple-100 dark:bg-purple-950/60 text-purple-700 dark:text-purple-300 border-purple-200 dark:border-purple-800' :
                                  effort === 'medium' ? 'bg-blue-100 dark:bg-blue-950/60 text-blue-700 dark:text-blue-300 border-blue-200 dark:border-blue-800' :
                                  effort === 'low' ? 'bg-sky-100 dark:bg-sky-950/60 text-sky-700 dark:text-sky-300 border-sky-200 dark:border-sky-800' :
                                  'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-700'
                            )}>
                              <Sliders size={10} /> {effort.toUpperCase()}
                            </span>
                          );
                        })()}
                        {isVisionActive && (
                          <span className="text-[10px] text-slate-400 font-medium flex items-center gap-1">
                            <Lock size={11} />
                          </span>
                        )}
                      </div>
                    </div>
                    <h4 className={cn("font-bold text-sm md:text-base leading-snug", isWinter ? "winter-subheading" : "text-slate-900")}>Bluefox Standard</h4>
                    <span className={cn("text-[10px] font-bold tracking-wider uppercase mt-1", isWinter ? "text-[#1672b8]" : "text-blue-600")}>power by agnes-2.5-flash</span>
                  </button>

                  {/* Bluefox Dilo (glm-4.7-flash) Choice */}
                  <button 
                    onClick={() => handleSelectModel('glm-4.7-flash')}
                    className={cn(
                      "flex flex-col text-left p-4 md:p-5 rounded-2xl border transition-all relative",
                      isWinter
                        ? isVisionActive
                          ? "winter-snow-card opacity-60 cursor-not-allowed"
                          : selectedModel === 'glm-4.7-flash'
                            ? "winter-snow-card winter-snow-card-sel cursor-pointer"
                            : "winter-snow-card cursor-pointer"
                        : isVisionActive 
                          ? 'opacity-60 bg-slate-50 border-slate-200 cursor-not-allowed' 
                          : selectedModel === 'glm-4.7-flash'
                            ? 'bg-blue-50/70 border-2 border-blue-600 shadow-sm cursor-pointer' 
                            : 'bg-white border-slate-200 hover:border-slate-300 hover:bg-slate-50 cursor-pointer'
                    )}
                  >
                    <div className="flex items-center justify-between mb-3.5 md:mb-4">
                      <img
                        src={getModelLogoUrl('glm-4.7-flash')}
                        alt="Bluefox Dilo"
                        className={cn(
                          "w-10 h-10 md:w-11 md:h-11 rounded-xl object-cover shrink-0 shadow-2xs p-0.5",
                          isWinter ? "winter-ico-tile" : "border border-slate-200 bg-white"
                        )}
                      />
                      <div className="flex items-center gap-1.5">
                        <span className={cn(
                          "text-[10px] font-bold px-2 py-0.5 rounded-full flex items-center gap-1 border",
                          isWinter
                            ? "winter-pill-purple"
                            : "bg-sky-100 dark:bg-sky-950/60 text-sky-700 dark:text-sky-300 border-sky-200 dark:border-sky-800"
                        )}>
                          <Sliders size={10} /> AUTO
                        </span>
                        {isVisionActive && (
                          <span className="text-[10px] text-slate-400 font-medium flex items-center gap-1">
                            <Lock size={11} />
                          </span>
                        )}
                      </div>
                    </div>
                    <h4 className={cn("font-bold text-sm md:text-base leading-snug", isWinter ? "winter-subheading" : "text-slate-900")}>Bluefox Dilo</h4>
                    <span className={cn("text-[10px] font-bold tracking-wider uppercase mt-1", isWinter ? "text-[#1672b8]" : "text-blue-600")}>power by glm-4.7-flash</span>
                  </button>
                </div>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      <AnimatePresence>
        {isVisionSelectorOpen && (
          <div className="fixed inset-0 z-30 flex flex-col justify-end">
            <motion.div 
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              className="absolute inset-0 bg-black/40 backdrop-blur-xs" 
              onClick={() => setIsVisionSelectorOpen(false)}
            />
            
            <motion.div
              initial={{ y: "100%" }}
              animate={{ y: 0 }}
              exit={{ y: "100%" }}
              transition={{ type: "spring", damping: 25, stiffness: 200 }}
              className={cn(
                "relative w-full max-h-[82vh] md:max-h-[64vh] border-t shadow-2xl z-40 overflow-y-auto rounded-t-3xl",
                isWinter ? "winter-modal-sheet" : "bg-white border-slate-200 text-slate-900"
              )}
            >
              {isWinter && <WinterOverlaySnow showDrift={true} count={18} />}
              <div className="relative z-10 max-w-3xl mx-auto px-4 md:px-8 py-6 md:py-8">
                <div className={cn(
                  "flex items-center justify-between",
                  isWinter ? "mb-1 pb-2" : "mb-6 pb-3 border-b border-slate-200"
                )}>
                  <div>
                    <h3 className={cn(
                      "font-bold tracking-tight flex items-center gap-2",
                      isWinter ? "winter-heading-outline text-xl md:text-2xl" : "text-base md:text-lg text-slate-900"
                    )}>
                      <Eye size={20} className={isWinter ? "text-[#1672b8]" : "text-cyan-600"} />
                      Pengaturan Mode Vision
                    </h3>
                    <p className={cn("text-xs mt-1", isWinter ? "text-[#2c5c82] font-medium" : "text-slate-500")}>Tentukan apakah mode pemrosesan visual aktif atau nonaktif</p>
                  </div>
                  <button 
                    onClick={() => setIsVisionSelectorOpen(false)}
                    className={cn(
                      "text-xs font-semibold px-3 py-1.5 rounded-full transition-all cursor-pointer",
                      isWinter ? "winter-pill-btn" : "text-slate-700 hover:text-slate-900 bg-slate-100 border border-slate-200 hover:bg-slate-200"
                    )}
                  >
                    Tutup
                  </button>
                </div>
                {isWinter && <div className="winter-icicle-hr mb-5" aria-hidden="true" />}
                
                <div className="flex flex-col gap-4 md:gap-5 pt-1">
                  {/* Option: Aktifkan Vision */}
                  <button 
                    onClick={handleEnableVision}
                    className={cn(
                      "flex flex-col text-left p-4 md:p-5 rounded-2xl border transition-all cursor-pointer relative",
                      isWinter
                        ? isVisionActive
                          ? "winter-snow-card winter-snow-card-sel"
                          : "winter-snow-card"
                        : isVisionActive 
                          ? 'bg-cyan-50 border-2 border-cyan-500 shadow-sm' 
                          : 'bg-white border-slate-200 hover:border-slate-300 hover:bg-slate-50'
                    )}
                  >
                    <div className="flex items-center justify-between mb-2">
                      <div className="flex items-center gap-3">
                        <div className={cn(
                          "w-9 h-9 rounded-xl flex items-center justify-center shrink-0",
                          isWinter
                            ? isVisionActive ? "winter-ico-tile-active" : "winter-ico-tile"
                            : isVisionActive ? 'bg-cyan-600 text-white' : 'bg-slate-100 text-slate-600'
                        )}>
                          <Eye size={18} />
                        </div>
                        <div>
                          <h4 className={cn("font-bold text-sm md:text-base flex items-center gap-2 flex-wrap", isWinter ? "winter-subheading" : "text-slate-900")}>
                            Aktifkan Vision (Bluefox Pro)
                            {isVisionActive && (
                              <span className={cn(
                                "text-[11px] font-semibold px-2 py-0.5 rounded-full border",
                                isWinter ? "winter-pill-btn" : "bg-cyan-100 text-cyan-800 border-cyan-300"
                              )}>
                                Sedang Digunakan
                              </span>
                            )}
                          </h4>
                          <span className={cn("text-[10px] font-mono font-medium", isWinter ? "text-[#1672b8]" : "text-cyan-600")}>model: agnes-3.0-flash (tanpa fallback)</span>
                        </div>
                      </div>
                      {isVisionActive && (
                        <div className={cn(
                          "w-6 h-6 rounded-full flex items-center justify-center shrink-0",
                          isWinter ? "winter-ico-tile-active" : "bg-cyan-600 text-white"
                        )}>
                          <Check size={14} className="stroke-[3]" />
                        </div>
                      )}
                    </div>
                    <p className={cn("text-xs leading-relaxed pl-12", isWinter ? "text-[#2c5c82]" : "text-slate-600")}>
                      Mengaktifkan kemampuan analisis visual. Sistem akan otomatis memanggil dan mengunci model ke <strong className={isWinter ? "text-[#124875]" : "text-cyan-700"}>Bluefox Pro (agnes-3.0-flash)</strong> dengan format multimodal Vision resmi Agnes 3.0 Flash.
                    </p>
                  </button>

                  {/* Option: No Vision */}
                  <button 
                    onClick={handleDisableVision}
                    className={cn(
                      "flex flex-col text-left p-4 md:p-5 rounded-2xl border transition-all cursor-pointer relative",
                      isWinter
                        ? !isVisionActive
                          ? "winter-snow-card winter-snow-card-sel"
                          : "winter-snow-card"
                        : !isVisionActive 
                          ? 'bg-blue-50 border-2 border-blue-600 shadow-sm' 
                          : 'bg-white border-slate-200 hover:border-slate-300 hover:bg-slate-50'
                    )}
                  >
                    <div className="flex items-center justify-between mb-2">
                      <div className="flex items-center gap-3">
                        <div className={cn(
                          "w-9 h-9 rounded-xl flex items-center justify-center shrink-0",
                          isWinter
                            ? !isVisionActive ? "winter-ico-tile-active" : "winter-ico-tile"
                            : !isVisionActive ? 'bg-blue-600 text-white' : 'bg-slate-100 text-slate-600'
                        )}>
                          <EyeOff size={18} />
                        </div>
                        <div>
                          <h4 className={cn("font-bold text-sm md:text-base flex items-center gap-2 flex-wrap", isWinter ? "winter-subheading" : "text-slate-900")}>
                            No Vision
                            {!isVisionActive && (
                              <span className={cn(
                                "text-[11px] font-semibold px-2 py-0.5 rounded-full border",
                                isWinter ? "winter-pill-btn" : "bg-blue-100 text-blue-800 border-blue-300"
                              )}>
                                Standar Teks
                              </span>
                            )}
                          </h4>
                          <span className={cn("text-[10px] font-mono", isWinter ? "text-[#477399]" : "text-slate-400")}>Bebas memilih model</span>
                        </div>
                      </div>
                      {!isVisionActive && (
                        <div className={cn(
                          "w-6 h-6 rounded-full flex items-center justify-center shrink-0",
                          isWinter ? "winter-ico-tile-active" : "bg-blue-600 text-white"
                        )}>
                          <Check size={14} className="stroke-[3]" />
                        </div>
                      )}
                    </div>
                    <p className={cn("text-xs leading-relaxed pl-12", isWinter ? "text-[#2c5c82]" : "text-slate-500")}>
                      Mode percakapan standar tanpa analisis visual khusus. Anda bebas memilih model apa saja (Tmpa ai v2, Tmpa ai v1, atau Dilo).
                    </p>
                  </button>
                </div>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      <AnimatePresence>
        {isSmartSelectOpen && (
          <div className="fixed inset-0 z-30 flex flex-col justify-end">
            <motion.div 
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              className="absolute inset-0 bg-black/40 backdrop-blur-xs" 
              onClick={() => setIsSmartSelectOpen(false)}
            />
            
            <motion.div
              initial={{ y: "100%" }}
              animate={{ y: 0 }}
              exit={{ y: "100%" }}
              transition={{ type: "spring", damping: 25, stiffness: 200 }}
              className={cn(
                "relative w-full max-h-[85vh] md:max-h-[72vh] border-t shadow-2xl z-40 overflow-y-auto rounded-t-3xl",
                isWinter ? "winter-modal-sheet" : "bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-800 text-slate-900 dark:text-slate-100"
              )}
            >
              {isWinter && <WinterOverlaySnow showDrift={true} count={20} />}
              <div className="relative z-10 max-w-3xl mx-auto px-4 md:px-8 py-6 md:py-8">
                {/* Header */}
                <div className={cn(
                  "flex items-center justify-between",
                  isWinter ? "mb-1 pb-2" : "mb-6 pb-4 border-b border-slate-200 dark:border-slate-800"
                )}>
                  <div className="flex items-center gap-3">
                    <div className={cn(
                      "w-10 h-10 rounded-2xl flex items-center justify-center border",
                      isWinter
                        ? "winter-ico-tile-head-purple"
                        : "bg-purple-100 dark:bg-purple-950/60 text-purple-600 dark:text-purple-400 border-purple-200 dark:border-purple-800"
                    )}>
                      <SlidersHorizontal size={20} />
                    </div>
                    <div>
                      <h3 className={cn(
                        "font-bold tracking-tight",
                        isWinter ? "winter-heading-outline text-xl md:text-2xl" : "text-base md:text-lg text-slate-900 dark:text-slate-100"
                      )}>Smart Select</h3>
                      <p className={cn("text-xs mt-0.5", isWinter ? "text-[#2c5c82] font-medium" : "text-slate-500 dark:text-slate-400")}>
                        {selectedModel === 'glm-4.7-flash'
                          ? 'Bluefox Dilo (GLM 4.7)'
                          : selectedModel === 'agnes-2.5-flash'
                          ? 'Bluefox Standard (Agnes 2.5)'
                          : 'Bluefox Pro (Agnes 3.0)'}
                      </p>
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    <button 
                      onClick={() => {
                        setIsSmartSelectOpen(false);
                        setIsModelSelectorOpen(true);
                      }}
                      className={cn(
                        "text-xs font-semibold px-3 py-1.5 rounded-full transition-all cursor-pointer",
                        isWinter
                          ? "winter-pill-btn"
                          : "text-blue-600 dark:text-blue-400 hover:text-blue-700 bg-blue-50 dark:bg-blue-950/60 border border-blue-200 dark:border-blue-800 hover:bg-blue-100 dark:hover:bg-blue-900/60"
                      )}
                    >
                      Pilih Model
                    </button>
                    <button 
                      onClick={() => setIsSmartSelectOpen(false)}
                      className={cn(
                        "text-xs font-semibold px-3.5 py-1.5 rounded-full transition-all cursor-pointer",
                        isWinter
                          ? "winter-pill-btn"
                          : "text-slate-700 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 hover:bg-slate-200 dark:hover:bg-slate-700"
                      )}
                    >
                      Tutup
                    </button>
                  </div>
                </div>
                {isWinter && <div className="winter-icicle-hr mb-5" aria-hidden="true" />}

                {/* 1. JIKA MODEL GLM 4.7 FLASH: Effort TERKUNCI di AUTO */}
                {selectedModel === 'glm-4.7-flash' ? (
                  <div className={cn(
                    "p-5 rounded-2xl border",
                    isWinter
                      ? "winter-snow-card"
                      : "bg-sky-50/70 dark:bg-sky-950/40 border-sky-200 dark:border-sky-800 text-slate-800 dark:text-slate-200"
                  )}>
                    <div className="flex items-center justify-between gap-3 flex-wrap">
                      <div className="flex items-center gap-3">
                        <div className={cn(
                          "w-9 h-9 rounded-xl flex items-center justify-center shrink-0 shadow-xs",
                          isWinter ? "winter-ico-tile-active" : "bg-sky-600 text-white"
                        )}>
                          <Lock size={18} />
                        </div>
                        <h4 className={cn("font-bold text-sm md:text-base", isWinter ? "winter-subheading" : "text-sky-950 dark:text-sky-200")}>
                          Auto
                        </h4>
                      </div>
                      <div className="flex items-center gap-2 flex-wrap">
                        <button
                          type="button"
                          onClick={() => handleSelectModel('agnes-2.5-flash')}
                          className={cn(
                            "text-xs font-semibold px-3 py-1.5 rounded-xl transition-all cursor-pointer shadow-xs",
                            isWinter ? "winter-pill-btn" : "bg-blue-600 text-white hover:bg-blue-700"
                          )}
                        >
                          Bluefox Standard
                        </button>
                        <button
                          type="button"
                          onClick={() => handleSelectModel('agnes-3.0-flash')}
                          className={cn(
                            "text-xs font-semibold px-3 py-1.5 rounded-xl transition-all cursor-pointer shadow-xs",
                            isWinter ? "winter-pill-purple" : "bg-purple-600 text-white hover:bg-purple-700"
                          )}
                        >
                          Bluefox Pro
                        </button>
                      </div>
                    </div>
                  </div>
                ) : (
                  /* 2. JIKA MODEL AGNES 2.5 ATAU AGNES 3.0: Slider & Pilihan Kartu Bersih */
                  (() => {
                    const isAgnes25 = selectedModel === 'agnes-2.5-flash';
                    const allowedSteps: Array<'low' | 'medium' | 'high' | 'max'> = isAgnes25
                      ? ['low', 'medium', 'high']
                      : ['low', 'medium', 'high', 'max'];

                    const currentEffort = getSmartSelectEffort(selectedModel, smartSelectLevel);
                    let activeStepIndex = allowedSteps.indexOf(currentEffort as any);
                    if (activeStepIndex === -1) {
                      activeStepIndex = isAgnes25 ? 1 : 2;
                    }

                    const progressPercentage = (activeStepIndex / (allowedSteps.length - 1)) * 100;
                    const activeColorClass = activeStepIndex === allowedSteps.length - 1
                      ? 'from-blue-600 via-indigo-600 to-purple-600'
                      : activeStepIndex >= 1
                      ? 'from-sky-400 to-blue-600'
                      : 'from-sky-300 to-sky-500';

                    return (
                      <>
                        {/* Effort Bar (Level badge ditampilkan di bar saat user mengatur effort) */}
                        <div className={cn(
                          "mb-6 p-5 rounded-2xl border",
                          isWinter
                            ? "winter-snow-card"
                            : "bg-slate-50 dark:bg-slate-800/60 border-slate-200 dark:border-slate-700"
                        )}>
                          <div className="flex items-center justify-between mb-2">
                            <span className={cn(
                              "text-xs font-bold uppercase tracking-wider flex items-center gap-1.5",
                              isWinter ? "text-[#6d16ad]" : "text-purple-700 dark:text-purple-300"
                            )}>
                              <Sliders size={13} className={isWinter ? "text-[#6d16ad]" : "text-purple-600 dark:text-purple-400"} />
                              Level {currentEffort.toUpperCase()}
                            </span>
                            <div className="flex items-center gap-2">
                              <button
                                type="button"
                                onClick={() => setSmartSelectLevel('auto')}
                                className={cn(
                                  "text-[11px] font-semibold px-2.5 py-1 rounded-full transition-all cursor-pointer border",
                                  isWinter
                                    ? smartSelectLevel === 'auto' ? "winter-pill-purple" : "winter-pill-btn"
                                    : smartSelectLevel === 'auto'
                                      ? 'bg-purple-600 text-white border-purple-700 shadow-xs'
                                      : 'bg-white dark:bg-slate-800 text-slate-600 dark:text-slate-300 border-slate-300 dark:border-slate-600 hover:bg-slate-100'
                                )}
                              >
                                Auto
                              </button>
                            </div>
                          </div>

                          {/* Slider Track with Custom Progress Bar */}
                          <div className="relative pt-6 pb-2 px-1">
                            {/* Background Track */}
                            <div className={cn(
                              "w-full h-3 rounded-full overflow-hidden relative",
                              isWinter ? "winter-slider-track" : "bg-slate-200 dark:bg-slate-700"
                            )}>
                              <div 
                                className={cn(
                                  "h-full transition-all duration-300 rounded-full",
                                  isWinter ? "winter-slider-fill" : `bg-gradient-to-r ${activeColorClass}`
                                )}
                                style={{ width: `${progressPercentage}%` }}
                              />
                            </div>

                            {/* Native Range Input overlay for dragging */}
                            <input
                              type="range"
                              min="0"
                              max={allowedSteps.length - 1}
                              step="1"
                              value={activeStepIndex}
                              onChange={(e) => {
                                const newIdx = parseInt(e.target.value, 10);
                                const nextLevel = allowedSteps[newIdx] || (isAgnes25 ? 'medium' : 'high');
                                setSmartSelectLevel(nextLevel);
                              }}
                              className="absolute top-5 left-0 w-full h-5 opacity-0 cursor-pointer z-20"
                              aria-label="Atur level effort"
                            />

                            {/* Step Markers & Clickable Stops */}
                            <div className="relative flex justify-between mt-3 text-xs">
                              {allowedSteps.map((stepKey, idx) => {
                                const isCurrent = activeStepIndex === idx;
                                const isPassed = activeStepIndex >= idx;
                                return (
                                  <button
                                    key={stepKey}
                                    type="button"
                                    onClick={() => setSmartSelectLevel(stepKey)}
                                    className={`flex flex-col items-center group cursor-pointer transition-all ${
                                      isCurrent ? 'scale-105 font-bold' : 'opacity-70 hover:opacity-100'
                                    }`}
                                  >
                                    <span className={cn(
                                      "w-3.5 h-3.5 rounded-full mb-1 border-2 transition-all flex items-center justify-center",
                                      isWinter
                                        ? isCurrent
                                          ? "bg-[#9810fa] border-white ring-2 ring-[#9ad6ff] shadow-[0_0_10px_#8fd0ff] scale-125"
                                          : isPassed
                                          ? "bg-[#165dfc] border-white shadow-[0_0_8px_#7cc8ff]"
                                          : "bg-[#d8eeff] border-white"
                                        : isCurrent 
                                          ? 'bg-purple-600 border-white ring-2 ring-purple-400 scale-125' 
                                          : isPassed 
                                          ? 'bg-blue-600 border-white' 
                                          : 'bg-slate-300 dark:bg-slate-600 border-white dark:border-slate-800'
                                    )} />
                                    <span className={cn(
                                      "text-[11px] uppercase font-bold",
                                      isWinter
                                        ? isCurrent ? "text-[#6d16ad]" : "text-[#2c5c82]"
                                        : isCurrent 
                                          ? 'text-purple-700 dark:text-purple-300' 
                                          : 'text-slate-600 dark:text-slate-400'
                                    )}>
                                      {stepKey}
                                    </span>
                                  </button>
                                );
                              })}
                            </div>
                          </div>
                        </div>

                        {/* Kartu Pilihan Effort Bersih */}
                        <div className={`grid grid-cols-2 ${isAgnes25 ? 'md:grid-cols-3' : 'md:grid-cols-4'} gap-3.5 pt-1`}>
                          {/* Low */}
                          <button 
                            type="button"
                            onClick={() => setSmartSelectLevel('low')}
                            className={cn(
                              "flex items-center justify-between p-3.5 rounded-2xl border transition-all cursor-pointer",
                              isWinter
                                ? smartSelectLevel === 'low' ? "winter-snow-card winter-snow-card-purple" : "winter-snow-card"
                                : smartSelectLevel === 'low' 
                                  ? 'bg-sky-50/90 dark:bg-sky-950/60 border-2 border-sky-600 shadow-sm' 
                                  : 'bg-white dark:bg-slate-850 border-slate-200 dark:border-slate-800 hover:border-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800'
                            )}
                          >
                            <div className="flex items-center gap-2.5">
                              <div className={cn(
                                "w-8 h-8 rounded-xl flex items-center justify-center shrink-0",
                                isWinter
                                  ? smartSelectLevel === 'low' ? "winter-ico-tile-purple" : "winter-ico-tile"
                                  : smartSelectLevel === 'low' ? 'bg-sky-600 text-white' : 'bg-slate-100 dark:bg-slate-700 text-slate-600 dark:text-slate-300'
                              )}>
                                <Sparkles size={16} />
                              </div>
                              <h4 className={cn("font-bold text-sm", isWinter ? "winter-subheading" : "text-slate-900 dark:text-slate-100")}>Low</h4>
                            </div>
                            {smartSelectLevel === 'low' && (
                              <div className={cn(
                                "w-5 h-5 rounded-full flex items-center justify-center shrink-0",
                                isWinter ? "winter-ico-tile-purple" : "bg-sky-600 text-white"
                              )}>
                                <Check size={12} className="stroke-[3]" />
                              </div>
                            )}
                          </button>

                          {/* Medium */}
                          <button 
                            type="button"
                            onClick={() => setSmartSelectLevel('medium')}
                            className={cn(
                              "flex items-center justify-between p-3.5 rounded-2xl border transition-all cursor-pointer",
                              isWinter
                                ? (smartSelectLevel === 'medium' || (smartSelectLevel === 'auto' && isAgnes25)) ? "winter-snow-card winter-snow-card-purple" : "winter-snow-card"
                                : smartSelectLevel === 'medium' || (smartSelectLevel === 'auto' && isAgnes25)
                                  ? 'bg-blue-50/90 dark:bg-blue-950/60 border-2 border-blue-600 shadow-sm' 
                                  : 'bg-white dark:bg-slate-850 border-slate-200 dark:border-slate-800 hover:border-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800'
                            )}
                          >
                            <div className="flex items-center gap-2.5">
                              <div className={cn(
                                "w-8 h-8 rounded-xl flex items-center justify-center shrink-0",
                                isWinter
                                  ? (smartSelectLevel === 'medium' || (smartSelectLevel === 'auto' && isAgnes25)) ? "winter-ico-tile-purple" : "winter-ico-tile"
                                  : (smartSelectLevel === 'medium' || (smartSelectLevel === 'auto' && isAgnes25)) ? 'bg-blue-600 text-white' : 'bg-slate-100 dark:bg-slate-700 text-slate-600 dark:text-slate-300'
                              )}>
                                <Cpu size={16} />
                              </div>
                              <h4 className={cn("font-bold text-sm", isWinter ? "winter-subheading" : "text-slate-900 dark:text-slate-100")}>Medium</h4>
                            </div>
                            {(smartSelectLevel === 'medium' || (smartSelectLevel === 'auto' && isAgnes25)) && (
                              <div className={cn(
                                "w-5 h-5 rounded-full flex items-center justify-center shrink-0",
                                isWinter ? "winter-ico-tile-purple" : "bg-blue-600 text-white"
                              )}>
                                <Check size={12} className="stroke-[3]" />
                              </div>
                            )}
                          </button>

                          {/* High */}
                          <button 
                            type="button"
                            onClick={() => setSmartSelectLevel('high')}
                            className={cn(
                              "flex items-center justify-between p-3.5 rounded-2xl border transition-all cursor-pointer",
                              isWinter
                                ? (smartSelectLevel === 'high' || (smartSelectLevel === 'auto' && !isAgnes25)) ? "winter-snow-card winter-snow-card-purple" : "winter-snow-card"
                                : smartSelectLevel === 'high' || (smartSelectLevel === 'auto' && !isAgnes25)
                                  ? 'bg-purple-50/90 dark:bg-purple-950/60 border-2 border-purple-600 shadow-sm' 
                                  : 'bg-white dark:bg-slate-850 border-slate-200 dark:border-slate-800 hover:border-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800'
                            )}
                          >
                            <div className="flex items-center gap-2.5">
                              <div className={cn(
                                "w-8 h-8 rounded-xl flex items-center justify-center shrink-0",
                                isWinter
                                  ? (smartSelectLevel === 'high' || (smartSelectLevel === 'auto' && !isAgnes25)) ? "winter-ico-tile-purple" : "winter-ico-tile"
                                  : (smartSelectLevel === 'high' || (smartSelectLevel === 'auto' && !isAgnes25)) ? 'bg-purple-600 text-white' : 'bg-slate-100 dark:bg-slate-700 text-slate-600 dark:text-slate-300'
                              )}>
                                <Brain size={16} />
                              </div>
                              <h4 className={cn("font-bold text-sm", isWinter ? "winter-subheading" : "text-slate-900 dark:text-slate-100")}>High</h4>
                            </div>
                            {(smartSelectLevel === 'high' || (smartSelectLevel === 'auto' && !isAgnes25)) && (
                              <div className={cn(
                                "w-5 h-5 rounded-full flex items-center justify-center shrink-0",
                                isWinter ? "winter-ico-tile-purple" : "bg-purple-600 text-white"
                              )}>
                                <Check size={12} className="stroke-[3]" />
                              </div>
                            )}
                          </button>

                          {/* Max (Khusus Agnes 3.0 Pro) */}
                          {!isAgnes25 && (
                            <button 
                              type="button"
                              onClick={() => setSmartSelectLevel('max')}
                              className={cn(
                                "flex items-center justify-between p-3.5 rounded-2xl border transition-all cursor-pointer",
                                isWinter
                                  ? smartSelectLevel === 'max' ? "winter-snow-card winter-snow-card-purple" : "winter-snow-card"
                                  : smartSelectLevel === 'max' 
                                    ? 'bg-fuchsia-50/90 dark:bg-fuchsia-950/60 border-2 border-fuchsia-600 shadow-sm' 
                                    : 'bg-white dark:bg-slate-850 border-slate-200 dark:border-slate-800 hover:border-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800'
                              )}
                            >
                              <div className="flex items-center gap-2.5">
                                <div className={cn(
                                  "w-8 h-8 rounded-xl flex items-center justify-center shrink-0",
                                  isWinter
                                    ? smartSelectLevel === 'max' ? "winter-ico-tile-purple" : "winter-ico-tile"
                                    : smartSelectLevel === 'max' ? 'bg-fuchsia-600 text-white' : 'bg-slate-100 dark:bg-slate-700 text-slate-600 dark:text-slate-300'
                                )}>
                                  <Zap size={16} />
                                </div>
                                <h4 className={cn("font-bold text-sm", isWinter ? "winter-subheading" : "text-slate-900 dark:text-slate-100")}>Max</h4>
                              </div>
                              {smartSelectLevel === 'max' && (
                                <div className={cn(
                                  "w-5 h-5 rounded-full flex items-center justify-center shrink-0",
                                  isWinter ? "winter-ico-tile-purple" : "bg-fuchsia-600 text-white"
                                )}>
                                  <Check size={12} className="stroke-[3]" />
                                </div>
                              )}
                            </button>
                          )}
                        </div>
                      </>
                    );
                  })()
                )}
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* Long-Press (1s) Chat Session Action Modal */}
      <AnimatePresence>
        {contextMenuSession && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
            <motion.div 
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              className="absolute inset-0 bg-black/50 backdrop-blur-xs"
              onClick={() => setContextMenuSession(null)}
            />
            
            <motion.div
              initial={{ opacity: 0, scale: 0.92, y: 15 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.92, y: 15 }}
              transition={{ type: "spring", damping: 25, stiffness: 300 }}
              className="relative w-full max-w-sm bg-white border border-slate-200 rounded-3xl p-5 shadow-2xl z-10 overflow-hidden text-slate-900 space-y-4"
            >
              {/* Header */}
              <div className="flex items-start justify-between gap-3 pb-3 border-b border-slate-200">
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2">
                    {contextMenuSession.isPinned && (
                      <span className="p-1 rounded-md bg-amber-50 text-amber-600 border border-amber-200">
                        <Pin size={12} className="rotate-45" />
                      </span>
                    )}
                    <h3 className="font-bold text-slate-900 text-base truncate">
                      {contextMenuSession.title}
                    </h3>
                  </div>
                  <p className="text-xs text-slate-500 mt-0.5">
                    {lang === 'id' ? 'Kelola Sesi Percakapan' : 'Manage Chat Session'}
                  </p>
                </div>
                <button 
                  onClick={() => setContextMenuSession(null)}
                  className="p-1 text-slate-400 hover:text-slate-700 rounded-lg hover:bg-slate-100 transition-colors"
                >
                  <X size={18} />
                </button>
              </div>

              {/* Action Buttons */}
              <div className="flex flex-col gap-2">
                {/* 1. Pin / Unpin Button */}
                <button
                  onClick={() => handleTogglePinChat(contextMenuSession)}
                  className={`w-full flex items-center gap-3.5 p-3.5 rounded-2xl border transition-all text-left cursor-pointer group ${
                    contextMenuSession.isPinned
                      ? 'bg-slate-50 border-slate-200 hover:bg-slate-100'
                      : 'bg-amber-50/60 border-amber-200 hover:bg-amber-100/80'
                  }`}
                >
                  <div className={`p-2.5 rounded-xl flex-shrink-0 ${
                    contextMenuSession.isPinned 
                      ? 'bg-slate-200 text-slate-700' 
                      : 'bg-amber-100 text-amber-700 border border-amber-200'
                  }`}>
                    {contextMenuSession.isPinned ? <PinOff size={18} /> : <Pin size={18} className="rotate-45" />}
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="font-semibold text-sm text-slate-900 flex items-center justify-between">
                      <span>{contextMenuSession.isPinned ? t.unpinChat : t.pinChat}</span>
                      <span className="text-[10px] uppercase font-bold text-amber-700 font-mono tracking-wider">
                        {contextMenuSession.isPinned ? 'Unpin' : 'Pin Top'}
                      </span>
                    </div>
                    <p className="text-xs text-slate-500 mt-0.5">
                      {contextMenuSession.isPinned 
                        ? (lang === 'id' ? 'Kembalikan ke urutan normal' : 'Return to standard order')
                        : (lang === 'id' ? 'Pindahkan ke paling atas & kunci posisi' : 'Move to very top & keep position')}
                    </p>
                  </div>
                </button>

                {/* 2. Delete Chat Button */}
                <button
                  onClick={() => handleDeleteChatSession(contextMenuSession)}
                  className="w-full flex items-center gap-3.5 p-3.5 rounded-2xl bg-rose-50 hover:bg-rose-100/80 border border-rose-200 transition-all text-left cursor-pointer group"
                >
                  <div className="p-2.5 rounded-xl bg-rose-100 text-rose-600 border border-rose-200 flex-shrink-0 group-hover:scale-105 transition-transform">
                    <Trash2 size={18} />
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="font-semibold text-sm text-rose-700 flex items-center justify-between">
                      <span>{t.deleteChat}</span>
                      <span className="text-[10px] uppercase font-bold text-rose-600 font-mono">Delete</span>
                    </div>
                    <p className="text-xs text-slate-500 mt-0.5">
                      {lang === 'id' ? 'Hapus riwayat obrolan ini secara permanen' : 'Permanently remove this conversation'}
                    </p>
                  </div>
                </button>
              </div>

              {/* Cancel Button */}
              <div className="pt-1">
                <button
                  onClick={() => setContextMenuSession(null)}
                  className="w-full py-2.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-semibold transition-colors cursor-pointer border border-slate-200"
                >
                  {t.cancel}
                </button>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* Floating Action Toast Feedback */}
      <AnimatePresence>
        {showActionToast && (
          isWinter && canUseWinter ? (
            <WinterToast
              message={showActionToast}
              position="top"
              onClick={() => setShowActionToast(null)}
            />
          ) : (
            <motion.div
              initial={{ opacity: 0, y: -20, scale: 0.95 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: -20, scale: 0.95 }}
              className="fixed top-6 left-1/2 -translate-x-1/2 z-50 bg-neutral-900/95 border border-neutral-700 text-white px-4 py-2.5 rounded-2xl shadow-2xl flex items-center gap-2.5 backdrop-blur-md text-sm font-medium"
            >
              <Check size={16} className="text-emerald-400 flex-shrink-0" />
              <span>{showActionToast}</span>
            </motion.div>
          )
        )}
      </AnimatePresence>

      <SettingsModal 
        isOpen={isSettingsOpen} 
        onClose={() => setIsSettingsOpen(false)} 
        customInstruction={customInstruction} 
        setCustomInstruction={handleCustomInstructionChange} 
        chatSessions={chatSessions} 
        hourlyUsage={usage.hourly}
        weeklyUsage={usage.weekly}
        resetUsage={handleResetLimits}
        user={user}
        userTier={userTier}
        onClearAllMedia={() => {
          setChatSessions(prev => prev.map(s => ({
            ...s,
            messages: s.messages.map(m => ({
              ...m,
              media: Array.isArray(m.media) 
                ? m.media.map(item => ({ ...item, url: '' })) 
                : (m.media ? { ...m.media, url: '' } : undefined)
            }))
          })));
          setMessages(prev => prev.map(m => ({
            ...m,
            media: Array.isArray(m.media) 
              ? m.media.map(item => ({ ...item, url: '' })) 
              : (m.media ? { ...m.media, url: '' } : undefined)
          })));
        }}
        onClearAllSessions={() => {
          setChatSessions([]);
          setMessages([]);
          setCurrentSessionId(null);
        }}
        onDeleteAccount={() => {
          setUser(null);
          setChatSessions([]);
          setMessages([]);
          setCurrentSessionId(null);
        }}
        onOpenSession={(sessionId) => {
          loadSession(sessionId);
        }}
        onAddSession={(newSession) => {
          const formattedSession: ChatSession = {
            id: newSession.id,
            title: newSession.title,
            messages: [],
            updatedAt: Date.now(),
            model: selectedModel,
          };
          setChatSessions(prev => {
            if (prev.some(s => s.id === newSession.id)) return prev;
            return [formattedSession, ...prev];
          });
        }}
        onDevModeChange={(active) => setIsDevMode(active)}
        appStyle={appStyle}
      />

      <ConnectorsModal
        isOpen={isConnectorsModalOpen}
        onClose={() => setIsConnectorsModalOpen(false)}
        connectors={connectors}
        onToggleConnector={toggleConnector}
        onAddConnector={(id, apiKey) => {
          setConnectors(prev => prev.map(c => c.id === id ? { ...c, isConfigured: true, isActive: true, apiKey } : c));
        }}
        onOpenIntegrations={() => {
          setAppState('integrations');
          setIsConnectorsModalOpen(false);
        }}
        user={user}
      />

      <MediaScreenViewer 
        media={fullscreenMedia} 
        onClose={handleCloseMediaScreen} 
      />

      <QuotaExceededModal
        isOpen={quotaModalInfo.isOpen}
        onClose={() => setQuotaModalInfo(prev => ({ ...prev, isOpen: false }))}
        onReset={handleResetLimits}
        title={quotaModalInfo.title}
        message={quotaModalInfo.message}
        used5h={quotaModalInfo.used5h}
        usedWeekly={quotaModalInfo.usedWeekly}
      />

      <FileHistoryModal
        isOpen={isFileHistoryOpen}
        onClose={() => setIsFileHistoryOpen(false)}
      />

      <ShareChatModal
        isOpen={isShareModalOpen}
        onClose={() => setIsShareModalOpen(false)}
        session={chatSessions.find(s => s.id === currentSessionId) || {
          id: currentSessionId || `session_${Date.now()}`,
          title: messages.find(m => m.role === 'user')?.text.slice(0, 45) || (lang === 'id' ? 'Obrolan Bluefox' : 'Bluefox Chat'),
          model: selectedModel,
          updatedAt: Date.now(),
          messages: messages,
        }}
        lang={lang}
        isWinter={isWinter}
      />

      <MotionManualModal
        isOpen={isMotionManualModalOpen}
        onClose={() => setIsMotionManualModalOpen(false)}
        onSubmitManualCode={handleManualMotionSubmit}
      />

      {/* Halloween Easter Egg Screen Animations (Pumpkin, Skeleton, Ghost, Headless, All) */}
      <HalloweenEasterEgg
        type={activeHalloweenEasterEgg}
        onComplete={() => setActiveHalloweenEasterEgg(null)}
      />

      {/* Mode Percakapan Suara Real-Time: Bluefox Live (Semua Pengguna, memakai limit chat AI) */}
      <BluefoxLiveModal
        isOpen={isBluefoxLiveOpen}
        onClose={() => setIsBluefoxLiveOpen(false)}
        userId={user?.id}
        userName={user?.name}
        isAdminBadge={isAdminBadge}
        activeSessionId={currentSessionId}
        onConsumeTurnLimit={handleConsumeLiveTurnLimit}
        onSessionChange={(sid) => {
          if (!sid) return;
          setCurrentSessionId(sid);
          setSupabaseSessionId(sid);
          try {
            localStorage.setItem('tmpa_last_active_session_id', sid);
          } catch {}
        }}
        onSyncMessages={handleSyncLiveSessionToChat}
      />
    </div>
      )}

      {/* Popup Pembuatan & Generate Link Undangan Live Chat (Khusus Badge Admin) */}
      <AnimatePresence>
        {isAdminBadge && liveChatPopup.isOpen && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => setLiveChatPopup((prev) => ({ ...prev, isOpen: false }))}
              className="absolute inset-0 bg-black/55 backdrop-blur-xs"
            />

            <motion.div
              initial={{ opacity: 0, scale: 0.94, y: 12 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.94, y: 12 }}
              transition={{ duration: 0.18 }}
              className="relative w-full max-w-md rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5 sm:p-6 shadow-2xl z-10 space-y-4 text-slate-900 dark:text-slate-100"
            >
              <div className="flex items-start justify-between gap-3">
                <div className="flex items-center gap-3">
                  <div className="w-10 h-10 rounded-xl bg-blue-50 dark:bg-blue-950/60 border border-blue-200 dark:border-blue-800 flex items-center justify-center text-blue-600 dark:text-blue-400 shrink-0">
                    <Users className="w-5 h-5" />
                  </div>
                  <div>
                    <h3 className="text-base font-semibold text-slate-900 dark:text-white">
                      Bluefox Live Chat
                    </h3>
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      {lang === 'id' ? 'Maksimal 4 anggota dalam satu room' : 'Maximum 4 members per room'}
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setLiveChatPopup((prev) => ({ ...prev, isOpen: false }))}
                  className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
                  aria-label="Tutup popup Live Chat"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              {isCreatingLiveChat ? (
                <div className="py-6 flex flex-col items-center justify-center gap-2.5 text-center">
                  <Loader2 className="w-6 h-6 animate-spin text-blue-600" />
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    {lang === 'id' ? 'Membuat room dan menyimpan tautan undangan...' : 'Creating room and saving invite link...'}
                  </p>
                </div>
              ) : liveChatPopup.error ? (
                <div className="space-y-3">
                  <div className="rounded-xl bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-800 px-3.5 py-2.5 text-xs text-rose-700 dark:text-rose-200">
                    {liveChatPopup.error}
                  </div>
                  <button
                    type="button"
                    onClick={generateLiveChatRoomForPopup}
                    className="w-full py-2.5 rounded-xl bg-blue-600 hover:bg-blue-500 text-white text-sm font-medium transition-colors cursor-pointer"
                  >
                    {lang === 'id' ? 'Coba Buat Ulang' : 'Try Again'}
                  </button>
                </div>
              ) : (
                <div className="space-y-4">
                  <div className="space-y-1.5">
                    <label className="flex items-center gap-1.5 text-xs font-medium text-slate-600 dark:text-slate-300">
                      <Link2 className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" />
                      <span>
                        {lang === 'id'
                          ? `Link Undangan (ID: ${liveChatPopup.roomId})`
                          : `Invite Link (ID: ${liveChatPopup.roomId})`}
                      </span>
                    </label>
                    <div className="flex items-center gap-2">
                      <input
                        type="text"
                        readOnly
                        value={liveChatPopup.inviteUrl}
                        onClick={(e) => e.currentTarget.select()}
                        className="flex-1 min-w-0 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 px-3 py-2 text-xs font-mono text-slate-700 dark:text-slate-200 focus:outline-none"
                      />
                      <button
                        type="button"
                        onClick={async () => {
                          try {
                            await navigator.clipboard.writeText(liveChatPopup.inviteUrl);
                            setLiveChatPopup((prev) => ({ ...prev, copied: true }));
                            setTimeout(() => {
                              setLiveChatPopup((prev) => ({ ...prev, copied: false }));
                            }, 2000);
                          } catch {}
                        }}
                        className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 text-xs font-medium transition-colors shrink-0 cursor-pointer"
                      >
                        {liveChatPopup.copied ? (
                          <>
                            <Check className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                            <span>{lang === 'id' ? 'Disalin' : 'Copied'}</span>
                          </>
                        ) : (
                          <>
                            <Copy className="w-3.5 h-3.5" />
                            <span>{lang === 'id' ? 'Salin' : 'Copy'}</span>
                          </>
                        )}
                      </button>
                    </div>
                  </div>

                  <div className="flex items-center gap-2 pt-1">
                    <button
                      type="button"
                      onClick={generateLiveChatRoomForPopup}
                      className="px-3.5 py-2.5 rounded-xl bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 text-xs font-medium transition-colors cursor-pointer shrink-0"
                    >
                      {lang === 'id' ? 'Link Baru' : 'New Link'}
                    </button>
                    <button
                      type="button"
                      onClick={handleEnterGeneratedLiveChatRoom}
                      className="flex-1 py-2.5 px-4 rounded-xl bg-blue-600 hover:bg-blue-500 text-white text-sm font-medium inline-flex items-center justify-center gap-2 transition-colors cursor-pointer"
                    >
                      <span>{lang === 'id' ? 'Masuk ke Room' : 'Enter Room'}</span>
                      <ArrowRight className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              )}
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      <SessionExpiredModal
        isOpen={sessionLostModal.isOpen}
        reason={sessionLostModal.reason}
        onRelogin={() => redirectToTmpaRelogin()}
        onBackToLanding={() => {
          setSessionLostModal({ isOpen: false, reason: 'session_lost' });
          setUser(null);
          setAppState('landing');
        }}
      />
    </>
  );
}
