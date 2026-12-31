import type { SkyPlace } from "../../data/sky/skyPlaces";
import type { NightTimes, ObjectNight } from "../../engine/sky/skyEvents";

/** Words and numbers for the night-sky panels. Times use the place's own clock (UTC where it has none). */

const AU_KM = 149_597_870.7;
const COMPASS_16 = ["N", "NNE", "NE", "ENE", "E", "ESE", "SE", "SSE", "S", "SSW", "SW", "WSW", "W", "WNW", "NW", "NNW"];

const formatters = new Map<string, Intl.DateTimeFormat>();
function formatter(timeZone: string, options: Intl.DateTimeFormatOptions, key: string): Intl.DateTimeFormat {
  const id = `${timeZone}|${key}`;
  let format = formatters.get(id);
  if (!format) {
    format = new Intl.DateTimeFormat("en-GB", { timeZone, ...options });
    formatters.set(id, format);
  }
  return format;
}

export const zoneOf = (place: Pick<SkyPlace, "timeZone">) => place.timeZone ?? "UTC";

/** "21:40" on the place's clock. */
export function clockTime(utcMs: number, timeZone: string): string {
  return formatter(timeZone, { hour: "2-digit", minute: "2-digit", hourCycle: "h23" }, "hm").format(new Date(utcMs));
}

/** "Tue 29 Dec" on the place's clock. */
export function calendarDay(utcMs: number, timeZone: string): string {
  return formatter(timeZone, { weekday: "short", day: "numeric", month: "short" }, "day").format(new Date(utcMs));
}

/** "GMT+5:30"-style name of the zone's offset at that moment, or "UTC". */
export function zoneName(utcMs: number, timeZone: string): string {
  if (timeZone === "UTC") return "UTC";
  const part = formatter(timeZone, { timeZoneName: "shortOffset" }, "zone").formatToParts(new Date(utcMs)).find((item) => item.type === "timeZoneName");
  return part?.value ?? timeZone;
}

/** Typographic minus for negative numbers. */
export function signed(value: number, digits = 1): string {
  const text = Math.abs(value).toFixed(digits);
  return value < 0 && Number(text) !== 0 ? `−${text}` : text;
}

export function compassPoint(azimuthDeg: number): string {
  return COMPASS_16[Math.round((((azimuthDeg % 360) + 360) % 360) / 22.5) % 16];
}

/** "34° up in the SW" or "12° below the horizon (NE)". */
export function whereInSky(altitudeDeg: number, azimuthDeg: number): string {
  const point = compassPoint(azimuthDeg);
  if (altitudeDeg >= 0) return `${Math.round(altitudeDeg)}° up in the ${point}`;
  return `${Math.round(-altitudeDeg)}° below the horizon (${point})`;
}

/** A distance for a Solar System body: kilometres for the Moon, astronomical units beyond. */
export function bodyDistance(id: string, distanceKm: number): string {
  if (id === "moon") return `${Math.round(distanceKm).toLocaleString("en-GB")} km`;
  const au = distanceKm / AU_KM;
  const lightMinutes = distanceKm / 299_792.458 / 60;
  return `${au.toFixed(au < 10 ? 3 : 2)} au · light takes ${lightMinutes < 90 ? `${lightMinutes.toFixed(1)} min` : `${(lightMinutes / 60).toFixed(1)} h`}`;
}

export function lightYears(distanceLy: number | null): string {
  if (distanceLy === null) return "distance not measured";
  if (distanceLy < 100) return `${distanceLy.toFixed(1)} light years`;
  return `${Math.round(distanceLy).toLocaleString("en-GB")} light years`;
}

/** Times of the night's turning points that exist, in order, for a timetable. */
export function nightRows(night: NightTimes, timeZone: string): { label: string; time: string }[] {
  const rows: [string, number | null][] = [
    ["Sunset", night.sunset], ["Dark", night.astronomicalDusk], ["Dark ends", night.astronomicalDawn], ["Sunrise", night.sunrise],
  ];
  return rows.filter((row): row is [string, number] => row[1] !== null).map(([label, time]) => ({ label, time: clockTime(time, timeZone) }));
}

/** One line on how dark the night gets. */
export function nightSummary(night: NightTimes): string {
  switch (night.kind) {
    case "dark": return "The sky gets fully dark tonight.";
    case "twilight": return `The Sun gets only ${Math.round(-night.lowestSunDeg)}° below the horizon: twilight lasts all night.`;
    case "midnight-sun": return "Midnight Sun: the Sun does not set tonight.";
    case "polar-night": return "Polar night: the Sun does not rise.";
  }
}

/** "Rises 19:42 · highest 01:10 (54°) · sets 06:38", or "Up all night", "Not up tonight". */
export function objectTimes(timing: ObjectNight, timeZone: string): string {
  if (timing.neverUp) return "Does not rise tonight";
  const highest = `highest ${clockTime(timing.highestMs, timeZone)} (${Math.round(timing.highestDeg)}°)`;
  if (timing.alwaysUp) return `Up all day and night · ${highest}`;
  const parts: string[] = [];
  if (timing.rise !== null) parts.push(`rises ${clockTime(timing.rise, timeZone)}`);
  if (timing.highestDeg > 0) parts.push(highest);
  if (timing.set !== null) parts.push(`sets ${clockTime(timing.set, timeZone)}`);
  const text = parts.join(" · ");
  return text.charAt(0).toUpperCase() + text.slice(1);
}

/** When an object is well placed in a dark-enough sky tonight. */
export function viewingWindow(timing: ObjectNight, timeZone: string): string {
  if (timing.visibleFrom === null || timing.visibleUntil === null) return "Not well placed in a dark sky tonight";
  return `Best seen ${clockTime(timing.visibleFrom, timeZone)}–${clockTime(timing.visibleUntil, timeZone)}`;
}

/** "Real time", "1 min/s", "Paused". */
export function rateLabel(rate: number): string {
  if (rate === 0) return "Paused";
  if (rate === 1) return "Real time";
  if (rate < 3600) return `${rate / 60} min/s`;
  return `${rate / 3600} h/s`;
}
