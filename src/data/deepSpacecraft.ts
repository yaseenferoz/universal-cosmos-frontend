import type { CelestialObject, ObjectId } from "../types/celestial";

/**
 * Spacecraft beyond low Earth orbit, placed from their JPL Horizons trajectories
 * (engine/ephemeris/spacecraftTrajectories). Facts are from NASA mission pages and the
 * Horizons target headers. Orbital period and mean distance are display placeholders here:
 * the panel shows the current distances computed from the trajectory instead.
 */
export type DeepSpacecraftId = "jwst" | "voyager-1" | "voyager-2" | "new-horizons" | "parker-solar-probe" | "juno-spacecraft";

export interface DeepSpacecraftProfile {
  /** Published size, for the panel (radiusKm is half the largest dimension, for framing). */
  size: { label: string; value: string };
  /** UTC launch date (ISO). */
  launched: string;
  /** Where the panel reports the craft's distance from, besides the Sun and Earth. */
  relativeTo: "sun" | "earth" | "jupiter";
  /** What the bundled trajectory leaves out, if anything. */
  coverageNote?: string;
}

export const deepSpacecraftProfiles = {
  jwst: { size: { label: "Sunshield", value: "21.2 × 14.2 m" }, launched: "2021-12-25", relativeTo: "earth" },
  "voyager-1": { size: { label: "Size", value: "3.7 m antenna, 13 m boom" }, launched: "1977-09-05", relativeTo: "sun" },
  "voyager-2": { size: { label: "Size", value: "3.7 m antenna, 13 m boom" }, launched: "1977-08-20", relativeTo: "sun" },
  "new-horizons": { size: { label: "Size", value: "2.1 m antenna, 2.7 m across" }, launched: "2006-01-19", relativeTo: "sun" },
  "parker-solar-probe": { size: { label: "Size", value: "3 m tall, 2.3 m shield" }, launched: "2018-08-12", relativeTo: "sun" },
  "juno-spacecraft": {
    size: { label: "Solar arrays", value: "about 20 m across" }, launched: "2011-08-05", relativeTo: "jupiter",
    coverageNote: "It starts on Juno's approach to Jupiter: the 2011–2016 cruise from Earth is not included.",
  },
} as const satisfies Record<DeepSpacecraftId, DeepSpacecraftProfile>;

export function deepSpacecraftProfileFor(id: ObjectId): DeepSpacecraftProfile | undefined {
  return (deepSpacecraftProfiles as Record<string, DeepSpacecraftProfile>)[id];
}
export const isDeepSpacecraft = (id: ObjectId): boolean => deepSpacecraftProfileFor(id) !== undefined;

/**
 * Overview places Earth- and Jupiter-centred craft like the generated moons: real direction,
 * distance log-compressed from the parent's surface. Catalog display and physical radii of the
 * parents (a test keeps them equal to the catalog's).
 */
export const OVERVIEW_PARENTS = {
  earth: { displayRadius: 0.9, radiusKm: 6378 },
  jupiter: { displayRadius: 2.5, radiusKm: 71_492 },
} as const;

/** Display distance from an Earth- or Jupiter-centred craft's parent, display units. */
export function overviewParentDistance(parent: keyof typeof OVERVIEW_PARENTS, distanceKm: number): number {
  const { displayRadius, radiusKm } = OVERVIEW_PARENTS[parent];
  return displayRadius * 1.2 + 1.6 * Math.log10(Math.max(1.05, distanceKm / radiusKm));
}

/** Overview ring for Earth- and Jupiter-centred craft, display units (true distances are on the panel). */
const display = (radius: number, orbitRadius: number, inclinationDeg = 0) => ({
  radius, orbitRadius, initialPhase: 0, inclination: (inclinationDeg * Math.PI) / 180,
});

