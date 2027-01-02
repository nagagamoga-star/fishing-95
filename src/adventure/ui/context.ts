/**
 * Phase 8 context overlays: environmental summary, fishing-condition
 * language and first-time hints. Pure helpers so HUD wording and hint
 * priority are testable without a DOM.
 */

export const CONTEXT_HINTS_KEY = 'saltwake-context-hints-v1';
export const UI_PREFS_KEY = 'saltwake-ui-prefs-v1';

export interface UiPrefs {
  /** null = follow the device/browser reduced-motion setting. */
  reducedMotion: boolean | null;
  largeText: boolean;
  highContrast: boolean;
}

export const DEFAULT_UI_PREFS: UiPrefs = { reducedMotion: null, largeText: false, highContrast: false };

export function parseUiPrefs(value: unknown): UiPrefs {
  if (!value || typeof value !== 'object') return { ...DEFAULT_UI_PREFS };
  const raw = value as Record<string, unknown>;
  return {
    reducedMotion: typeof raw.reducedMotion === 'boolean' ? raw.reducedMotion : null,
    largeText: raw.largeText === true,
    highContrast: raw.highContrast === true,
  };
}

export function parseDismissedHints(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  return [...new Set(value.filter((v): v is string => typeof v === 'string' && /^[a-z-]+$/.test(v)))].slice(0, 40);
}

export interface ConditionInput {
  location: string;
  hour: number;
  weather: string;
  flow: number;
  windSpeed: number;
  biteHint: string;
  bait: number;
  mode: string;
  under: boolean;
}

export interface ConditionSummary {
  placeLine: string;
  weatherLine: string;
  fishingLine: string;
  fishingLevel: 'quiet' | 'fair' | 'moving';
  ariaLabel: string;
}

function timeLabel(hour: number): string {
  const h = Math.floor(((hour % 24) + 24) % 24);
  const m = Math.floor((((hour % 24) + 24) % 24 - h) * 60);
  const tod = h < 5.5 || h >= 19 ? 'Night' : h < 7.5 ? 'Dawn' : h < 17 ? 'Day' : 'Dusk';
  return `${tod} ${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

function weatherLabel(weather: string): string {
  return weather === 'clear' ? 'Clear' : weather === 'cloud' ? 'Cloudy' : weather === 'rain' ? 'Rain' : weather;
}

function tideLabel(flow: number): string {
  if (flow > 0.55) return 'Tide making strongly';
  if (flow > 0.2) return 'Tide making';
  if (flow < -0.55) return 'Tide running out strongly';
  if (flow < -0.2) return 'Tide running out';
  return 'Slack tide';
}

function windLabel(speed: number): string {
  if (speed < 0.35) return 'Light air';
  if (speed < 0.75) return 'Breeze';
  if (speed < 1.1) return 'Fresh breeze';
  return 'Strong wind';
}

export function conditionSummary(input: ConditionInput): ConditionSummary {
  const moving = input.biteHint === 'Fish are moving';
  const fishingLevel = moving ? 'moving' : input.bait >= 0.42 ? 'fair' : 'quiet';
  const fishingLine = input.under
    ? 'Underwater view'
    : moving
      ? 'Fish are moving'
      : fishingLevel === 'fair'
        ? 'Bait is flickering'
        : 'Quiet water';
  const placeLine = input.location;
  const weatherLine = `${timeLabel(input.hour)} · ${weatherLabel(input.weather)} · ${tideLabel(input.flow)} · ${windLabel(input.windSpeed)}`;
  return {
    placeLine,
    weatherLine,
    fishingLine,
    fishingLevel,
    ariaLabel: `${placeLine}. ${weatherLine}. ${fishingLine}. ${input.mode === 'kayak' ? 'In the kayak.' : 'On foot.'}`,
  };
}

export interface HintInput {
  phase: string;
  mode: string;
  under: boolean;
  nearKayak: boolean;
  nearTalk: boolean;
  journalCount: number;
  discoveredPlaces: number;
  biteStage: string;
}

export interface ContextHint { id: string; text: string }

/**
 * One hint at a time, in the order the game teaches itself. Dismissed ids
 * are persisted by the HUD; a hint never blocks input and never repeats
 * after "Got it".
 */
export function contextHint(input: HintInput, dismissed: readonly string[]): ContextHint | null {
  const seen = new Set(dismissed);
  const candidates: ContextHint[] = [];
  if (input.phase === 'bite') {
    candidates.push({ id: 'bite-strike', text: 'Bite! Tap Strike now to set the hook.' });
  } else if (input.phase === 'fight') {
    candidates.push({ id: 'fight-tension', text: 'Hold Reel when tension is safe. Ease off near the red so the line does not snap.' });
  } else if (input.phase === 'charging') {
    candidates.push({ id: 'cast-release', text: 'Release Cast to throw. A fuller bar casts farther.' });
  } else if (input.phase === 'present' && input.biteStage === 'nibble') {
    candidates.push({ id: 'nibble-wait', text: 'Nibbles are interest, not the bite yet. Keep the lure moving slowly.' });
  } else if (input.phase === 'present') {
    candidates.push({ id: 'present-retrieve', text: 'Hold Reel to retrieve. Twitch gives the lure a quick dart.' });
  } else if (input.under) {
    candidates.push({ id: 'under-surface', text: 'Look under shows the fish. Tap Surface when you are ready to cast again.' });
  } else if (input.phase === 'landed') {
    candidates.push({ id: 'landed-journal', text: 'Your catch is in the Journal. Tap Keep fishing to cast again.' });
  } else if (input.nearTalk) {
    candidates.push({ id: 'talk-nearby', text: 'Someone is nearby. Tap Talk to hear the local word.' });
  } else if (input.nearKayak && input.mode === 'foot') {
    candidates.push({ id: 'kayak-nearby', text: 'The kayak is here. Tap Kayak to get in, then paddle with the stick.' });
  } else if (input.mode === 'kayak') {
    candidates.push({ id: 'kayak-paddle', text: 'Stick left and right turns the kayak. Push forward to paddle.' });
  } else if (input.phase === 'roam') {
    candidates.push({ id: 'move-look', text: 'Stick moves. Drag the water to look around. Hold Cast when you are ready.' });
    if (input.journalCount > 0 || input.discoveredPlaces > 1) {
      candidates.push({ id: 'places-journal', text: 'Places travels around Townsville. Journal keeps catches, notes and best fish.' });
    }
  }
  return candidates.find((hint) => !seen.has(hint.id)) ?? null;
}

export function tensionLabel(ratio: number): string {
  if (ratio >= 0.92) return 'Near breaking — ease off';
  if (ratio >= 0.72) return 'Heavy load';
  if (ratio >= 0.42) return 'Fish pulling';
  return 'Safe to wind';
}
