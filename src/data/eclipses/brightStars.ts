/**
 * The brightest stars that can show in a darkened sky, for the eclipse view. Positions are ICRS
 * J2000 right ascension and declination in degrees and V magnitudes, from SIMBAD (CDS, via the
 * CfA mirror, queried 29 December 2026). Proper motion is left out (under 0.02° by 2027).
 * Acrux and the Centaurs are not listed: on eclipse day they are 91° to 104° from the Sun, and
 * the sky view reaches at most 63° from the Sun (its corners), so they never fall within it.
 */
export interface BrightStar {
  id: string;
  name: string;
  raDeg: number;
  decDeg: number;
  magnitude: number;
}

export const ECLIPSE_BRIGHT_STARS: readonly BrightStar[] = [
  { id: "sirius", name: "Sirius", raDeg: 101.287155, decDeg: -16.716116, magnitude: -1.46 },
  { id: "canopus", name: "Canopus", raDeg: 95.987958, decDeg: -52.695661, magnitude: -0.74 },
  { id: "arcturus", name: "Arcturus", raDeg: 213.9153, decDeg: 19.182409, magnitude: -0.05 },
  { id: "vega", name: "Vega", raDeg: 279.234735, decDeg: 38.783689, magnitude: 0.03 },
  { id: "capella", name: "Capella", raDeg: 79.172328, decDeg: 45.997991, magnitude: 0.08 },
  { id: "rigel", name: "Rigel", raDeg: 78.634467, decDeg: -8.201638, magnitude: 0.13 },
  { id: "procyon", name: "Procyon", raDeg: 114.825498, decDeg: 5.224988, magnitude: 0.37 },
  { id: "betelgeuse", name: "Betelgeuse", raDeg: 88.792939, decDeg: 7.407064, magnitude: 0.42 },
  { id: "achernar", name: "Achernar", raDeg: 24.428523, decDeg: -57.236753, magnitude: 0.46 },
  { id: "altair", name: "Altair", raDeg: 297.695827, decDeg: 8.868321, magnitude: 0.76 },
  { id: "aldebaran", name: "Aldebaran", raDeg: 68.980163, decDeg: 16.509302, magnitude: 0.86 },
  { id: "antares", name: "Antares", raDeg: 247.351915, decDeg: -26.432003, magnitude: 0.91 },
  { id: "spica", name: "Spica", raDeg: 201.298247, decDeg: -11.161319, magnitude: 0.97 },
  { id: "pollux", name: "Pollux", raDeg: 116.328958, decDeg: 28.026199, magnitude: 1.14 },
  { id: "fomalhaut", name: "Fomalhaut", raDeg: 344.412693, decDeg: -29.622237, magnitude: 1.16 },
  { id: "deneb", name: "Deneb", raDeg: 310.35798, decDeg: 45.280339, magnitude: 1.25 },
  { id: "regulus", name: "Regulus", raDeg: 152.092962, decDeg: 11.967209, magnitude: 1.4 },
  { id: "adhara", name: "Adhara", raDeg: 104.656453, decDeg: -28.972086, magnitude: 1.5 },
  { id: "castor", name: "Castor", raDeg: 113.649472, decDeg: 31.888282, magnitude: 1.58 },
  { id: "bellatrix", name: "Bellatrix", raDeg: 81.282764, decDeg: 6.349703, magnitude: 1.64 },
];
