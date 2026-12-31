/**
 * Vertical structure of the atmospheres the descents fly through, from measured temperature
 * profiles and surface (reference-level) pressures by hydrostatic integration:
 * dp/dh = −ρ g(r), ρ = p M / (R T), g = GM / r². Altitudes are metres above each body's datum
 * (mean radius; the 1-bar level for the giant planets). Temperatures are interpolated linearly
 * between the listed altitudes and held beyond them. Profiles are global means: real
 * atmospheres vary with latitude, season, time of day and weather.
 */

export interface AtmosphereProfile {
  /** Pressure at the datum, Pa. */
  surfacePressurePa: number;
  /** Mean molar mass, kg/mol. */
  molarMassKgPerMol: number;
  /** Ratio of specific heats, for the speed of sound. */
  gamma: number;
  /** [altitude above the datum (m), temperature (K)], ascending. */
  temperature: readonly (readonly [number, number])[];
  source: string;
}

const GAS_CONSTANT = 8.314462618;

export const ATMOSPHERE_PROFILES: Readonly<Record<string, AtmosphereProfile>> = {
  earth: {
    surfacePressurePa: 101_325, molarMassKgPerMol: 0.0289644, gamma: 1.4,
    temperature: [[0, 288.15], [11_000, 216.65], [20_000, 216.65], [32_000, 228.65], [47_000, 270.65], [51_000, 270.65],
      [71_000, 214.65], [86_000, 186.87], [100_000, 195], [120_000, 360]],
    source: "U.S. Standard Atmosphere 1976 (to 86 km), with a warming thermosphere above",
  },
  mars: {
    surfacePressurePa: 699, molarMassKgPerMol: 0.04334, gamma: 1.29,
    temperature: [[0, 242.15], [7000, 235.2], [40_000, 161], [55_000, 128], [140_000, 128]],
    source: "NASA Glenn Research Center Mars atmosphere model (Mars Global Surveyor, 1996), held at 128 K above 55 km",
  },
  venus: {
    surfacePressurePa: 9.2e6, molarMassKgPerMol: 0.04345, gamma: 1.27,
    temperature: [[0, 737], [10_000, 658], [20_000, 581], [30_000, 497], [40_000, 418], [50_000, 350], [55_000, 302],
      [60_000, 263], [65_000, 243], [70_000, 230], [80_000, 197], [90_000, 175], [100_000, 170], [120_000, 165]],
    source: "Venus International Reference Atmosphere (Seiff et al. 1985), equatorial",
  },
  titan: {
    surfacePressurePa: 146_700, molarMassKgPerMol: 0.0278, gamma: 1.4,
    temperature: [[0, 93.65], [10_000, 86], [20_000, 79], [30_000, 74], [44_000, 70.4], [60_000, 74], [80_000, 110],
      [100_000, 135], [150_000, 160], [200_000, 175], [250_000, 186], [300_000, 180], [400_000, 165], [500_000, 155], [1_300_000, 152]],
    source: "Huygens HASI descent profile (Fulchignoni et al. 2005)",
  },
  jupiter: {
    surfacePressurePa: 1e5, molarMassKgPerMol: 0.00222, gamma: 1.4,
    temperature: [[0, 166], [25_000, 128], [50_000, 111], [100_000, 140], [200_000, 165], [400_000, 200], [700_000, 700], [1_000_000, 900]],
    source: "Galileo probe atmospheric structure (Seiff et al. 1998), datum at 1 bar",
  },
  saturn: {
    surfacePressurePa: 1e5, molarMassKgPerMol: 0.00207, gamma: 1.4,
    temperature: [[0, 134], [40_000, 90], [60_000, 82], [100_000, 100], [200_000, 140], [500_000, 160], [1_000_000, 400]],
    source: "Voyager and Cassini radio occultations (Lindal et al. 1985; Schinder et al. 2011), datum at 1 bar",
  },
  uranus: {
    surfacePressurePa: 1e5, molarMassKgPerMol: 0.00264, gamma: 1.4,
    temperature: [[0, 76], [30_000, 60], [50_000, 53], [100_000, 70], [200_000, 120], [500_000, 500]],
    source: "Voyager 2 radio occultation (Lindal et al. 1987), datum at 1 bar",
  },
  neptune: {
    surfacePressurePa: 1e5, molarMassKgPerMol: 0.00253, gamma: 1.4,
    temperature: [[0, 72], [30_000, 58], [50_000, 55], [100_000, 90], [200_000, 140], [500_000, 600]],
    source: "Voyager 2 radio occultation (Lindal 1992), datum at 1 bar",
  },
};

