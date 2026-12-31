// Prepare public/audio/cosmic-navigation.m4a, the explorer's background music, from
// "Cosmic Navigation" by Synth-thetic (CC0, https://opengameart.org/content/cosmic-navigation),
// using the author's seamless-loop file cosmic_navigation_loop.flac (24-bit, 48 kHz, stereo).
//
// The FLAC is decoded and re-encoded as AAC-LC (128 kbit/s) by Chrome's WebCodecs encoder, and
// written to an M4A file by the small muxer below; nothing else is changed but the level (peak
// -1.5 dBFS). AAC adds encoder delay (silence before the music) and padding, so the loop is stored
// with real audio on both sides of it: the last 2048 samples of the loop, the loop, then its first
// 8192 samples. That stream repeats itself exactly every loop length, so any loop-length window
// inside it loops seamlessly. The player (src/audio/MusicTrack.ts) loops the window starting at
// sample 6080 (MUSIC_LOOP_START), which is past the delay of AAC decoders (about 2,000 samples)
// whether or not they trim it, and ends before the stored audio runs out.
//
// One-off tools (not project dependencies): Google Chrome and playwright-core.
//   node prepare-music.mjs <cosmic_navigation_loop.flac> public/audio/cosmic-navigation.m4a
// Set PLAYWRIGHT_CORE to the folder containing node_modules/playwright-core if it is not resolvable.

// Web Audio and WebCodecs, used by the functions that run in the browser page (page.evaluate).
/* global OfflineAudioContext, AudioEncoder, AudioData */
import { createHash } from "node:crypto";
import { createRequire } from "node:module";
import { readFileSync, writeFileSync } from "node:fs";

const SOURCE_SHA256 = "99c2856544539ca3965872d8f8579e96540c287353d27b7b0f51a529d59b9034";
const SAMPLE_RATE = 48000;
const BITRATE = 128000;
const LEAD = 2048;
const TAIL = 8192;
/** First sample of the loop the player uses (src/audio/MusicTrack.ts); a multiple of 160, so whole at 44.1 kHz too. */
const LOOP_START = 6080;
/** Peak level written (dBFS), leaving room for the codec's overshoot. */
const PEAK_DB = -1.5;
const CHROME = process.env.CHROME ?? "C:/Program Files/Google/Chrome/Application/chrome.exe";

const [input, output] = process.argv.slice(2);
if (!input || !output) throw new Error("usage: node prepare-music.mjs <loop.flac> <out.m4a>");
const source = readFileSync(input);
const sha = (bytes) => createHash("sha256").update(bytes).digest("hex");
if (sha(source) !== SOURCE_SHA256) throw new Error(`unexpected source hash ${sha(source)}`);

const require = createRequire(process.env.PLAYWRIGHT_CORE ?? import.meta.url);
const { chromium } = require("playwright-core");
const browser = await chromium.launch({ executablePath: CHROME });
const page = await browser.newPage();
const files = new Map([["/source.flac", { type: "audio/flac", body: source }]]);
await page.route("https://local.test/**", (route) => {
  const file = files.get(new URL(route.request().url()).pathname);
  return route.fulfill(file ? { status: 200, contentType: file.type, body: file.body } : { status: 200, contentType: "text/html", body: "<!doctype html><title>music</title>" });
});
// WebCodecs needs a secure context.
await page.goto("https://local.test/");

