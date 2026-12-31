/**
 * One music player for the explorer. It starts on the reader's first interaction when music is on
 * (browsers allow sound only after one), toggles from the top bar or the M key, and follows the
 * volume setting. Calls that start sound run inside the input event, which some browsers (Safari)
 * require.
 */
import { MusicTrack, musicSupported } from "../../audio/MusicTrack";
import { useAudioStore } from "../../stores/audioStore";

let music: MusicTrack | null = null;

const TOGGLE_SELECTOR = ".music-toggle";

function isEditable(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  return target.isContentEditable || ["INPUT", "TEXTAREA", "SELECT"].includes(target.tagName);
}

function isMusicShortcut(event: KeyboardEvent): boolean {
  return (event.key === "m" || event.key === "M") && !event.ctrlKey && !event.metaKey && !event.altKey && !isEditable(event.target);
}

/** Turns the music on or off (on also means "start now" when it was waiting for a first interaction). */
export function toggleMusic(): void {
  const { musicEnabled, musicPlaying, setMusicEnabled } = useAudioStore.getState();
  if (musicEnabled && musicPlaying) {
    setMusicEnabled(false);
    music?.stop();
    return;
  }
  setMusicEnabled(true);
  music?.start();
}

/** Creates the player and its listeners; returns the teardown. */
export function attachAmbientMusic(): () => void {
  if (!musicSupported() || music) return () => undefined;
  const player = new MusicTrack((playing) => useAudioStore.getState().setMusicPlaying(playing), useAudioStore.getState().musicVolume);
  music = player;
  const unsubscribe = useAudioStore.subscribe((state, previous) => {
    if (state.musicVolume !== previous.musicVolume) player.setVolume(state.musicVolume);
  });

  const firstInteraction = (event: Event) => {
    // The toggle and the M key decide for themselves.
    if (event.target instanceof Element && event.target.closest(TOGGLE_SELECTOR)) return;
    if (event instanceof KeyboardEvent && isMusicShortcut(event)) return;
    window.removeEventListener("pointerdown", firstInteraction, true);
    window.removeEventListener("keydown", firstInteraction, true);
    if (useAudioStore.getState().musicEnabled) player.start();
  };
  const shortcut = (event: KeyboardEvent) => {
    if (!isMusicShortcut(event) || event.repeat) return;
    event.preventDefault();
    toggleMusic();
  };
  window.addEventListener("pointerdown", firstInteraction, true);
  window.addEventListener("keydown", firstInteraction, true);
  window.addEventListener("keydown", shortcut);

  return () => {
    window.removeEventListener("pointerdown", firstInteraction, true);
    window.removeEventListener("keydown", firstInteraction, true);
    window.removeEventListener("keydown", shortcut);
    unsubscribe();
    player.dispose();
    if (music === player) music = null;
  };
}
