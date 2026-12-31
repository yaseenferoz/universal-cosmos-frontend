/**
 * The total solar eclipse of 2 August 2027: NASA's published Besselian elements.
 *
 * Source: F. Espenak, NASA Goddard Space Flight Center, "Besselian Elements for the Total Solar
 * Eclipse of 2027 Aug 02" (VSOP87/ELP2000-85 ephemerides), page dated 2014 Feb 26:
 * https://eclipse.gsfc.nasa.gov/SEbeselm/SEbeselm2001/SE2027Aug02Tbeselm.html
 * and its path table, https://eclipse.gsfc.nasa.gov/SEpath/SEpath2001/SE2027Aug02Tpath.html
 * Credit line requested: "Eclipse Predictions by Fred Espenak, NASA's GSFC".
 *
 * Each element is a cubic in t = (TDT − t0) hours, valid 07:00 to 13:00 TDT. x and y are the
 * shadow axis on the fundamental plane, in Earth equatorial radii (x east, y north); d is the
 * axis declination and μ its ephemeris hour angle, degrees; l1 and l2 are the penumbral and
 * umbral radii on the fundamental plane (l2 < 0: the umbra's vertex lies beyond Earth, a total
 * eclipse); tan f1 and tan f2 are the cones' half-angles. The Moon's position is its centre of
 * mass; the limb's mountains and valleys are not modelled (limits ±1–3 km, durations ±1–3 s).
 */
import type { BesselianElements } from "../../engine/eclipse/besselian";

export const ECLIPSE_2027_ELEMENTS: BesselianElements = {
  dateUtcMs: Date.UTC(2027, 7, 2),
  t0TdtHours: 10,
  validFromTdtHours: 7,
  validToTdtHours: 13,
  publishedDeltaTSeconds: 71.7,
  x: [-0.019645, 0.5447105, -0.0000444, -0.0000091],
  y: [0.160063, -0.2111569, -0.0001217, 0.0000037],
  d: [17.76247, -0.010181, -0.000004],
  l1: [0.530596, 0.0000138, -0.0000128],
  l2: [-0.015464, 0.0000137, -0.0000128],
  mu: [328.42249, 15.002093],
  tanF1: 0.0046064,
  tanF2: 0.0045834,
};

/** Values NASA publishes for this eclipse, for display and for the tests. */
export const ECLIPSE_2027_PUBLISHED = {
  saros: "136 (member 38 of 71)",
  gamma: 0.1421,
  magnitude: 1.079,
  greatestEclipse: { utc: "2027-08-02T10:06:37.7Z", latDeg: 25 + 30.3 / 60, lonDeg: 33 + 11.0 / 60, sunAltitudeDeg: 81.7, pathWidthKm: 257.7, durationS: 6 * 60 + 22.6 },
  greatestDuration: { utc: "2027-08-02T10:00:21Z", latDeg: 26 + 49 / 60, lonDeg: 31 + 8 / 60, sunAltitudeDeg: 80.9, pathWidthKm: 257.2, durationS: 6 * 60 + 23.2 },
} as const;

export const ECLIPSE_2027_CREDIT = "Eclipse Predictions by Fred Espenak, NASA's GSFC";
export const ECLIPSE_2027_SOURCE_URL = "https://eclipse.gsfc.nasa.gov/SEbeselm/SEbeselm2001/SE2027Aug02Tbeselm.html";

export interface EclipsePlace {
  id: string;
  name: string;
  country: string;
  /** Geodetic latitude and east longitude of the city centre, degrees (approximate). */
  latDeg: number;
  lonDeg: number;
}

/**
 * Places along the path, west to east, then three cities just outside it (Aswan lies about
 * 19 km south of NASA's southern limit). Their circumstances
 * are computed from the elements, not copied; the tests check which of them see totality.
 */
export const ECLIPSE_2027_PLACES: readonly EclipsePlace[] = [
  { id: "cadiz", name: "Cádiz", country: "Spain", latDeg: 36.5271, lonDeg: -6.2886 },
  { id: "tarifa", name: "Tarifa", country: "Spain", latDeg: 36.0143, lonDeg: -5.6044 },
  { id: "malaga", name: "Málaga", country: "Spain", latDeg: 36.7213, lonDeg: -4.4214 },
  { id: "gibraltar", name: "Gibraltar", country: "UK", latDeg: 36.1408, lonDeg: -5.3536 },
  { id: "tangier", name: "Tangier", country: "Morocco", latDeg: 35.7595, lonDeg: -5.834 },
  { id: "oran", name: "Oran", country: "Algeria", latDeg: 35.6971, lonDeg: -0.6308 },
  { id: "sfax", name: "Sfax", country: "Tunisia", latDeg: 34.7406, lonDeg: 10.7603 },
  { id: "benghazi", name: "Benghazi", country: "Libya", latDeg: 32.1167, lonDeg: 20.0667 },
  { id: "sohag", name: "Sohag", country: "Egypt", latDeg: 26.5569, lonDeg: 31.6948 },
  { id: "luxor", name: "Luxor", country: "Egypt", latDeg: 25.6872, lonDeg: 32.6396 },
  { id: "jeddah", name: "Jeddah", country: "Saudi Arabia", latDeg: 21.4858, lonDeg: 39.1925 },
  { id: "mecca", name: "Mecca", country: "Saudi Arabia", latDeg: 21.4225, lonDeg: 39.8262 },
  { id: "bosaso", name: "Bosaso", country: "Somalia", latDeg: 11.2842, lonDeg: 49.1816 },
  { id: "seville", name: "Seville", country: "Spain", latDeg: 37.3891, lonDeg: -5.9845 },
  { id: "cairo", name: "Cairo", country: "Egypt", latDeg: 30.0444, lonDeg: 31.2357 },
  { id: "aswan", name: "Aswan", country: "Egypt", latDeg: 24.0889, lonDeg: 32.8998 },
];