const encoded = await page.evaluate(async ({ sampleRate, bitrate, lead, tail, peakDb }) => {
  const bytes = await (await fetch("/source.flac")).arrayBuffer();
  const audio = await new OfflineAudioContext(2, 1, sampleRate).decodeAudioData(bytes);
  if (audio.sampleRate !== sampleRate || audio.numberOfChannels !== 2) throw new Error("unexpected source format");
  const loop = audio.length;
  const channels = [audio.getChannelData(0), audio.getChannelData(1)];
  let peak = 0, power = 0;
  for (const data of channels) for (let i = 0; i < loop; i++) { peak = Math.max(peak, Math.abs(data[i])); power += data[i] * data[i]; }
  const gain = 10 ** (peakDb / 20) / peak;
  const total = lead + loop + tail;
  const planar = new Float32Array(total * 2);
  for (let c = 0; c < 2; c++) {
    const data = channels[c], out = planar.subarray(c * total, (c + 1) * total);
    for (let i = 0; i < total; i++) out[i] = data[(i - lead + loop) % loop] * gain;
  }
  const frames = [];
  let description = null;
  const encoder = new AudioEncoder({
    output: (chunk, metadata) => {
      const data = new Uint8Array(chunk.byteLength);
      chunk.copyTo(data);
      frames.push({ timestamp: chunk.timestamp, duration: chunk.duration, data: btoa(String.fromCharCode(...data)) });
      if (metadata?.decoderConfig?.description) description = btoa(String.fromCharCode(...new Uint8Array(metadata.decoderConfig.description)));
    },
    error: (error) => { throw error; },
  });
  encoder.configure({ codec: "mp4a.40.2", sampleRate, numberOfChannels: 2, bitrate, aac: { format: "aac" } });
  const block = 4800;
  for (let start = 0; start < total; start += block) {
    const count = Math.min(block, total - start);
    const data = new Float32Array(count * 2);
    data.set(planar.subarray(start, start + count), 0);
    data.set(planar.subarray(total + start, total + start + count), count);
    encoder.encode(new AudioData({ format: "f32-planar", sampleRate, numberOfFrames: count, numberOfChannels: 2, timestamp: Math.round((start / sampleRate) * 1e6), data }));
  }
  await encoder.flush();
  encoder.close();
  return { loop, total, gain, sourcePeak: peak, sourceRmsDb: 10 * Math.log10(power / (2 * loop)), frames, description };
}, { sampleRate: SAMPLE_RATE, bitrate: BITRATE, lead: LEAD, tail: TAIL, peakDb: PEAK_DB });

// ---- M4A (ISO BMFF) muxer: one AAC track, one chunk. ----
const u8 = (...values) => Uint8Array.from(values);
const u16 = (value) => u8(value >> 8 & 255, value & 255);
const u32 = (value) => u8(value >>> 24 & 255, value >>> 16 & 255, value >>> 8 & 255, value & 255);
const text = (value) => Uint8Array.from(value, (c) => c.charCodeAt(0));
const concat = (parts) => {
  const out = new Uint8Array(parts.reduce((sum, part) => sum + part.length, 0));
  let offset = 0;
  for (const part of parts) { out.set(part, offset); offset += part.length; }
  return out;
};
const box = (type, ...parts) => { const body = concat(parts); return concat([u32(body.length + 8), text(type), body]); };
const full = (type, version, flags, ...parts) => box(type, u8(version, flags >> 16 & 255, flags >> 8 & 255, flags & 255), ...parts);
const descriptor = (tag, ...parts) => { const body = concat(parts); return concat([u8(tag, 0x80, 0x80, 0x80, body.length), body]); };
const matrix = concat([u32(0x00010000), u32(0), u32(0), u32(0), u32(0x00010000), u32(0), u32(0), u32(0), u32(0x40000000)]);

const frames = encoded.frames.map((frame) => Buffer.from(frame.data, "base64"));
const config = Buffer.from(encoded.description, "base64");
const mediaSamples = frames.length * 1024;
const stored = encoded.total;
const payload = concat(frames);
const esds = full("esds", 0, 0, descriptor(0x03, u16(1), u8(0),
  descriptor(0x04, u8(0x40, 0x15), u8(0, 0x18, 0), u32(BITRATE), u32(BITRATE), descriptor(0x05, config)),
  descriptor(0x06, u8(0x02))));
const mp4a = box("mp4a", u8(0, 0, 0, 0, 0, 0), u16(1), u32(0), u32(0), u16(2), u16(16), u16(0), u16(0), u32(SAMPLE_RATE * 65536), esds);
const stbl = (chunkOffset) => box("stbl",
  full("stsd", 0, 0, u32(1), mp4a),
  full("stts", 0, 0, u32(1), u32(frames.length), u32(1024)),
  full("stsc", 0, 0, u32(1), u32(1), u32(frames.length), u32(1)),
  full("stsz", 0, 0, u32(0), u32(frames.length), ...frames.map((frame) => u32(frame.length))),
  full("stco", 0, 0, u32(1), u32(chunkOffset)));
