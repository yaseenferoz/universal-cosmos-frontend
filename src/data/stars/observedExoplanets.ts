/**
 * What has actually been measured about individual exoplanets' light and air: reflected-light
 * albedos and colours (Hubble, Kepler, CHEOPS), thermal emission that shows whether heat is
 * carried to the night side (Spitzer, JWST), and molecules seen in transmission (JWST). Keys
 * are NASA Exoplanet Archive planet names. Each entry cites the paper; the values override the
 * physical estimates of planetAppearance.ts where they apply.
 *
 * Albedos are disk averages: no exoplanet has been resolved, so the patterns drawn on these
 * globes remain illustrative. A geometric albedo A_g becomes a surface reflectance of 1.5 A_g
 * (a Lambert sphere has A_g = ⅔ of its reflectance), capped at 1.
 */

export type Rgb = readonly [number, number, number];

export interface PlanetObservation {
  /** What was measured, in a sentence, for the information panel. */
  finding: string;
  /** Authors, year, journal. */
  reference: string;
  /** Replaces the class label where the measurement contradicts it. */
  label?: string;
  /** "inferred": a published conclusion from other measurements rather than a measurement of the planet's light. */
  basis?: "inferred";
  /** Rocky planets: what the measurements say about an atmosphere (overrides the shoreline estimate). */
  atmosphere?: "no-thick" | "likely" | "tentative";
  /** Measured reflectivity: geometric albedo (per red, green, blue channel or broadband) or Bond albedo. */
  albedo?: { kind: "geometric" | "bond"; value: number | Rgb };
  /** Thick reflective clouds or haze inferred: the globe is drawn with a deep haze. */
  hazy?: boolean;
}

