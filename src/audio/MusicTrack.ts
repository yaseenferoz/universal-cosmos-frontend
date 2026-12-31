/**
 * The explorer's background music: "Cosmic Navigation" by Synth-thetic (public domain, CC0;
 * https://opengameart.org/content/cosmic-navigation), prepared by scripts/prepare-music.mjs as an
 * AAC file that holds the author's seamless loop with real audio on both sides of it. It is
 * decoded once and looped sample-exactly from MUSIC_LOOP_START, so the loop has no gap whatever
 * the decoder does with AAC's start-up delay. Quiet by default. Browsers allow sound only after a
 * user gesture: call start() from one. Suspends while the page is hidden.
 */
export const MUSIC_URL = "/audio/cosmic-navigation.m4a";
export const MUSIC_CREDIT = "“Cosmic Navigation” by Synth-thetic · public domain (CC0)";
/** The file's sample rate, the loop's length in samples, and the first sample of the loop played. */
export const MUSIC_SAMPLE_RATE = 48_000;
export const MUSIC_LOOP_SAMPLES = 7_372_800;
export const MUSIC_LOOP_START = 6080;
/** Default volume (0–1): quiet, under reading and thinking. */
export const DEFAULT_MUSIC_VOLUME = 0.5;

const FADE_IN_S = 8;
const FADE_OUT_S = 1.6;
const VOLUME_GLIDE_S = 0.15;
/** Gain at full volume. The file's level is about −19 dBFS RMS, so full volume plays at about −23 dBFS and the default at about −35 dBFS. */
const MAX_GAIN = 0.6;

type AudioContextConstructor = typeof AudioContext;

function audioContextClass(): AudioContextConstructor | null {
  if (typeof window === "undefined") return null;
  const legacy = (window as Window & { webkitAudioContext?: AudioContextConstructor }).webkitAudioContext;
  return window.AudioContext ?? legacy ?? null;
}

export function musicSupported(): boolean {
  return audioContextClass() !== null;
}

/** Output gain for a volume setting (0–1); squared, so the slider feels even to the ear. */
export function musicGain(volume: number): number {
  const v = Math.min(1, Math.max(0, Number.isFinite(volume) ? volume : DEFAULT_MUSIC_VOLUME));
  return MAX_GAIN * v * v;
}

/**
 * Loop points (seconds) in the decoded music, or null if the decoded audio is too short to hold
 * the loop. The stored stream repeats itself every MUSIC_LOOP_SAMPLES, so any window that length
 * inside it loops seamlessly; this one starts past the decoder's start-up delay.
 */
export function musicLoop(durationS: number): { start: number; end: number } | null {
  const start = MUSIC_LOOP_START / MUSIC_SAMPLE_RATE;
  const end = start + MUSIC_LOOP_SAMPLES / MUSIC_SAMPLE_RATE;
  return durationS + 1e-6 >= end ? { start, end } : null;
}

export class MusicTrack {
  private context: AudioContext | null = null;
  private output: GainNode | null = null;
  private source: AudioBufferSourceNode | null = null;
  private loading: Promise<AudioBuffer | null> | null = null;
  private readonly abort = new AbortController();
  private playing = false;
  private disposed = false;

  constructor(
    private readonly onPlayingChange: (playing: boolean) => void,
    private volume = DEFAULT_MUSIC_VOLUME,
  ) {
    document.addEventListener("visibilitychange", this.visibilityChanged);
  }

  /** Starts or resumes, fading in; must be called from a user gesture the first time. */
  start(): void {
    if (this.disposed || this.playing) return;
    const context = this.context ?? this.createContext();
    if (!context || !this.output) return;
    // Resume inside the gesture (Safari requires it), even before the music has loaded.
    void context.resume();
    this.setPlaying(true);
    void this.load().then((buffer) => {
      if (!buffer) {
        this.setPlaying(false);
        return;
      }
      if (!this.playing || this.disposed || !this.output) return;
      if (!this.source) {
        const loop = musicLoop(buffer.duration);
        if (!loop) {
          this.setPlaying(false);
          return;
        }
        const source = context.createBufferSource();
        source.buffer = buffer;
        source.loop = true;
        source.loopStart = loop.start;
        source.loopEnd = loop.end;
        source.connect(this.output);
        source.start(0, loop.start);
        this.source = source;
      }
      this.ramp(musicGain(this.volume), FADE_IN_S);
    });
  }

  /** Fades out and suspends the audio clock; start() continues where it stopped. */
  stop(): void {
    if (!this.playing || !this.context) return;
    const context = this.context;
    this.ramp(0, FADE_OUT_S);
    this.setPlaying(false);
    setTimeout(() => {
      if (!this.playing && !this.disposed && context.state === "running") void context.suspend();
    }, FADE_OUT_S * 1000 + 100);
  }

  setVolume(volume: number): void {
    this.volume = volume;
    if (this.playing && this.source) this.ramp(musicGain(volume), VOLUME_GLIDE_S);
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.abort.abort();
    document.removeEventListener("visibilitychange", this.visibilityChanged);
    try {
      this.source?.stop();
    } catch {
      // Never started.
    }
    this.source?.disconnect();
    this.source = null;
    void this.context?.close();
    this.context = null;
    this.output = null;
    this.setPlaying(false);
  }

  private createContext(): AudioContext | null {
    const Context = audioContextClass();
    if (!Context) return null;
    const context = new Context();
    const output = context.createGain();
    output.gain.value = 0;
    output.connect(context.destination);
    this.context = context;
    this.output = output;
    return context;
  }

  /** Fetches and decodes the music once (about 2.5 MB); null if it cannot be loaded. */
  private load(): Promise<AudioBuffer | null> {
    const context = this.context;
    if (!context) return Promise.resolve(null);
    this.loading ??= fetch(MUSIC_URL, { signal: this.abort.signal })
      .then((response) => {
        if (!response.ok) throw new Error(`Music request failed: ${response.status}`);
        return response.arrayBuffer();
      })
      .then((bytes) => context.decodeAudioData(bytes))
      .catch(() => {
        // Allow a later attempt (for example after the network returns).
        this.loading = null;
        return null;
      });
    return this.loading;
  }

  private ramp(target: number, seconds: number): void {
    if (!this.context || !this.output) return;
    const gain = this.output.gain, now = this.context.currentTime;
    gain.cancelScheduledValues(now);
    gain.setValueAtTime(gain.value, now);
    gain.linearRampToValueAtTime(target, now + seconds);
  }

  private setPlaying(playing: boolean): void {
    if (this.playing === playing) return;
    this.playing = playing;
    this.onPlayingChange(playing);
  }

  private readonly visibilityChanged = (): void => {
    if (!this.context || !this.playing) return;
    if (document.visibilityState === "hidden") void this.context.suspend();
    else void this.context.resume();
  };
}
