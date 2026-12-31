import { MUSIC_CREDIT, musicSupported } from "../../audio/MusicTrack";
import { toggleMusic } from "../../features/audio/ambientMusicController";
import { useAudioStore } from "../../stores/audioStore";

/** Top-bar music switch: live bars while it plays, still bars when off. */
export function MusicToggle() {
  const enabled = useAudioStore((s) => s.musicEnabled);
  const playing = useAudioStore((s) => s.musicPlaying);
  if (!musicSupported()) return null;
  const state = playing ? "is-playing" : enabled ? "is-waiting" : "is-off";
  const status = playing ? "Ambient music on (M)" : enabled ? "Ambient music: starts when you interact (M)" : "Ambient music off (M)";
  return (
    <button
      className={`icon-button music-toggle ${state}`}
      aria-label="Ambient music"
      aria-pressed={playing}
      title={`${status}\n${MUSIC_CREDIT}`}
      onClick={toggleMusic}
    >
      <span className="music-bars" aria-hidden="true">
        <i /><i /><i /><i /><i />
      </span>
    </button>
  );
}
