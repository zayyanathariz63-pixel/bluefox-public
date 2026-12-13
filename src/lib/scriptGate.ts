export const SCRIPT_PAKAI_AI_URL = 'https://script-pakai-ai.tmpa.my.id';

const INFO_QUESTION_PREFIX =
  /^(apa\s+itu|apa\s+yang\s+dimaksud|jelaskan|terangkan|pengertian|definisi|arti|kenapa|mengapa|bagaimana\s+cara\s+kerja|perbedaan|beda\s+nya|what\s+is|explain|define|meaning\s+of|why\s+does|how\s+does)\b/i;

const CREATION_VERBS =
  '(?:buat|buatkan|buatin|bikin|bikinkan|bikinin|tulis|tuliskan|tulisin|generate|create|make|write|build|develop|coding|ngoding|koding|program|rancang|susun|bikinin|minta|kasih|butuh|carikan|cariin|berikan)';

const EXPANDED_SCRIPT_TARGETS = [
  'script',
  'skrip',
  'coding',
  'koding',
  'kodingan',
  'codingan',
  'code',
  'kode',
  'source\\s*code',
  'program',
  'pemrograman',
  'algoritma',
  'bot',
  'scraper',
  'crawler',
  'automasi',
  'otomasi',
  'automation',
  'macro',
  'html',
  'css',
  'javascript',
  'js',
  'typescript',
  'ts',
  'python',
  'py',
  'php',
  'lua',
  'bash',
  'shell',
  'powershell',
  'batch',
  'sql',
  'java',
  'c\\+\\+',
  'cpp',
  'c#',
  'csharp',
  'golang',
  'rust',
  'ruby',
  'kotlin',
  'swift',
  'dart',
  'flutter',
  'react',
  'nextjs',
  'next\\.js',
  'vue',
  'nodejs',
  'node\\.js',
  'express',
  'tailwind',
  'website',
  'web',
  'landing\\s*page',
  'halaman\\s*web',
  'aplikasi',
  'kalkulator',
  'fitur',
  'fungsi',
  'function',
  'komponen',
  'component',
  'endpoint',
  'api',
  'backend',
  'frontend',
  'plugin',
  'ekstensi',
  'extension',
  'addon',
  'regex',
  'webhook',
  'edge\\s*function',
].join('|');

const DIRECT_SCRIPT_WORDS = /\b(script|skrip|kodingan|codingan|source\s*code)\b/i;
const VERB_PLUS_TARGET = new RegExp(
  `\\b${CREATION_VERBS}\\b[\\w\\s,:-]{0,36}\\b(${EXPANDED_SCRIPT_TARGETS})\\b`,
  'i'
);
const TARGET_PLUS_ACTION = new RegExp(
  `\\b(${EXPANDED_SCRIPT_TARGETS})\\b[\\w\\s,:-]{0,24}\\b(untuk|buat|agar|supaya|for|to)\\b`,
  'i'
);
const DIRECT_CODE_COMMAND = /\b(ngoding|coding|koding)\b/i;

/**
 * Mendeteksi apakah prompt user meminta pembuatan script / kode / program / bot / web / otomasi.
 */
export function isScriptCreationIntent(rawText: string): boolean {
  if (!rawText) return false;
  const trimmed = rawText.trim();
  if (!trimmed) return false;

  const lower = trimmed.toLowerCase();

  // Abaikan command khusus internal selain permintaan script biasa
  if (
    lower.startsWith('@image') ||
    lower.startsWith('@motion') ||
    lower.startsWith('@bluefox') ||
    lower.startsWith('@theme') ||
    lower.startsWith('@memory') ||
    lower.startsWith('@search') ||
    lower.startsWith('@verifyai')
  ) {
    return false;
  }

  // Abaikan pertanyaan definisi / penjelasan murni tanpa kata perintah buat/bikin
  if (INFO_QUESTION_PREFIX.test(lower) && !new RegExp(`\\b${CREATION_VERBS}\\b`, 'i').test(lower)) {
    return false;
  }

  if (VERB_PLUS_TARGET.test(lower)) {
    return true;
  }

  if (DIRECT_SCRIPT_WORDS.test(lower)) {
    return true;
  }

  if (DIRECT_CODE_COMMAND.test(lower) && !INFO_QUESTION_PREFIX.test(lower)) {
    return true;
  }

  if (TARGET_PLUS_ACTION.test(lower) && !INFO_QUESTION_PREFIX.test(lower)) {
    return true;
  }

  return false;
}
