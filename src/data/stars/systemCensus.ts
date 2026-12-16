import { starDistancePc, type StarCatalog } from "./starCatalog";

/**
 * The known planetary systems besides our own, summarised for the galaxy-scale view: how many,
 * and how far from the Sun they reach. Distances are those the catalogue draws (parsecs from
 * the Sun), so the summary matches what is on screen.
 */
export interface SystemCensus {
  systems: number;
  planets: number;
  /** Half of the systems lie closer than this, pc. */
  medianPc: number;
  /** Nine in ten lie closer than this, pc. */
  p90Pc: number;
  farthestPc: number;
}

export type NotableReason = "planets" | "nearest" | "farthest";

export interface NotableSystem {
  star: number;
  reason: NotableReason;
  planets: number;
  distancePc: number;
}

type CensusCatalog = Pick<StarCatalog, "systems" | "positions">;

function others(catalog: CensusCatalog): { star: number; planets: number; distancePc: number }[] {
  const list: { star: number; planets: number; distancePc: number }[] = [];
  for (const [star, system] of catalog.systems) {
    if (system.solarSystem) continue;
    list.push({ star, planets: system.planets.length, distancePc: starDistancePc(catalog, star) });
  }
  return list;
}

function quantile(sorted: number[], q: number): number {
  return sorted.length ? sorted[Math.floor(q * (sorted.length - 1))] : 0;
}

const censuses = new WeakMap<CensusCatalog, SystemCensus>();

/** Summarised once per catalogue (cached), so it can be prepared before the view that shows it. */
export function systemCensus(catalog: CensusCatalog): SystemCensus {
  const cached = censuses.get(catalog);
  if (cached) return cached;
  const list = others(catalog);
  const distances = list.map((entry) => entry.distancePc).sort((a, b) => a - b);
  const census = {
    systems: list.length,
    planets: list.reduce((sum, entry) => sum + entry.planets, 0),
    medianPc: quantile(distances, 0.5),
    p90Pc: quantile(distances, 0.9),
    farthestPc: distances.at(-1) ?? 0,
  };
  censuses.set(catalog, census);
  return census;
}

/**
 * Systems worth naming when the whole Galaxy is in view, in priority order: the most
 * planet-rich, the nearest and the farthest, taken in turn so each kind is represented.
 * Callers drop those whose labels would overlap on screen.
 */
export function notableSystems(catalog: CensusCatalog, perKind = 8): NotableSystem[] {
  const list = others(catalog);
  const richest = [...list].sort((a, b) => b.planets - a.planets || a.distancePc - b.distancePc);
  const nearest = [...list].sort((a, b) => a.distancePc - b.distancePc);
  const farthest = [...list].sort((a, b) => b.distancePc - a.distancePc);
  const kinds: [NotableReason, typeof list][] = [["planets", richest], ["farthest", farthest], ["nearest", nearest]];
  const seen = new Set<number>();
  const result: NotableSystem[] = [];
  for (let rank = 0; rank < perKind; rank++) {
    for (const [reason, sorted] of kinds) {
      const entry = sorted[rank];
      if (!entry || seen.has(entry.star)) continue;
      seen.add(entry.star);
      result.push({ ...entry, reason });
    }
  }
  return result;
}
