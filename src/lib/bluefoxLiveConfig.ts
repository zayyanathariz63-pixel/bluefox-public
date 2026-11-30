export interface BluefoxLiveTtsOption {
  label: string;
  value: string;
}

export interface BluefoxLiveVoiceOption {
  label: string;
  value: string;
}

export const BLUEFOX_LIVE_TTS_OPTIONS: BluefoxLiveTtsOption[] = [
  { label: 'Fish Audio S2.1 Pro Free', value: 'fish-audio/s2.1-pro-free:free' },
  { label: 'HeyGen Voice 1 Turbo Free', value: 'heygen/heygen-voice-1-turbo:free' },
];

export const BLUEFOX_LIVE_VOICE_OPTIONS: BluefoxLiveVoiceOption[] = [
  {
    label: 'Wanita Muda Indonesia (Ramah / Edukasi)',
    value: 'cff35bf7dd3e4f659afd6fdda726efa1',
  },
  {
    label: 'Narator Wanita Indonesia (Jelas & Natural)',
    value: 'f4a7636619264ecb8a105b230c8fade1',
  },
  {
    label: 'Indonesia Young Male Conversational (Santai)',
    value: '5517071fef3e4a31aaa00c8cbf303a82',
  },
  {
    label: 'Suara Lembut Indonesia (Pria Nada Lembut)',
    value: 'f50a420b608147b8aa6e23d2ee294f5f',
  },
  {
    label: 'Indonesia Male Narration (Pria Dewasa)',
    value: 'da1ce44167d54e728f83c08d61274768',
  },
  {
    label: 'E-Girl Voice (English)',
    value: 'ca3007f96ae7499ab87d27ea3599956a',
  },
  {
    label: 'Energetic Male (English)',
    value: '9a9cf47702da476aa4629e2506d4a857',
  },
];

export const DEFAULT_BLUEFOX_LIVE_TTS_MODEL = 'fish-audio/s2.1-pro-free:free';
export const DEFAULT_BLUEFOX_LIVE_VOICE_ID = 'cff35bf7dd3e4f659afd6fdda726efa1';

const TTS_STORAGE_KEY = 'bluefox_live_tts_model';
const VOICE_STORAGE_KEY = 'bluefox_live_voice_id';
export const BLUEFOX_LIVE_CONFIG_EVENT = 'bluefox_live_config_changed';

export function getSavedBluefoxLiveTtsModel(): string {
  try {
    const saved = localStorage.getItem(TTS_STORAGE_KEY);
    if (saved && BLUEFOX_LIVE_TTS_OPTIONS.some((opt) => opt.value === saved)) {
      return saved;
    }
  } catch {}
  return DEFAULT_BLUEFOX_LIVE_TTS_MODEL;
}

export function getSavedBluefoxLiveVoiceId(): string {
  try {
    const saved = localStorage.getItem(VOICE_STORAGE_KEY);
    if (saved && BLUEFOX_LIVE_VOICE_OPTIONS.some((opt) => opt.value === saved)) {
      return saved;
    }
  } catch {}
  return DEFAULT_BLUEFOX_LIVE_VOICE_ID;
}

export function saveBluefoxLiveConfig(config: { ttsModel?: string; voiceId?: string }): void {
  try {
    if (config.ttsModel) {
      localStorage.setItem(TTS_STORAGE_KEY, config.ttsModel);
    }
    if (config.voiceId) {
      localStorage.setItem(VOICE_STORAGE_KEY, config.voiceId);
    }
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent(BLUEFOX_LIVE_CONFIG_EVENT));
    }
  } catch {}
}
