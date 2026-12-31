import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { storedMusicVolume } from "../stores/audioStore";
import { DEFAULT_MUSIC_VOLUME, MUSIC_LOOP_SAMPLES, MUSIC_LOOP_START, MUSIC_SAMPLE_RATE, MUSIC_URL, musicGain, musicLoop } from "./MusicTrack";

/** Timescale and duration from the file's media header (mdhd). */
function mediaHeader(bytes: Uint8Array): { timescale: number; duration: number } {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  for (let i = 4; i < bytes.length - 24; i++) {
    if (bytes[i] === 0x6d && bytes[i + 1] === 0x64 && bytes[i + 2] === 0x68 && bytes[i + 3] === 0x64) {
      return { timescale: view.getUint32(i + 16), duration: view.getUint32(i + 20) };
    }
  }
  throw new Error("no mdhd box");
}

describe("background music", () => {
  it("loops the author's loop length from past the decoder delay", () => {
    const loop = musicLoop(7_383_040 / MUSIC_SAMPLE_RATE);
    expect(loop?.start).toBeCloseTo(MUSIC_LOOP_START / MUSIC_SAMPLE_RATE, 9);
    expect((loop?.end ?? 0) - (loop?.start ?? 0)).toBeCloseTo(153.6, 9);
    // Whole samples at 44.1 kHz too, the other common output rate.
    expect((MUSIC_LOOP_START * 44_100) % MUSIC_SAMPLE_RATE).toBe(0);
    expect((MUSIC_LOOP_SAMPLES * 44_100) % MUSIC_SAMPLE_RATE).toBe(0);
    expect(musicLoop(153)).toBeNull();
  });

  it("ships a file that holds the whole loop with room for a decoder's delay", () => {
    const bytes = readFileSync(`public${MUSIC_URL}`);
    const { timescale, duration } = mediaHeader(bytes);
    expect(timescale).toBe(MUSIC_SAMPLE_RATE);
    expect(duration).toBeGreaterThanOrEqual(MUSIC_LOOP_START + MUSIC_LOOP_SAMPLES + 4096);
    expect(bytes.length).toBeLessThan(3_000_000);
  });

  it("is quiet by default and silent at zero", () => {
    expect(musicGain(0)).toBe(0);
    expect(musicGain(DEFAULT_MUSIC_VOLUME)).toBeCloseTo(0.15, 6);
    expect(musicGain(1)).toBeCloseTo(0.6, 6);
    expect(musicGain(2)).toBe(musicGain(1));
    expect(musicGain(Number.NaN)).toBe(musicGain(DEFAULT_MUSIC_VOLUME));
  });

  it("remembers a valid volume and falls back to the default", () => {
    const store = (value: string | null) => ({ getItem: () => value, setItem: () => undefined });
    expect(storedMusicVolume(store("0.3"))).toBe(0.3);
    expect(storedMusicVolume(store(null))).toBe(DEFAULT_MUSIC_VOLUME);
    expect(storedMusicVolume(store("loud"))).toBe(DEFAULT_MUSIC_VOLUME);
    expect(storedMusicVolume(store("4"))).toBe(DEFAULT_MUSIC_VOLUME);
  });
});
