import { create } from "zustand";
import { DEFAULT_MUSIC_VOLUME } from "../audio/MusicTrack";

/**
 * Ambient music state. `musicEnabled` is the reader's choice, remembered between visits;
 * `musicPlaying` is whether sound is actually coming out, which also waits for the first
 * interaction (browsers allow sound only after one). `musicVolume` (0–1) is also remembered. The
 * music itself is features/audio/ambientMusicController.ts.
 */
export const MUSIC_PREFERENCE_KEY = "universal-cosmos:music";
export const MUSIC_VOLUME_KEY = "universal-cosmos:music-volume";

interface PreferenceStorage {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

function storage(): PreferenceStorage | null {
  try {
    return typeof localStorage === "undefined" ? null : localStorage;
  } catch {
    return null; // Storage can be blocked (privacy settings); the choice then lasts the visit.
  }
}

/** On unless the reader turned it off before. */
export function storedMusicPreference(store: PreferenceStorage | null = storage()): boolean {
  try {
    return store?.getItem(MUSIC_PREFERENCE_KEY) !== "off";
  } catch {
    return true;
  }
}

/** The remembered volume (0–1), or the quiet default. */
export function storedMusicVolume(store: PreferenceStorage | null = storage()): number {
  try {
    const value = Number(store?.getItem(MUSIC_VOLUME_KEY) ?? Number.NaN);
    return Number.isFinite(value) && value >= 0 && value <= 1 ? value : DEFAULT_MUSIC_VOLUME;
  } catch {
    return DEFAULT_MUSIC_VOLUME;
  }
}

interface AudioState {
  musicEnabled: boolean;
  musicPlaying: boolean;
  musicVolume: number;
  setMusicEnabled: (enabled: boolean) => void;
  setMusicPlaying: (playing: boolean) => void;
  setMusicVolume: (volume: number) => void;
}

export const useAudioStore = create<AudioState>((set) => ({
  musicEnabled: storedMusicPreference(),
  musicPlaying: false,
  musicVolume: storedMusicVolume(),
  setMusicEnabled: (musicEnabled) => {
    try {
      storage()?.setItem(MUSIC_PREFERENCE_KEY, musicEnabled ? "on" : "off");
    } catch {
      // Not remembered, still applied.
    }
    set({ musicEnabled });
  },
  setMusicPlaying: (musicPlaying) => set({ musicPlaying }),
  setMusicVolume: (volume) => {
    const musicVolume = Math.min(1, Math.max(0, volume));
    try {
      storage()?.setItem(MUSIC_VOLUME_KEY, String(musicVolume));
    } catch {
      // Not remembered, still applied.
    }
    set({ musicVolume });
  },
}));
