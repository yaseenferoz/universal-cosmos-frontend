import { useSyncExternalStore } from "react";
import { cachedGaiaDetail, gaiaDetailVersion, subscribeGaiaDetails, type GaiaDetail } from "../../data/stars/gaiaStars";
import type { GaiaStarRecord } from "../../data/stars/starCatalog";
import { luminositySolar, LY_PER_PC } from "../../engine/stars/stellarPhysics";
import { formatNumber as format } from "./format";

/** A Gaia star's identifier record, re-rendering when it arrives (undefined until then). */
export function useGaiaDetail(record: GaiaStarRecord | undefined): GaiaDetail | undefined {
  useSyncExternalStore(subscribeGaiaDetails, gaiaDetailVersion);
  return record ? cachedGaiaDetail(record.tier, record.index) : undefined;
}

const signed = (value: number, digits: number) => `${value >= 0 ? "+" : "−"}${Math.abs(value).toFixed(digits)}`;

/** Measured values first (Gaia DR3, Bailer-Jones distances), then the estimates made from them. */
export function gaiaFacts(record: GaiaStarRecord, detail: GaiaDetail | undefined, absMagV: number): { label: string; value: string }[] {
  const distance = record.distancePc;
  const bounds = detail ? ` (${format(detail.distanceLowPc)}–${format(detail.distanceHighPc)} pc)` : "";
  const g = detail?.g ?? record.g, bpRp = detail ? detail.bpRp : record.bpRp;
  const luminosity = luminositySolar(absMagV, record.temperatureK);
  const radius = record.radiusSolar;
  return [
    { label: "Distance from the Sun", value: `${format(distance * LY_PER_PC)} ly · ${format(distance)} pc${bounds}` },
    { label: "Gaia G magnitude", value: g.toFixed(detail ? 3 : 2) },
    { label: "Colour BP−RP", value: bpRp === null ? "Not measured" : bpRp.toFixed(detail ? 3 : 2) },
    { label: record.temperatureFromColour ? "Temperature (from colour)" : "Temperature (Gaia GSP-Phot)", value: `${format(Math.round(record.temperatureK / 10) * 10, 0)} K` },
    { label: "Metallicity [M/H]", value: record.metallicity === null ? "Not measured" : `${signed(record.metallicity, 2)} dex (Gaia GSP-Phot)` },
    { label: "V magnitude (from G)", value: record.vMag.toFixed(2) },
    { label: "Absolute magnitude (est.)", value: absMagV.toFixed(2) },
    { label: "Luminosity (est.)", value: `${format(luminosity, luminosity < 0.01 ? 5 : 2)} × Sun` },
    { label: "Radius (est.)", value: `${format(radius, radius < 0.1 ? 3 : 2)} × Sun` },
  ];
}

export function gaiaProvenance(record: GaiaStarRecord): string {
  return "Measured by ESA's Gaia mission: position (ICRS, epoch J2016.0), G and BP−RP photometry" +
    `${record.temperatureFromColour ? "" : ", temperature"}${record.metallicity === null ? "" : " and metallicity"} from Gaia Data Release 3; ` +
    "distance from Bailer-Jones et al. 2021 (geometric). V is converted from G and BP−RP (Riello et al. 2021); the absolute magnitude, " +
    `luminosity and radius are estimates that remove this explorer's model dust (${record.extinction.toFixed(2)} mag in V).` +
    (record.temperatureFromColour ? " Gaia derived no temperature for this star: it is the typical GSP-Phot temperature of stars of its dereddened colour." : "") +
    (record.ruweHigh ? " Its astrometry fits a single star poorly (RUWE above 1.4), often a sign of an unresolved companion." : "");
}
