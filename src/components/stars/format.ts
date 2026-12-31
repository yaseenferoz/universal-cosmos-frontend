import { LY_PER_PC } from "../../engine/stars/stellarPhysics";

const AU_PER_PC = 206264.806;
const KM_PER_AU = 149_597_870.7;

/** Compact number: exponent form for very large or tiny values. */
export function formatNumber(value: number, digits = 2): string {
  return value >= 1e5 || (value > 0 && value < 1e-2) ? value.toExponential(1) : value.toLocaleString("en-US", { maximumFractionDigits: digits });
}

/** Distance in km, AU or light-years, whichever reads best. */
export function distanceText(pc: number): string {
  const ly = pc * LY_PER_PC;
  const au = pc * AU_PER_PC;
  if (au < 0.05) return `${Math.round(au * KM_PER_AU).toLocaleString("en-US")} km`;
  if (ly < 0.01) return `${au < 10 ? au.toFixed(2) : Math.round(au).toLocaleString("en-US")} AU`;
  if (ly >= 1e9) return `${(ly / 1e9).toFixed(ly < 1e10 ? 2 : 1)} billion light-years`;
  if (ly >= 1e6) return `${(ly / 1e6).toFixed(ly < 1e7 ? 2 : 1)} million light-years`;
  return `${ly < 10 ? ly.toFixed(2) : Math.round(ly).toLocaleString("en-US")} light-years`;
}

/** Travel speed in km/s, AU/s or light-years per second, whichever reads best. */
export function speedText(pcPerS: number): string {
  const lyPerS = pcPerS * LY_PER_PC;
  const auPerS = pcPerS * AU_PER_PC;
  if (lyPerS >= 0.1) return `${lyPerS < 10 ? lyPerS.toFixed(1) : Math.round(lyPerS).toLocaleString("en-US")} light-years/s`;
  if (auPerS >= 1) return `${auPerS < 10 ? auPerS.toFixed(1) : Math.round(auPerS).toLocaleString("en-US")} AU/s`;
  return `${Math.round(auPerS * KM_PER_AU).toLocaleString("en-US")} km/s`;
}

/** Size in light-years (or parsecs below a light-year), for nebulae and galaxies. */
export function sizeText(pc: number): string {
  const ly = pc * LY_PER_PC;
  if (ly >= 1e5) return `${Math.round(ly / 1000).toLocaleString("en-US")} thousand light-years`;
  if (ly >= 10) return `${Math.round(ly).toLocaleString("en-US")} light-years`;
  return `${ly.toFixed(ly < 1 ? 2 : 1)} light-years`;
}

/** Orbital period in hours, days or years. */
export function periodText(days: number): string {
  if (days < 1) return `${(days * 24).toFixed(1)} hours`;
  if (days < 730) return `${formatNumber(days, days < 10 ? 3 : 1)} days`;
  return `${formatNumber(days / 365.25, 1)} years`;
}

/**
 * Calendar date (UTC, proleptic Gregorian) of a Julian date, or with `yearOnly` (and always outside
 * the years 1000–9999) just the year: "2150", "AD 52,026", "47,975 BC" (year 0 is 1 BC).
 */
export function dateText(jd: number, yearOnly = false): string {
  const date = new Date((jd - 2440587.5) * 86_400_000);
  if (!Number.isFinite(date.getTime())) return "—";
  const year = date.getUTCFullYear();
  if (year >= 1000 && year <= 9999) return yearOnly ? String(year)
    : date.toLocaleDateString("en-GB", { year: "numeric", month: "short", day: "numeric", timeZone: "UTC" });
  return year >= 1 ? `AD ${year.toLocaleString("en-US")}` : `${(1 - year).toLocaleString("en-US")} BC`;
}
