export interface BluefoxLiveModelOption {
  label: string;
  powerBy: string;
  value: string;
}

export const BLUEFOX_LIVE_LLM_OPTIONS: BluefoxLiveModelOption[] = [
  {
    label: 'Bluefox Dilo',
    powerBy: 'power by glm-4.7-flash',
    value: 'glm-4.7-flash',
  },
  {
    label: 'Bluefox Standard',
    powerBy: 'power by agnes-2.5-flash',
    value: 'agnes-2.5-flash',
  },
  {
    label: 'Bluefox Pro',
    powerBy: 'power by agnes-3.0-flash',
    value: 'agnes-3.0-flash',
  },
];

export const DEFAULT_BLUEFOX_LIVE_LLM_MODEL = 'agnes-2.5-flash';
export const DEFAULT_BLUEFOX_LIVE_STT_MODEL = 'whisper-large-v3-turbo';

const LLM_STORAGE_KEY = 'bluefox_live_llm_model';
export const BLUEFOX_LIVE_CONFIG_EVENT = 'bluefox_live_config_changed';

export function getSavedBluefoxLiveLlmModel(): string {
  try {
    const saved = localStorage.getItem(LLM_STORAGE_KEY);
    if (saved && BLUEFOX_LIVE_LLM_OPTIONS.some((opt) => opt.value === saved)) {
      return saved;
    }
  } catch {}
  return DEFAULT_BLUEFOX_LIVE_LLM_MODEL;
}

export function getBluefoxLiveModelOption(modelId?: string): BluefoxLiveModelOption {
  return (
    BLUEFOX_LIVE_LLM_OPTIONS.find((opt) => opt.value === modelId) ||
    BLUEFOX_LIVE_LLM_OPTIONS[1]
  );
}

export function saveBluefoxLiveConfig(config: { llmModel?: string }): void {
  try {
    if (config.llmModel) {
      localStorage.setItem(LLM_STORAGE_KEY, config.llmModel);
    }
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent(BLUEFOX_LIVE_CONFIG_EVENT));
    }
  } catch {}
}

export function cleanTextForSpeech(text: string): string {
  return (text || '')
    .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')
    .replace(/[*#_`~>-]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function pickIndonesianVoice(): SpeechSynthesisVoice | null {
  if (typeof window === 'undefined' || !('speechSynthesis' in window)) {
    return null;
  }
  const voices = window.speechSynthesis.getVoices();
  if (!voices || voices.length === 0) return null;

  const preferredKeywords = ['Gadis', 'Ardi', 'Indonesian'];
  for (const key of preferredKeywords) {
    const found = voices.find(
      (v) =>
        v.lang.toLowerCase().startsWith('id') &&
        v.name.toLowerCase().includes(key.toLowerCase())
    );
    if (found) return found;
  }

  return (
    voices.find((v) => v.lang.toLowerCase().startsWith('id')) ||
    voices[0] ||
    null
  );
}
