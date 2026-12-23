export type FrostMiniGameId = 'snowball' | 'goski' | 'snowtower' | 'frostdash';

export interface FrostLevelStep {
  fromLevel: number;
  toLevel: number;
  xpRequired: number;
  cumulativeStart: number;
  cumulativeEnd: number;
  label: string;
}

export const FROST_MAX_LEVEL = 10;

// Exact XP required to advance from each level to the next:
// 1->2: 200, 2->3: 700, 3->4: 1.200, 4->5: 1.900, 5->6: 3.000,
// 6->7: 5.000, 7->8: 7.689, 8->9: 9.999, 9->10: 13.000
export const FROST_LEVEL_XP_REQUIREMENTS: number[] = [
  200,
  700,
  1200,
  1900,
  3000,
  5000,
  7689,
  9999,
  13000,
];

export const FROST_LEVEL_STEPS: FrostLevelStep[] = FROST_LEVEL_XP_REQUIREMENTS.reduce<FrostLevelStep[]>(
  (acc, xpRequired, idx) => {
    const cumulativeStart = idx === 0 ? 0 : acc[idx - 1].cumulativeEnd;
    const cumulativeEnd = cumulativeStart + xpRequired;
    const fromLevel = idx + 1;
    const toLevel = idx + 2;
    acc.push({
      fromLevel,
      toLevel,
      xpRequired,
      cumulativeStart,
      cumulativeEnd,
      label: `Level ${fromLevel} ke ${toLevel}`,
    });
    return acc;
  },
  []
);

export const FROST_TOTAL_XP = FROST_LEVEL_STEPS[FROST_LEVEL_STEPS.length - 1].cumulativeEnd;

export interface FrostPassState {
  totalXp: number;
  bestScores: Record<FrostMiniGameId, number>;
  gamesPlayed: number;
  lastUpdatedAt: number;
}

const STORAGE_KEY = 'tmpa_frost_pass_v1';
export const FROST_PASS_EVENT = 'tmpa_frost_pass_updated';

const DEFAULT_STATE: FrostPassState = {
  totalXp: 0,
  bestScores: {
    snowball: 0,
    goski: 0,
    snowtower: 0,
    frostdash: 0,
  },
  gamesPlayed: 0,
  lastUpdatedAt: 0,
};

export function formatFrostXp(value: number): string {
  return Math.max(0, Math.floor(value)).toString().replace(/\B(?=(\d{3})+(?!\d))/g, '.');
}

export function getFrostPassState(): FrostPassState {
  if (typeof window === 'undefined') {
    return { ...DEFAULT_STATE, bestScores: { ...DEFAULT_STATE.bestScores } };
  }
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) {
      return { ...DEFAULT_STATE, bestScores: { ...DEFAULT_STATE.bestScores } };
    }
    const parsed = JSON.parse(raw);
    const totalXp = typeof parsed.totalXp === 'number' && Number.isFinite(parsed.totalXp)
      ? Math.max(0, Math.floor(parsed.totalXp))
      : 0;
    const bs = parsed.bestScores || {};
    return {
      totalXp,
      bestScores: {
        snowball: Math.max(0, Math.floor(Number(bs.snowball) || 0)),
        goski: Math.max(0, Math.floor(Number(bs.goski) || 0)),
        snowtower: Math.max(0, Math.floor(Number(bs.snowtower) || 0)),
        frostdash: Math.max(0, Math.floor(Number(bs.frostdash) || 0)),
      },
      gamesPlayed: Math.max(0, Math.floor(Number(parsed.gamesPlayed) || 0)),
      lastUpdatedAt: typeof parsed.lastUpdatedAt === 'number' ? parsed.lastUpdatedAt : 0,
    };
  } catch {
    return { ...DEFAULT_STATE, bestScores: { ...DEFAULT_STATE.bestScores } };
  }
}

function saveFrostPassState(next: FrostPassState): FrostPassState {
  if (typeof window === 'undefined') return next;
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
    window.dispatchEvent(new CustomEvent(FROST_PASS_EVENT, { detail: next }));
  } catch {
    // Ignore storage quota errors
  }
  return next;
}

export interface FrostLevelProgress {
  level: number;
  isMaxLevel: boolean;
  totalXp: number;
  currentLevelXp: number;
  nextLevelXpRequired: number;
  remainingToNext: number;
  progressPercent: number;
}

export function getFrostLevelProgress(totalXpInput?: number): FrostLevelProgress {
  const totalXp = Math.max(
    0,
    Math.floor(typeof totalXpInput === 'number' ? totalXpInput : getFrostPassState().totalXp)
  );

  for (const step of FROST_LEVEL_STEPS) {
    if (totalXp < step.cumulativeEnd) {
      const currentLevelXp = totalXp - step.cumulativeStart;
      const nextLevelXpRequired = step.xpRequired;
      const remainingToNext = Math.max(0, nextLevelXpRequired - currentLevelXp);
      const progressPercent = Math.min(100, Math.max(0, (currentLevelXp / nextLevelXpRequired) * 100));
      return {
        level: step.fromLevel,
        isMaxLevel: false,
        totalXp,
        currentLevelXp,
        nextLevelXpRequired,
        remainingToNext,
        progressPercent,
      };
    }
  }

  const lastStep = FROST_LEVEL_STEPS[FROST_LEVEL_STEPS.length - 1];
  return {
    level: FROST_MAX_LEVEL,
    isMaxLevel: true,
    totalXp,
    currentLevelXp: lastStep.xpRequired,
    nextLevelXpRequired: lastStep.xpRequired,
    remainingToNext: 0,
    progressPercent: 100,
  };
}

