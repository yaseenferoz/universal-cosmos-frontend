import {
  besselianTime, localCircumstances, obscurationAt, observerShadow, sunPosition, withinElements,
  type BesselianElements, type LocalCircumstances,
} from "./besselian";

/** A contact instant and how high the Sun stands then (degrees; negative: below the horizon). */
export interface ContactTime {
  utcMs: number;
  sunAltitudeDeg: number;
}

export type EclipseKind = "total" | "partial" | "set" | "none";

/** What one place sees: the kind of eclipse, its contacts and the Sun's height at each. */
export interface ObserverReport {
  kind: EclipseKind;
  circumstances: LocalCircumstances | null;
  partialStart: ContactTime | null;
  maximum: ContactTime | null;
  totalStart: ContactTime | null;
  totalEnd: ContactTime | null;
  partialEnd: ContactTime | null;
}

/** The Sun's altitude for an observer at a UTC instant inside the elements' window (null outside it). */
export function sunAltitudeAt(
  elements: BesselianElements, deltaTSeconds: number, utcMs: number, latDeg: number, lonDeg: number,
): number | null {
  const t = besselianTime(elements, utcMs, deltaTSeconds);
  if (!withinElements(elements, t)) return null;
  return sunPosition(observerShadow(elements, t, deltaTSeconds, latDeg, lonDeg), latDeg).altitudeDeg;
}

/**
 * The eclipse from one place (geodetic degrees, east longitude), from the Besselian elements.
 * "set": the eclipse happens while the Sun is below this horizon throughout. A total eclipse
 * whose maximum is below the horizon counts as partial (or set); refraction is not applied, so
 * contacts within about half a degree of the horizon are uncertain.
 */
export function observerReport(elements: BesselianElements, deltaTSeconds: number, latDeg: number, lonDeg: number): ObserverReport {
  const circumstances = localCircumstances(elements, deltaTSeconds, latDeg, lonDeg);
  const at = (utcMs: number | null): ContactTime | null => {
    if (utcMs === null || !Number.isFinite(utcMs)) return null;
    const altitude = sunAltitudeAt(elements, deltaTSeconds, utcMs, latDeg, lonDeg);
    return altitude === null ? null : { utcMs, sunAltitudeDeg: altitude };
  };
  if (!circumstances)
    return { kind: "none", circumstances: null, partialStart: null, maximum: null, totalStart: null, totalEnd: null, partialEnd: null };
  const report = {
    circumstances,
    partialStart: at(circumstances.partialStartMs),
    maximum: at(circumstances.maximumMs),
    totalStart: at(circumstances.totalStartMs),
    totalEnd: at(circumstances.totalEndMs),
    partialEnd: at(circumstances.partialEndMs),
  };
  const up = (contact: ContactTime | null) => !!contact && contact.sunAltitudeDeg > 0;
  const anyUp = up(report.partialStart) || up(report.maximum) || up(report.partialEnd);
  const kind: EclipseKind = !anyUp ? "set" : circumstances.durationS > 0 && up(report.maximum) ? "total" : "partial";
  return { kind, ...report };
}

export type EclipsePhase = "before" | "partial" | "total" | "after" | "none";

/** Which part of the eclipse a place is in at a UTC instant. */
export function phaseAt(report: ObserverReport, utcMs: number): EclipsePhase {
  const c = report.circumstances;
  if (!c || report.kind === "none" || report.kind === "set") return "none";
  if (c.partialStartMs !== null && utcMs < c.partialStartMs) return "before";
  if (c.partialEndMs !== null && utcMs > c.partialEndMs) return "after";
  if (c.totalStartMs !== null && c.totalEndMs !== null && utcMs >= c.totalStartMs && utcMs <= c.totalEndMs) return "total";
  return "partial";
}

/** Share of the Sun covered for the observer at a UTC instant (0 outside the elements' window). */
export function obscurationNow(
  elements: BesselianElements, deltaTSeconds: number, utcMs: number, latDeg: number, lonDeg: number,
): number {
  const t = besselianTime(elements, utcMs, deltaTSeconds);
  return withinElements(elements, t) ? obscurationAt(observerShadow(elements, t, deltaTSeconds, latDeg, lonDeg)) : 0;
}
