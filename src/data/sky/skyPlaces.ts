import type { LightPollution } from "../../engine/sky/skyBrightness";

/**
 * Places to stand for the night-sky view: city centres (WGS 84, to about 1 km) and major dark-sky
 * observatories. Each has its IANA time zone so that times show on the local clock, and a typical
 * light-pollution class (an assumption: the view does not measure the real sky there).
 */
export interface SkyPlace {
  id: string;
  name: string;
  latDeg: number;
  lonDeg: number;
  /** IANA time zone; places without one show UTC. */
  timeZone?: string;
  light: LightPollution;
  kind: "city" | "observatory" | "pole" | "custom" | "device";
}

export const SKY_PLACES: readonly SkyPlace[] = [
  { id: "honolulu", name: "Honolulu", latDeg: 21.307, lonDeg: -157.858, timeZone: "Pacific/Honolulu", light: "city", kind: "city" },
  { id: "los-angeles", name: "Los Angeles", latDeg: 34.052, lonDeg: -118.244, timeZone: "America/Los_Angeles", light: "city", kind: "city" },
  { id: "mexico-city", name: "Mexico City", latDeg: 19.433, lonDeg: -99.133, timeZone: "America/Mexico_City", light: "city", kind: "city" },
  { id: "toronto", name: "Toronto", latDeg: 43.653, lonDeg: -79.383, timeZone: "America/Toronto", light: "city", kind: "city" },
  { id: "new-york", name: "New York", latDeg: 40.713, lonDeg: -74.006, timeZone: "America/New_York", light: "city", kind: "city" },
  { id: "sao-paulo", name: "São Paulo", latDeg: -23.551, lonDeg: -46.633, timeZone: "America/Sao_Paulo", light: "city", kind: "city" },
  { id: "buenos-aires", name: "Buenos Aires", latDeg: -34.604, lonDeg: -58.382, timeZone: "America/Argentina/Buenos_Aires", light: "city", kind: "city" },
  { id: "reykjavik", name: "Reykjavík", latDeg: 64.147, lonDeg: -21.943, timeZone: "Atlantic/Reykjavik", light: "suburban", kind: "city" },
  { id: "london", name: "London", latDeg: 51.507, lonDeg: -0.128, timeZone: "Europe/London", light: "city", kind: "city" },
  { id: "lagos", name: "Lagos", latDeg: 6.524, lonDeg: 3.379, timeZone: "Africa/Lagos", light: "city", kind: "city" },
  { id: "paris", name: "Paris", latDeg: 48.857, lonDeg: 2.352, timeZone: "Europe/Paris", light: "city", kind: "city" },
  { id: "cape-town", name: "Cape Town", latDeg: -33.925, lonDeg: 18.424, timeZone: "Africa/Johannesburg", light: "city", kind: "city" },
  { id: "cairo", name: "Cairo", latDeg: 30.044, lonDeg: 31.236, timeZone: "Africa/Cairo", light: "city", kind: "city" },
  { id: "nairobi", name: "Nairobi", latDeg: -1.286, lonDeg: 36.817, timeZone: "Africa/Nairobi", light: "city", kind: "city" },
  { id: "dubai", name: "Dubai", latDeg: 25.205, lonDeg: 55.271, timeZone: "Asia/Dubai", light: "city", kind: "city" },
  { id: "mumbai", name: "Mumbai", latDeg: 19.076, lonDeg: 72.878, timeZone: "Asia/Kolkata", light: "city", kind: "city" },
  { id: "delhi", name: "Delhi", latDeg: 28.614, lonDeg: 77.209, timeZone: "Asia/Kolkata", light: "city", kind: "city" },
  { id: "bengaluru", name: "Bengaluru", latDeg: 12.972, lonDeg: 77.594, timeZone: "Asia/Kolkata", light: "city", kind: "city" },
  { id: "singapore", name: "Singapore", latDeg: 1.352, lonDeg: 103.82, timeZone: "Asia/Singapore", light: "city", kind: "city" },
  { id: "beijing", name: "Beijing", latDeg: 39.904, lonDeg: 116.407, timeZone: "Asia/Shanghai", light: "city", kind: "city" },
  { id: "tokyo", name: "Tokyo", latDeg: 35.681, lonDeg: 139.767, timeZone: "Asia/Tokyo", light: "city", kind: "city" },
  { id: "sydney", name: "Sydney", latDeg: -33.869, lonDeg: 151.209, timeZone: "Australia/Sydney", light: "city", kind: "city" },
  { id: "auckland", name: "Auckland", latDeg: -36.848, lonDeg: 174.763, timeZone: "Pacific/Auckland", light: "city", kind: "city" },
  { id: "mauna-kea", name: "Mauna Kea Observatories, Hawaiʻi", latDeg: 19.8207, lonDeg: -155.4681, timeZone: "Pacific/Honolulu", light: "dark", kind: "observatory" },
  { id: "kitt-peak", name: "Kitt Peak, Arizona", latDeg: 31.9583, lonDeg: -111.5967, timeZone: "America/Phoenix", light: "dark", kind: "observatory" },
  { id: "paranal", name: "Paranal Observatory, Chile", latDeg: -24.6272, lonDeg: -70.4042, timeZone: "America/Santiago", light: "dark", kind: "observatory" },
  { id: "la-palma", name: "Roque de los Muchachos, La Palma", latDeg: 28.759, lonDeg: -17.892, timeZone: "Atlantic/Canary", light: "dark", kind: "observatory" },
  { id: "hanle", name: "Indian Astronomical Observatory, Hanle", latDeg: 32.7794, lonDeg: 78.9642, timeZone: "Asia/Kolkata", light: "dark", kind: "observatory" },
  { id: "siding-spring", name: "Siding Spring Observatory, Australia", latDeg: -31.2733, lonDeg: 149.0611, timeZone: "Australia/Sydney", light: "dark", kind: "observatory" },
  { id: "mount-john", name: "Mount John, Aoraki Mackenzie", latDeg: -43.9856, lonDeg: 170.4647, timeZone: "Pacific/Auckland", light: "dark", kind: "observatory" },
  { id: "north-pole", name: "North Pole", latDeg: 90, lonDeg: 0, light: "dark", kind: "pole" },
  // The Amundsen–Scott station keeps New Zealand time.
  { id: "south-pole", name: "South Pole", latDeg: -90, lonDeg: 0, timeZone: "Pacific/Auckland", light: "dark", kind: "pole" },
];

