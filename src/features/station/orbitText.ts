/** Text for the station's orbit panel (kept free of engine imports so it stays in the main bundle). */

const UTC_FORMAT = new Intl.DateTimeFormat("en-GB", {
  timeZone: "UTC", day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit", second: "2-digit", hourCycle: "h23",
});
const UTC_DATE_FORMAT = new Intl.DateTimeFormat("en-GB", {
  timeZone: "UTC", day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit", hourCycle: "h23",
});

/** "2 Dec 2026, 04:05:12 UTC" */
export function utcTime(ms: number): string {
  return `${UTC_FORMAT.format(ms)} UTC`;
}
/** "2 Dec 2026, 04:05 UTC" */
export function utcMinute(ms: number): string {
  return `${UTC_DATE_FORMAT.format(ms)} UTC`;
}

/** Age of orbital elements: "40 min old", "7 h old", "2.5 days old". */
export function elementAge(epochMs: number, nowMs: number): string {
  const hours = Math.max(0, nowMs - epochMs) / 3_600_000;
  if (hours < 1) return `${Math.max(1, Math.round(hours * 60))} min old`;
  if (hours < 48) return `${Math.round(hours)} h old`;
  return `${(hours / 24).toFixed(1)} days old`;
}

/** Elements this old (or served stale by the backend) get a visible accuracy warning. */
export function elementsNeedWarning(epochMs: number, nowMs: number, stale: boolean): boolean {
  return stale || nowMs - epochMs > 3 * 86_400_000;
}

export function coordinate(degrees: number, positive: string, negative: string): string {
  return `${Math.abs(degrees).toFixed(1)}° ${degrees >= 0 ? positive : negative}`;
}
