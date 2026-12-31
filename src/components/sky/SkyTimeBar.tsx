import { useEffect, useState } from "react";
import { ChevronsLeft, ChevronsRight, Minus, Pause, Play, Plus } from "lucide-react";
import type { NightTimes } from "../../engine/sky/skyEvents";
import { calendarDay, clockTime, rateLabel } from "./skyText";

const SKY_RATES: readonly number[] = [1, 60, 600, 3600];
const HOUR = 3_600_000;

interface Props {
  utcMs: number;
  live: boolean;
  rate: number;
  night: NightTimes;
  timeZone: string;
  onNow: () => void;
  onTonight: () => void;
  onTime: (utcMs: number) => void;
  onRate: (rate: number) => void;
  onZoom: (factor: number) => void;
}

/** Share of the night window (noon to noon) at an instant, as a CSS percentage. */
const percent = (night: NightTimes, utcMs: number | null, fallback: number) =>
  `${(((utcMs ?? fallback) - night.startMs) / (night.endMs - night.startMs)) * 100}%`;

/** The track's colour bands: day, twilight and dark, from the night's computed times. */
function trackBands(night: NightTimes): string {
  const mid = night.midnightMs;
  const day = "rgba(150, 205, 255, 0.34)", dusk = "rgba(98, 120, 196, 0.42)", dark = "rgba(10, 16, 34, 0.95)";
  if (night.kind === "midnight-sun") return day;
  const dimStart = percent(night, night.sunset, mid), dimEnd = percent(night, night.sunrise, mid);
  const darkStart = percent(night, night.astronomicalDusk ?? night.nauticalDusk ?? night.civilDusk, mid);
  const darkEnd = percent(night, night.astronomicalDawn ?? night.nauticalDawn ?? night.civilDawn, mid);
  if (night.kind === "polar-night" && night.sunset === null) return `linear-gradient(90deg, ${dusk}, ${dark} ${darkStart}, ${dark} ${darkEnd}, ${dusk})`;
  return `linear-gradient(90deg, ${day} ${dimStart}, ${dusk} ${dimStart}, ${dark} ${darkStart}, ${dark} ${darkEnd}, ${dusk} ${dimEnd}, ${day} ${dimEnd})`;
}

/** Clock controls for the sky: now, tonight, an hour either way, play at a speed, and a noon-to-noon scrubber. */
export function SkyTimeBar({ utcMs, live, rate, night, timeZone, onNow, onTonight, onTime, onRate, onZoom }: Props) {
  const playing = rate > 0;
  const [lastRate, setLastRate] = useState(1);
  useEffect(() => {
    if (rate > 0) setLastRate(rate);
  }, [rate]);
  const value = Math.min(night.endMs, Math.max(night.startMs, utcMs));
  return (
    <div className="sky-timebar glass" role="group" aria-label="Sky time">
      <div className="sky-time-row">
        <button type="button" className={`sky-chip${live ? " is-on" : ""}`} aria-pressed={live} onClick={onNow}>Now</button>
        <button type="button" className="sky-chip" onClick={onTonight}>Tonight</button>
        <span className="sky-time-steps">
          <button type="button" className="icon-button small sky-step" aria-label="One hour earlier" title="One hour earlier" onClick={() => onTime(utcMs - HOUR)}><ChevronsLeft size={15} /></button>
          <button type="button" className="icon-button small sky-play" aria-label={playing ? "Pause the sky" : "Run the sky"} title={playing ? "Pause" : "Run"}
            onClick={() => onRate(playing ? 0 : lastRate)}>
            {playing ? <Pause size={15} /> : <Play size={15} />}
          </button>
          <button type="button" className="icon-button small sky-step" aria-label="One hour later" title="One hour later" onClick={() => onTime(utcMs + HOUR)}><ChevronsRight size={15} /></button>
        </span>
        <label className="sky-rate">
          <span className="sr-only">Speed</span>
          <select value={playing ? rate : lastRate} onChange={(event) => onRate(Number(event.target.value))} aria-label="Speed">
            {SKY_RATES.map((option) => <option key={option} value={option}>{rateLabel(option)}</option>)}
          </select>
        </label>
        <span className="sky-zoom">
          <button type="button" className="icon-button small" aria-label="Zoom out" title="Zoom out (−)" onClick={() => onZoom(1.35)}><Minus size={15} /></button>
          <button type="button" className="icon-button small" aria-label="Zoom in" title="Zoom in (+)" onClick={() => onZoom(1 / 1.35)}><Plus size={15} /></button>
        </span>
      </div>
      <div className="sky-scrub">
        <time className="sky-scrub-edge" dateTime={new Date(night.startMs).toISOString()}>{calendarDay(night.startMs, timeZone)}</time>
        <input
          type="range" min={night.startMs} max={night.endMs} step={60_000} value={value}
          style={{ ["--sky-track" as string]: trackBands(night) }}
          aria-label="Time of night"
          aria-valuetext={`${clockTime(value, timeZone)}, ${calendarDay(value, timeZone)}`}
          onChange={(event) => onTime(Number(event.target.value))}
        />
        <time className="sky-scrub-edge" dateTime={new Date(night.endMs).toISOString()}>{calendarDay(night.endMs, timeZone)}</time>
      </div>
    </div>
  );
}