export function recordFrostMiniGameResult(
  gameId: FrostMiniGameId,
  score: number,
  earnedXp: number
): { state: FrostPassState; leveledUp: boolean; previousLevel: number; newLevel: number; xpAwarded: number } {
  const current = getFrostPassState();
  const previousLevel = getFrostLevelProgress(current.totalXp).level;
  const xpAwarded = Math.max(0, Math.floor(earnedXp));
  const cleanScore = Math.max(0, Math.floor(score));

  const nextTotalXp = Math.min(FROST_TOTAL_XP + 999999, current.totalXp + xpAwarded);
  const next: FrostPassState = {
    totalXp: nextTotalXp,
    bestScores: {
      ...current.bestScores,
      [gameId]: Math.max(current.bestScores[gameId] || 0, cleanScore),
    },
    gamesPlayed: current.gamesPlayed + 1,
    lastUpdatedAt: Date.now(),
  };

  saveFrostPassState(next);
  const newLevel = getFrostLevelProgress(next.totalXp).level;
  return {
    state: next,
    leveledUp: newLevel > previousLevel,
    previousLevel,
    newLevel,
    xpAwarded,
  };
}

export function resetFrostPassProgress(): FrostPassState {
  return saveFrostPassState({
    ...DEFAULT_STATE,
    bestScores: { ...DEFAULT_STATE.bestScores },
    lastUpdatedAt: Date.now(),
  });
}

// Gentle Web Audio API chimes for crisp winter arcade feedback
let sharedAudioCtx: AudioContext | null = null;

function getAudioContext(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  try {
    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return null;
    if (!sharedAudioCtx) {
      sharedAudioCtx = new AudioCtx();
    }
    if (sharedAudioCtx.state === 'suspended') {
      sharedAudioCtx.resume().catch(() => {});
    }
    return sharedAudioCtx;
  } catch {
    return null;
  }
}

export type FrostSoundKind = 'hit' | 'perfect' | 'jump' | 'coin' | 'miss' | 'gameover' | 'levelup';

export function playFrostSound(kind: FrostSoundKind, muted: boolean = false): void {
  if (muted) return;
  const ctx = getAudioContext();
  if (!ctx) return;

  try {
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.connect(gain);
    gain.connect(ctx.destination);

    if (kind === 'hit') {
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(520, now);
      osc.frequency.exponentialRampToValueAtTime(760, now + 0.08);
      gain.gain.setValueAtTime(0.08, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.11);
      osc.start(now);
      osc.stop(now + 0.12);
    } else if (kind === 'perfect') {
      osc.type = 'sine';
      osc.frequency.setValueAtTime(660, now);
      osc.frequency.exponentialRampToValueAtTime(990, now + 0.12);
      gain.gain.setValueAtTime(0.09, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.18);
      osc.start(now);
      osc.stop(now + 0.19);
    } else if (kind === 'jump') {
      osc.type = 'sine';
      osc.frequency.setValueAtTime(300, now);
      osc.frequency.exponentialRampToValueAtTime(580, now + 0.11);
      gain.gain.setValueAtTime(0.06, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.13);
      osc.start(now);
      osc.stop(now + 0.14);
    } else if (kind === 'coin') {
      osc.type = 'sine';
      osc.frequency.setValueAtTime(784, now);
      osc.frequency.setValueAtTime(1046, now + 0.055);
      gain.gain.setValueAtTime(0.07, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.16);
      osc.start(now);
      osc.stop(now + 0.17);
    } else if (kind === 'miss') {
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(220, now);
      osc.frequency.exponentialRampToValueAtTime(110, now + 0.16);
      gain.gain.setValueAtTime(0.06, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.18);
      osc.start(now);
      osc.stop(now + 0.19);
    } else if (kind === 'gameover') {
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(330, now);
      osc.frequency.linearRampToValueAtTime(220, now + 0.16);
      osc.frequency.linearRampToValueAtTime(160, now + 0.34);
      gain.gain.setValueAtTime(0.08, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.38);
      osc.start(now);
      osc.stop(now + 0.4);
    } else if (kind === 'levelup') {
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(523.25, now);
      osc.frequency.setValueAtTime(659.25, now + 0.08);
      osc.frequency.setValueAtTime(783.99, now + 0.16);
      osc.frequency.setValueAtTime(1046.5, now + 0.24);
      gain.gain.setValueAtTime(0.1, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.48);
      osc.start(now);
      osc.stop(now + 0.5);
    }
  } catch {
    // Ignore audio context errors
  }
}