/**
 * A hydrogen–helium envelope (μ = 2.3 g/mol) held at one temperature, for giant exoplanets whose
 * only known temperature is the equilibrium one. Real profiles have a troposphere and an inversion;
 * an isothermal column gives the right scale height to within those differences.
 */
export function isothermalGiantProfile(temperatureK: number): AtmosphereProfile {
  const t = Math.max(30, Number.isFinite(temperatureK) ? temperatureK : 150);
  return {
    surfacePressurePa: 1e5, molarMassKgPerMol: 0.0023, gamma: 1.4, temperature: [[0, t]],
    source: `Isothermal H₂/He envelope at the equilibrium temperature (${Math.round(t)} K), datum at 1 bar`,
  };
}

export interface Atmosphere {
  /** kg/m³ at an altitude above the datum (m). */
  density(altitudeM: number): number;
  temperature(altitudeM: number): number;
  pressure(altitudeM: number): number;
  speedOfSound(altitudeM: number): number;
}

export function profileTemperature(profile: AtmosphereProfile, altitudeM: number): number {
  const nodes = profile.temperature;
  if (altitudeM <= nodes[0][0]) return nodes[0][1];
  for (let i = 1; i < nodes.length; i++) {
    if (altitudeM <= nodes[i][0]) {
      const [h0, t0] = nodes[i - 1], [h1, t1] = nodes[i];
      return t0 + ((t1 - t0) * (altitudeM - h0)) / (h1 - h0);
    }
  }
  return nodes[nodes.length - 1][1];
}

/**
 * Integrate the profile from `bottomM` (below the datum allowed, for low landing sites) to `topM`
 * in steps of `stepM`; above the top the density falls off with the last scale height.
 */
export function buildAtmosphere(profile: AtmosphereProfile, gmM3s2: number, datumRadiusM: number, topM: number, bottomM = -10_000, stepM = 250): Atmosphere {
  const count = Math.max(2, Math.ceil((topM - bottomM) / stepM) + 1);
  const logPressure = new Float64Array(count);
  const M = profile.molarMassKgPerMol;
  const gravity = (h: number) => gmM3s2 / (datumRadiusM + h) ** 2;
  const zero = Math.round(-bottomM / stepM);
  logPressure[zero] = Math.log(profile.surfacePressurePa);
  // dln p / dh = −M g / (R T), with T and g at each step's midpoint.
  for (let i = zero + 1; i < count; i++) {
    const mid = bottomM + (i - 0.5) * stepM;
    logPressure[i] = logPressure[i - 1] - (M * gravity(mid) * stepM) / (GAS_CONSTANT * profileTemperature(profile, mid));
  }
  for (let i = zero - 1; i >= 0; i--) {
    const mid = bottomM + (i + 0.5) * stepM;
    logPressure[i] = logPressure[i + 1] + (M * gravity(mid) * stepM) / (GAS_CONSTANT * profileTemperature(profile, mid));
  }
  const topH = bottomM + (count - 1) * stepM;
  const topScale = (GAS_CONSTANT * profileTemperature(profile, topH)) / (M * gravity(topH));
  const pressure = (h: number) => {
    const x = (h - bottomM) / stepM;
    if (x <= 0) return Math.exp(logPressure[0] - x * stepM / ((GAS_CONSTANT * profileTemperature(profile, bottomM)) / (M * gravity(bottomM))));
    if (x >= count - 1) return Math.exp(logPressure[count - 1] - (h - topH) / topScale);
    const i = Math.floor(x), f = x - i;
    return Math.exp(logPressure[i] * (1 - f) + logPressure[i + 1] * f);
  };
  return {
    pressure,
    temperature: (h) => profileTemperature(profile, h),
    density: (h) => (pressure(h) * M) / (GAS_CONSTANT * profileTemperature(profile, h)),
    speedOfSound: (h) => Math.sqrt((profile.gamma * GAS_CONSTANT * profileTemperature(profile, h)) / M),
  };
}
