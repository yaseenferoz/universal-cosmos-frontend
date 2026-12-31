/**
 * The navigator's distance ladder: each destination on a logarithmic scale of distance from the
 * Sun, anchored on one well-measured example. Distances are rounded published values, in
 * light-years:
 * - Neptune: 30.07 AU (JPL), about 4 light-hours.
 * - Proxima Centauri: 4.25 light-years (Gaia DR3 parallax 768.07 mas).
 * - Hyades: about 150 light-years (about 47 pc from Gaia DR2 parallaxes).
 * - Orion Nebula: about 1,300 light-years (VLBA parallax, 414 pc; Menten et al. 2007).
 * - Crab Pulsar: about 6,500 light-years (2.0 kpc; Trimble 1973).
 * - Andromeda Galaxy: about 2.5 million light-years (783 kpc; McConnachie 2012).
 * - The cosmic web: the redshift surveys reach z = 0.7, several billion light-years; 3 × 10⁹ is
 *   only where the rung sits on the scale.
 */
export type RungId = "solar-system" | "stars" | "clusters" | "nebulae" | "pulsars" | "galaxies" | "cosmic-web";

export interface Rung {
  id: RungId;
  label: string;
  /** The anchor, as the ladder shows it. */
  example: string;
  /** The anchor's distance from the Sun, light-years. */
  ly: number;
}

export const LY_PER_AU = 1.581250740982066e-5;

export const RUNGS: readonly Rung[] = [
  { id: "solar-system", label: "Solar System", example: "Neptune · 4 light-hours", ly: 30.07 * LY_PER_AU },
  { id: "stars", label: "Nearby stars", example: "Proxima Centauri · 4.2 light-years", ly: 4.25 },
  { id: "clusters", label: "Star clusters", example: "Hyades · 150 light-years", ly: 150 },
  { id: "nebulae", label: "Nebulae", example: "Orion Nebula · 1,300 light-years", ly: 1300 },
  { id: "pulsars", label: "Pulsars", example: "Crab Pulsar · 6,500 light-years", ly: 6500 },
  { id: "galaxies", label: "Galaxies", example: "Andromeda · 2.5 million light-years", ly: 2.5e6 },
  { id: "cosmic-web", label: "Cosmic web", example: "Galaxy surveys · billions of light-years", ly: 3e9 },
];

/** The power of ten of a distance, as the ladder's scale labels it ("10⁻⁴", "10⁰", "10⁹"). */
export function powerOfTenLabel(ly: number): string {
  const exponent = Math.floor(Math.log10(ly));
  const digits = "⁰¹²³⁴⁵⁶⁷⁸⁹";
  const text = String(Math.abs(exponent)).split("").map((digit) => digits[Number(digit)]).join("");
  return `10${exponent < 0 ? "⁻" : ""}${text}`;
}

/**
 * Where a distance from the Sun falls on the ladder, in rung units (0 = the first rung), for the
 * "you are here" marker: linear in log₁₀(distance) between neighbouring rungs, held at the ends.
 */
export function ladderPosition(ly: number): number {
  const last = RUNGS.length - 1;
  if (!(ly > RUNGS[0].ly)) return 0;
  if (ly >= RUNGS[last].ly) return last;
  const log = Math.log10(ly);
  for (let i = 0; i < last; i++) {
    const from = Math.log10(RUNGS[i].ly);
    const to = Math.log10(RUNGS[i + 1].ly);
    if (log <= to) return i + (log - from) / (to - from);
  }
  return last;
}