const moov = (chunkOffset) => box("moov",
  full("mvhd", 0, 0, u32(0), u32(0), u32(SAMPLE_RATE), u32(stored), u32(0x00010000), u16(0x0100), u16(0), u32(0), u32(0), matrix, new Uint8Array(24), u32(2)),
  box("trak",
    full("tkhd", 0, 3, u32(0), u32(0), u32(1), u32(0), u32(stored), u32(0), u32(0), u16(0), u16(0), u16(0x0100), u16(0), matrix, u32(0), u32(0)),
    box("mdia",
      full("mdhd", 0, 0, u32(0), u32(0), u32(SAMPLE_RATE), u32(mediaSamples), u16(0x55c4), u16(0)),
      full("hdlr", 0, 0, u32(0), text("soun"), u32(0), u32(0), u32(0), text("SoundHandler\0")),
      box("minf",
        full("smhd", 0, 0, u16(0), u16(0)),
        box("dinf", full("dref", 0, 0, u32(1), full("url ", 0, 1))),
        stbl(chunkOffset)))));
const ftyp = box("ftyp", text("M4A "), u32(0), text("M4A "), text("mp42"), text("isom"));
const headerLength = ftyp.length + moov(0).length + 8;
const file = concat([ftyp, moov(headerLength), u32(payload.length + 8), text("mdat"), payload]);
writeFileSync(output, file);

// Decode the result as a browser would: measure the decoder's delay and the coding error against
// the source, and check that the loop the player uses is seamless.
files.set("/out.m4a", { type: "audio/mp4", body: Buffer.from(file) });
const check = await page.evaluate(async ({ sampleRate, lead, loop, gain, loopStart }) => {
  const reference = (await new OfflineAudioContext(2, 1, sampleRate).decodeAudioData(await (await fetch("/source.flac")).arrayBuffer())).getChannelData(0);
  const decoded = await new OfflineAudioContext(2, 1, sampleRate).decodeAudioData(await (await fetch("/out.m4a")).arrayBuffer());
  const data = decoded.getChannelData(0);
  const stream = (j) => reference[(j - lead + loop) % loop] * gain;
  let delay = 0, best = Infinity;
  for (let offset = 0; offset <= 4096; offset++) {
    let error = 0;
    for (let j = 200000; j < 204096; j++) { const d = data[j + offset] - stream(j); error += d * d; }
    if (error < best) { best = error; delay = offset; }
  }
  let signal = 0, noise = 0;
  for (let j = delay + 1024; j < decoded.length; j++) { const s = stream(j - delay); signal += s * s; const d = data[j] - s; noise += d * d; }
  let seam = 0, level = 0;
  for (let i = 0; i < 4096; i++) { const d = data[loopStart + loop + i] - data[loopStart + i]; seam += d * d; level += data[loopStart + i] ** 2; }
  return { decodedLength: decoded.length, decoderDelay: delay, snrDb: 10 * Math.log10(signal / noise), seamErrorDb: 10 * Math.log10(seam / level), loopEndFits: loopStart + loop <= decoded.length };
}, { sampleRate: SAMPLE_RATE, lead: LEAD, loop: encoded.loop, gain: encoded.gain, loopStart: LOOP_START });
await browser.close();

console.log(JSON.stringify({
  sourceSha256: SOURCE_SHA256, outputSha256: sha(file), outputBytes: file.length,
  loopSamples: encoded.loop, storedSamples: stored, lead: LEAD, tail: TAIL, frames: frames.length,
  sourcePeak: encoded.sourcePeak, sourceRmsDb: encoded.sourceRmsDb, gainApplied: encoded.gain,
  firstTimestamps: encoded.frames.slice(0, 3).map((frame) => frame.timestamp), audioSpecificConfig: config.toString("hex"),
  check,
}, null, 1));
