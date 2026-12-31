import type { ContactTime, EclipsePhase, ObserverReport } from "../../engine/eclipse/observerReport";

const COMPASS = ["N", "NNE", "NE", "ENE", "E", "ESE", "SE", "SSE", "S", "SSW", "SW", "WSW", "W", "WNW", "NW", "NNW"] as const;

/** UTC clock time, "10:02:07" or "10:02". */
export function utcClock(utcMs: number, seconds = true): string {
  const date = new Date(utcMs);
  const pad = (value: number) => String(value).padStart(2, "0");
  const base = `${pad(date.getUTCHours())}:${pad(date.getUTCMinutes())}`;
  return seconds ? `${base}:${pad(date.getUTCSeconds())}` : base;
}

/** "6 min 20 s", "48 s", "1 h 12 min". */
export function durationText(seconds: number): string {
  const total = Math.max(0, Math.round(seconds));
  if (total < 60) return `${total} s`;
  if (total < 3600) {
    const minutes = Math.floor(total / 60);
    const rest = total % 60;
    return rest ? `${minutes} min ${rest} s` : `${minutes} min`;
  }
  const hours = Math.floor(total / 3600);
  const minutes = Math.round((total % 3600) / 60);
  return minutes ? `${hours} h ${minutes} min` : `${hours} h`;
}

/** A 16-point compass bearing for an azimuth in degrees from north through east. */
export function compassPoint(azimuthDeg: number): string {
  const index = Math.round((((azimuthDeg % 360) + 360) % 360) / 22.5) % 16;
  return COMPASS[index];
}

/** A contact time with a note when the Sun is below the horizon then. */
export function contactText(contact: ContactTime | null, seconds = false): string {
  if (!contact) return "—";
  return `${utcClock(contact.utcMs, seconds)}${contact.sunAltitudeDeg < 0 ? " (Sun down)" : ""}`;
}

/** One line on what the place sees at the model's current time. */
export function phaseText(report: ObserverReport, phase: EclipsePhase, utcMs: number, obscuration: number): string {
  const c = report.circumstances;
  if (report.kind === "none" || !c) return "The Moon's shadow misses this place.";
  if (report.kind === "set") return "Here the eclipse happens while the Sun is below the horizon.";
  if (phase === "before" && c.partialStartMs !== null) return `Partial eclipse begins in ${durationText((c.partialStartMs - utcMs) / 1000)}.`;
  if (phase === "after") return "The eclipse here has ended.";
  if (phase === "total" && c.totalEndMs !== null) return `Totality: ${durationText((c.totalEndMs - utcMs) / 1000)} left.`;
  const covered = `${(obscuration * 100).toFixed(obscuration > 0.99 ? 1 : 0)}% of the Sun covered`;
  if (c.totalStartMs !== null && report.kind === "total" && utcMs < c.totalStartMs)
    return `Partial: ${covered}; totality in ${durationText((c.totalStartMs - utcMs) / 1000)}.`;
  return `Partial: ${covered}.`;
}

/** How far the real date is from the eclipse at this place, e.g. "216 days from today". */
export function countdownText(nowMs: number, eventMs: number): string {
  const days = Math.round((eventMs - nowMs) / 86_400_000);
  if (Math.abs(eventMs - nowMs) < 86_400_000) return eventMs >= nowMs ? "Today" : "Earlier today";
  if (days > 0) return `${days} day${days === 1 ? "" : "s"} from today`;
  return `${-days} day${days === -1 ? "" : "s"} ago`;
}
