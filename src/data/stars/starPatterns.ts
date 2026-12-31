/**
 * Lines joining the stars of a few well-known patterns (asterisms) as seen from the Sun, named
 * by the stars' IAU proper names in the HYG catalogue. They join catalogue stars, so they move
 * with them when the star map runs through time. The choice of stars and lines is the familiar
 * one, not an official figure (the IAU defines constellation boundaries, not lines).
 */
import type { StarCatalog } from "./starCatalog";

export interface StarPattern {
  name: string;
  /** Pairs of IAU star names. */
  lines: readonly (readonly [string, string])[];
}

export const STAR_PATTERNS: readonly StarPattern[] = [
  {
    name: "Big Dipper",
    lines: [["Alkaid", "Mizar"], ["Mizar", "Alioth"], ["Alioth", "Megrez"], ["Megrez", "Dubhe"], ["Dubhe", "Merak"],
      ["Merak", "Phecda"], ["Phecda", "Megrez"]],
  },
  {
    name: "Orion",
    lines: [["Meissa", "Betelgeuse"], ["Meissa", "Bellatrix"], ["Betelgeuse", "Bellatrix"], ["Betelgeuse", "Alnitak"],
      ["Bellatrix", "Mintaka"], ["Mintaka", "Alnilam"], ["Alnilam", "Alnitak"], ["Alnitak", "Saiph"], ["Mintaka", "Rigel"]],
  },
  { name: "Cassiopeia", lines: [["Caph", "Schedar"], ["Schedar", "Cih"], ["Cih", "Ruchbah"], ["Ruchbah", "Segin"]] },
  { name: "Southern Cross", lines: [["Acrux", "Gacrux"], ["Mimosa", "Imai"]] },
  { name: "Summer Triangle", lines: [["Vega", "Deneb"], ["Deneb", "Altair"], ["Altair", "Vega"]] },
  { name: "Winter Triangle", lines: [["Sirius", "Procyon"], ["Procyon", "Betelgeuse"], ["Betelgeuse", "Sirius"]] },
];

/** Catalogue index pairs of every pattern line (a line whose star is missing is left out). */
export function patternSegments(catalog: Pick<StarCatalog, "names">, patterns: readonly StarPattern[] = STAR_PATTERNS): number[] {
  const byName = new Map<string, number>();
  for (const [index, names] of catalog.names) if (names.proper && !byName.has(names.proper)) byName.set(names.proper, index);
  const segments: number[] = [];
  for (const pattern of patterns)
    for (const [a, b] of pattern.lines) {
      const from = byName.get(a), to = byName.get(b);
      if (from !== undefined && to !== undefined) segments.push(from, to);
    }
  return segments;
}