export const DEFAULT_SKY_PLACE: SkyPlace = SKY_PLACES.find((place) => place.id === "london") ?? SKY_PLACES[0];

/** Minutes east of UTC that a time zone keeps at an instant (NaN if the zone is unknown). */
export function zoneOffsetMinutes(timeZone: string, utcMs: number): number {
  try {
    const parts = new Intl.DateTimeFormat("en-GB", {
      timeZone, hourCycle: "h23", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit",
    }).formatToParts(new Date(utcMs));
    const get = (type: string) => Number(parts.find((part) => part.type === type)?.value);
    const asUtc = Date.UTC(get("year"), get("month") - 1, get("day"), get("hour"), get("minute"));
    return Math.round((asUtc - Math.floor(utcMs / 60_000) * 60_000) / 60_000);
  } catch {
    return Number.NaN;
  }
}

/**
 * A city near the viewer, chosen from the device's time zone alone (no location is asked for):
 * the first city in that zone, else the city whose clock is nearest the device's.
 */
export function placeForTimeZone(timeZone: string | undefined, utcMs: number, offsetMinutes: number): SkyPlace {
  const cities = SKY_PLACES.filter((place) => place.kind === "city");
  const same = timeZone ? cities.find((place) => place.timeZone === timeZone) : undefined;
  if (same) return same;
  let best = DEFAULT_SKY_PLACE, gap = Infinity;
  for (const place of cities) {
    const difference = Math.abs(zoneOffsetMinutes(place.timeZone ?? "UTC", utcMs) - offsetMinutes);
    if (difference < gap) { gap = difference; best = place; }
  }
  return best;
}

/** A place from typed or picked coordinates (rounded to 0.01°, about 1 km). */
export function customPlace(latDeg: number, lonDeg: number, name?: string, kind: "custom" | "device" = "custom"): SkyPlace {
  const lat = Math.round(Math.max(-90, Math.min(90, latDeg)) * 100) / 100;
  const lon = Math.round((((lonDeg + 180) % 360 + 360) % 360 - 180) * 100) / 100;
  return {
    id: `${lat}_${lon}`, name: name ?? `${Math.abs(lat).toFixed(2)}° ${lat >= 0 ? "N" : "S"}, ${Math.abs(lon).toFixed(2)}° ${lon >= 0 ? "E" : "W"}`,
    latDeg: lat, lonDeg: lon, light: "suburban", kind,
  };
}

/** The place a link key names: a place id, or "lat_lon". */
export function placeFromKey(key: string): SkyPlace | null {
  const known = SKY_PLACES.find((place) => place.id === key);
  if (known) return known;
  const match = /^(-?\d{1,2}(?:\.\d+)?)_(-?\d{1,3}(?:\.\d+)?)$/.exec(key);
  if (!match) return null;
  const lat = Number(match[1]), lon = Number(match[2]);
  return Math.abs(lat) <= 90 && Math.abs(lon) <= 180 ? customPlace(lat, lon) : null;
}