export const deepSpacecraftObjects: CelestialObject[] = [
  {
    id: "jwst", name: "James Webb Space Telescope (JWST)", category: "Space telescope",
    parentId: "earth",
    description: "NASA, ESA and CSA's infrared observatory, launched on 25 December 2021. It circles the Sun–Earth L2 point, about 1.5 million km from Earth on the side away from the Sun, in a halo orbit that takes about six months, shading its 6.5 m mirror behind a five-layer sunshield.",
    radiusKm: 0.0106, // Half the 21.2 m sunshield length.
    massKg: 6200, // Horizons header: about 6,200 kg at launch (observatory, fuel and launch adaptor).
    gravityMs2: 0,
    // Positions come from the JPL trajectory; attitude is illustrative.
    orbitalPeriodDays: 0, rotationPeriodHours: 0, notModeled: ["orbitalPeriod", "rotation"],
    semiMajorAxisKm: 1_500_000, // Typical distance from Earth; the panel shows the current one.
    axialTiltDeg: 0, color: "#d8c08a",
    source: { label: "NASA: James Webb Space Telescope", url: "https://science.nasa.gov/mission/webb/" },
    display: display(0.12, 3.2, 5),
    facts: [
      { label: "Launched", value: "25 December 2021, Ariane 5 from Kourou" },
      { label: "Primary mirror", value: "6.5 m across: 18 gold-coated beryllium segments" },
      { label: "Sunshield", value: "21.2 × 14.2 m, five layers" },
      { label: "Wavelengths", value: "0.6–28.5 µm (visible red to mid-infrared)" },
      { label: "Orbit", value: "halo orbit around the Sun–Earth L2 point, about 1.5 million km from Earth" },
    ],
  },
  {
    id: "voyager-1", name: "Voyager 1", category: "Interstellar probe",
    parentId: "sun",
    description: "Launched in 1977, Voyager 1 flew past Jupiter in 1979 and Saturn and its moon Titan in 1980, then headed out of the planets' plane. It has been the most distant human-made object since 1998 and crossed the heliopause into interstellar space in August 2012.",
    radiusKm: 0.00615, // Half the model's 12.3 m length (antenna to magnetometer boom tip); see StationMarker.
    massKg: 722,
    gravityMs2: 0,
    // Positions come from the JPL trajectory; attitude is illustrative.
    orbitalPeriodDays: 0, rotationPeriodHours: 0, notModeled: ["orbitalPeriod", "rotation"],
    semiMajorAxisKm: 0,
    axialTiltDeg: 0, color: "#cfc6b8",
    source: { label: "NASA: Voyager", url: "https://science.nasa.gov/mission/voyager/" },
    display: display(0.32, 0),
    facts: [
      { label: "Launched", value: "5 September 1977, Titan IIIE–Centaur from Cape Canaveral" },
      { label: "Encounters", value: "Jupiter 5 March 1979; Saturn and Titan 12 November 1980" },
      { label: "Heliopause", value: "crossed 25 August 2012, at about 121 AU" },
      { label: "Mass", value: "722 kg" },
      { label: "Power", value: "three radioisotope thermoelectric generators, output declining with time" },
    ],
  },
  {
    id: "voyager-2", name: "Voyager 2", category: "Interstellar probe",
    parentId: "sun",
    description: "Launched in 1977, Voyager 2 is the only spacecraft to have visited Uranus and Neptune, after Jupiter and Saturn: a grand tour made possible by a rare alignment of the outer planets. It crossed the heliopause into interstellar space in November 2018.",
    radiusKm: 0.00615,
    massKg: 722,
    gravityMs2: 0,
    // Positions come from the JPL trajectory; attitude is illustrative.
    orbitalPeriodDays: 0, rotationPeriodHours: 0, notModeled: ["orbitalPeriod", "rotation"],
    semiMajorAxisKm: 0,
    axialTiltDeg: 0, color: "#cfc6b8",
    source: { label: "NASA: Voyager", url: "https://science.nasa.gov/mission/voyager/" },
    display: display(0.32, 0),
    facts: [
      { label: "Launched", value: "20 August 1977, Titan IIIE–Centaur from Cape Canaveral" },
      { label: "Encounters", value: "Jupiter 9 July 1979; Saturn 25 August 1981; Uranus 24 January 1986; Neptune 25 August 1989" },
      { label: "Heliopause", value: "crossed in November 2018, at about 119 AU" },
      { label: "Mass", value: "722 kg" },
      { label: "Power", value: "three radioisotope thermoelectric generators, output declining with time" },
    ],
  },
  {
    id: "new-horizons", name: "New Horizons", category: "Kuiper belt probe",
    parentId: "sun",
    description: "NASA's probe to Pluto: launched in 2006, it gained speed at Jupiter in 2007, made the first close flyby of Pluto and Charon on 14 July 2015, and flew past the Kuiper belt object Arrokoth on 1 January 2019, the most distant object yet visited.",
    radiusKm: 0.00135, // Half its ~2.7 m width.
    massKg: 478, // At launch, with propellant.
    gravityMs2: 0,
    // Positions come from the JPL trajectory; attitude is illustrative.
    orbitalPeriodDays: 0, rotationPeriodHours: 0, notModeled: ["orbitalPeriod", "rotation"],
    semiMajorAxisKm: 0,
    axialTiltDeg: 0, color: "#d9cfa8",
    source: { label: "NASA: New Horizons", url: "https://science.nasa.gov/mission/new-horizons/" },
    display: display(0.3, 0),
    facts: [
      { label: "Launched", value: "19 January 2006, Atlas V from Cape Canaveral" },
      { label: "Encounters", value: "Jupiter 28 February 2007 (gravity assist); Pluto 14 July 2015; Arrokoth 1 January 2019" },
      { label: "Mass", value: "478 kg at launch" },
      { label: "Power", value: "one radioisotope thermoelectric generator" },
    ],
  },
  {
    id: "parker-solar-probe", name: "Parker Solar Probe", category: "Solar probe",
    parentId: "sun",
    description: "NASA's probe into the Sun's corona, launched in 2018. Seven Venus flybys shrank its orbit until, from 24 December 2024, each perihelion takes it about 6.1 million km from the Sun's surface at about 190 km/s, behind a carbon-composite heat shield; the fastest human-made object.",
    radiusKm: 0.0033, // Half the 6.6 m from the heat shield to the magnetometer boom's tip.
    massKg: 685, // At launch.
    gravityMs2: 0,
    // Positions come from the JPL trajectory; attitude is illustrative.
    orbitalPeriodDays: 0, rotationPeriodHours: 0, notModeled: ["orbitalPeriod", "rotation"],
    semiMajorAxisKm: 0,
    axialTiltDeg: 0, color: "#e4e0d6",
    source: { label: "NASA: Parker Solar Probe", url: "https://science.nasa.gov/mission/parker-solar-probe/" },
    display: display(0.3, 0),
    facts: [
      { label: "Launched", value: "12 August 2018, Delta IV Heavy from Cape Canaveral" },
      { label: "Venus flybys", value: "seven, from October 2018 to November 2024" },
      { label: "Closest perihelia", value: "about 6.1 million km from the Sun's surface (9.86 solar radii from its centre), since 24 December 2024" },
      { label: "Heat shield", value: "2.3 m across, 11.4 cm thick" },
      { label: "Mass", value: "685 kg at launch" },
    ],
  },
  {
    id: "juno-spacecraft", name: "Juno", category: "Jupiter orbiter",
    parentId: "jupiter",
    description: "NASA's Jupiter orbiter, launched in 2011, in orbit since 5 July 2016: a long, looping polar orbit that dives close over the cloud tops at each perijove, avoiding the worst of the radiation belts. It is solar-powered, with three 9 m solar arrays.",
    radiusKm: 0.01, // Half the ~20 m array span.
    massKg: 3625, // At launch, with propellant.
    gravityMs2: 0,
    // Positions come from the JPL trajectory; attitude is illustrative.
    orbitalPeriodDays: 0, rotationPeriodHours: 0, notModeled: ["orbitalPeriod", "rotation"],
    semiMajorAxisKm: 0,
    axialTiltDeg: 0, color: "#c8ccd4",
    source: { label: "NASA: Juno", url: "https://science.nasa.gov/mission/juno/" },
    display: display(0.16, 4.2, 80),
    facts: [
      { label: "Launched", value: "5 August 2011, Atlas V from Cape Canaveral" },
      { label: "Jupiter orbit", value: "since 5 July 2016; polar, highly elliptical" },
      { label: "Moon flybys", value: "Ganymede 2021, Europa 2022, Io 2023 and 2024" },
      { label: "Mass", value: "3,625 kg at launch" },
      { label: "Power", value: "three solar arrays, about 20 m across in total" },
    ],
  },
];