export const OBSERVED_EXOPLANETS: Readonly<Record<string, PlanetObservation>> = {
  "HD 189733 b": {
    finding: "Hubble measured its reflected light: geometric albedo 0.40 ± 0.12 at 290–450 nm but below 0.12 at 450–570 nm, so it looks deep blue (sodium absorbs the longer wavelengths; red is drawn as dark as green).",
    reference: "Evans et al. 2013, ApJL 772, L16",
    label: "Hot Jupiter, deep blue (measured)",
    albedo: { kind: "geometric", value: [0.05, 0.08, 0.4] },
  },
  "TrES-2 b": {
    finding: "Kepler measured a geometric albedo of only 0.025 ± 0.007 (430–890 nm): darker than coal.",
    reference: "Kipping & Spiegel 2011, MNRAS 417, L88",
    label: "Hot Jupiter, darker than coal (measured)",
    albedo: { kind: "geometric", value: 0.025 },
  },
  "WASP-12 b": {
    finding: "Hubble found its white-light geometric albedo below 0.064 (290–570 nm, 97.5% confidence): very dark, with no reflective cloud or haze.",
    reference: "Bell et al. 2017, ApJL 847, L2",
    label: "Ultra-hot Jupiter, very dark (measured)",
    albedo: { kind: "geometric", value: 0.04 },
  },
  "HD 209458 b": {
    finding: "MOST measured a geometric albedo of 0.038 ± 0.045 (400–700 nm): a dark planet.",
    reference: "Rowe et al. 2008, ApJ 689, 1345",
    label: "Hot Jupiter, dark (measured)",
    albedo: { kind: "geometric", value: 0.038 },
  },
  "Kepler-7 b": {
    finding: "Kepler's phase curve gives a geometric albedo of 0.35 ± 0.02, brightest west of the noon point: high, reflective clouds (possibly silicates), the first cloud map of an exoplanet.",
    reference: "Demory et al. 2013, ApJL 776, L25",
    label: "Hot Jupiter with reflective clouds (measured)",
    albedo: { kind: "geometric", value: 0.35 },
    hazy: true,
  },
  "LTT 9779 b": {
    finding: "CHEOPS eclipses give a geometric albedo of 0.80 (Hoyer et al. 2023), revised to 0.73 ± 0.11 (Saha et al. 2025): among the most reflective planets known, likely from metal-rich silicate clouds.",
    reference: "Hoyer et al. 2023, A&A 675, A81; Saha et al. 2025, A&A 700, A45",
    label: "Ultra-hot Neptune with bright metallic clouds (measured)",
    albedo: { kind: "geometric", value: 0.73 },
    hazy: true,
  },
  "GJ 1214 b": {
    finding: "JWST's thermal phase curve gives a Bond albedo of 0.51 ± 0.06: a metal-rich atmosphere under thick, reflective clouds or haze.",
    reference: "Kempton et al. 2023, Nature 620, 67",
    label: "Sub-Neptune under reflective haze (measured)",
    albedo: { kind: "bond", value: 0.51 },
    hazy: true,
  },
  "K2-18 b": {
    finding: "JWST detected methane (5σ) and carbon dioxide (3σ) in a hydrogen-rich atmosphere; a suggested dimethyl sulfide signal is unconfirmed.",
    reference: "Madhusudhan et al. 2023, ApJL 956, L13",
  },
  "WASP-39 b": {
    finding: "JWST's first exoplanet spectra found carbon dioxide, then sulfur dioxide made by the star's ultraviolet light (photochemistry).",
    reference: "JWST Transiting Exoplanet ERS Team 2023, Nature 614, 649; Tsai et al. 2023, Nature 617, 483",
  },
  "KELT-9 b": {
    finding: "The hottest known giant: its dayside is about 4,600 K, as hot as a K-type star.",
    reference: "Gaudi et al. 2017, Nature 546, 514",
  },
  "WASP-76 b": {
    finding: "Iron vaporised on the dayside is seen at the evening terminator but not the morning one: it condenses on the night side, likely as iron rain.",
    reference: "Ehrenreich et al. 2020, Nature 580, 597",
  },
  "55 Cnc e": {
    finding: "JWST's thermal emission is too cool for bare lava: the best fits are a CO/CO₂ atmosphere outgassed from a magma ocean (not yet confirmed, and variable between visits).",
    reference: "Hu et al. 2024, Nature 630, 609",
    atmosphere: "likely",
  },
  "LHS 1140 b": {
    finding: "JWST rules out a hydrogen-rich envelope; tentative signs of a nitrogen-rich atmosphere, or a water world.",
    reference: "Cadieux et al. 2024, ApJL; Damiano et al. 2024, ApJL",
    atmosphere: "tentative",
  },
  "LHS 3844 b": {
    finding: "Spitzer's phase curve shows no heat carried to the night side: a bare rock with no thick atmosphere.",
    reference: "Kreidberg et al. 2019, Nature 573, 87",
    atmosphere: "no-thick",
  },
  "TRAPPIST-1 b": {
    finding: "JWST's 15 µm dayside temperature, about 503 K, matches bare rock: no thick atmosphere.",
    reference: "Greene et al. 2023, Nature 618, 39",
    atmosphere: "no-thick",
  },
  "TRAPPIST-1 c": {
    finding: "JWST's 15 µm dayside temperature, 380 ± 31 K, rules out a thick CO₂ atmosphere: bare rock or a thin atmosphere.",
    reference: "Zieba et al. 2023, Nature",
    atmosphere: "no-thick",
  },
  "GJ 1132 b": {
    finding: "JWST thermal emission shows no significant atmosphere, and a flat transmission spectrum fits a bare rock.",
    reference: "Xue et al. 2024, ApJL; Bennett et al. 2025, AJ",
    atmosphere: "no-thick",
  },
  "GJ 486 b": {
    finding: "JWST's dayside temperature is 0.97 ± 0.01 of the bare-rock value: no thick atmosphere.",
    reference: "Weiner Mansfield et al. 2024, ApJL",
    atmosphere: "no-thick",
  },
  "GJ 367 b": {
    finding: "JWST finds a dark, hot sub-Earth with no thick atmosphere.",
    reference: "Zhang et al. 2024, ApJL",
    atmosphere: "no-thick",
  },
  "GJ 1252 b": {
    finding: "Spitzer's eclipse gives a dayside of about 1,410 K: no heat carried away, so no significant atmosphere.",
    reference: "Crossfield et al. 2022, ApJL",
    atmosphere: "no-thick",
  },
  "TOI-1685 b": {
    finding: "A full JWST phase curve shows no heat redistribution and a low albedo: a dark, bare rock.",
    reference: "Luque et al. 2024, AJ",
    atmosphere: "no-thick",
  },
  "LTT 1445 A b": {
    finding: "JWST's dayside temperature, 525 ± 15 K, rules out a thick CO₂ atmosphere; a thin one (like Mars's) is not ruled out.",
    reference: "Wachiraphan et al. 2025, AJ 169, 311",
    atmosphere: "no-thick",
  },
  "Kepler-452 b": {
    finding: "Its 1.63 R⊕ radius gives a 49–62% chance of a rocky composition; its mass has not been measured. A later reanalysis questions whether the signal is a planet.",
    reference: "Jenkins et al. 2015, AJ 150, 56; Mullally et al. 2018, AJ",
    basis: "inferred",
  },
};

/** The observation recorded for a planet, if any. */
export function planetObservation(name: string): PlanetObservation | undefined {
  return OBSERVED_EXOPLANETS[name];
}
