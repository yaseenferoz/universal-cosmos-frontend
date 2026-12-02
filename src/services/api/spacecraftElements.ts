import type { OrbitMeanElements, SpacecraftElements } from "../../types/celestial";
import { CelestialApiError } from "./errors";
import { record } from "./validation";

function invalid(field: string): never {
  throw new CelestialApiError(`The celestial API returned invalid orbital elements (${field}).`);
}
function finite(value: unknown, field: string, min = -Infinity, max = Infinity): number {
  if (typeof value !== "number" || !Number.isFinite(value) || value < min || value > max) invalid(field);
  return value;
}
function text(value: unknown, field: string, maxLength = 200): string {
  if (typeof value !== "string" || !value.trim() || value.length > maxLength) invalid(field);
  return value;
}

/** Validate the backend's `/spacecraft/:id/elements` payload (SGP4 mean elements from CelesTrak). */
export function parseSpacecraftElements(data: unknown): SpacecraftElements {
  const body = record(data, "orbital elements");
  const raw = record(body.omm, "orbital elements");
  const epoch = text(raw.EPOCH, "EPOCH", 40);
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,9})?$/.test(epoch)) invalid("EPOCH");
  const epochMs = Date.parse(`${epoch}Z`);
  if (!Number.isFinite(epochMs)) invalid("EPOCH");
  const omm: OrbitMeanElements = {
    OBJECT_NAME: text(raw.OBJECT_NAME, "OBJECT_NAME", 100),
    OBJECT_ID: text(raw.OBJECT_ID, "OBJECT_ID", 20),
    EPOCH: epoch,
    MEAN_MOTION: finite(raw.MEAN_MOTION, "MEAN_MOTION", 1e-6, 20),
    ECCENTRICITY: finite(raw.ECCENTRICITY, "ECCENTRICITY", 0, 0.999999),
    INCLINATION: finite(raw.INCLINATION, "INCLINATION", 0, 180),
    RA_OF_ASC_NODE: finite(raw.RA_OF_ASC_NODE, "RA_OF_ASC_NODE", 0, 360),
    ARG_OF_PERICENTER: finite(raw.ARG_OF_PERICENTER, "ARG_OF_PERICENTER", 0, 360),
    MEAN_ANOMALY: finite(raw.MEAN_ANOMALY, "MEAN_ANOMALY", 0, 360),
    NORAD_CAT_ID: finite(raw.NORAD_CAT_ID, "NORAD_CAT_ID", 1),
    ELEMENT_SET_NO: finite(raw.ELEMENT_SET_NO, "ELEMENT_SET_NO", 0),
    REV_AT_EPOCH: finite(raw.REV_AT_EPOCH, "REV_AT_EPOCH", 0),
    BSTAR: finite(raw.BSTAR, "BSTAR"),
    MEAN_MOTION_DOT: finite(raw.MEAN_MOTION_DOT, "MEAN_MOTION_DOT"),
    MEAN_MOTION_DDOT: finite(raw.MEAN_MOTION_DDOT, "MEAN_MOTION_DDOT"),
  };
  const source = record(body.source, "orbital element source");
  if (typeof body.stale !== "boolean") invalid("stale");
  return {
    noradCatalogId: omm.NORAD_CAT_ID,
    objectName: omm.OBJECT_NAME,
    epochMs,
    omm,
    stale: body.stale,
    source: {
      provider: text(source.provider, "source provider", 100),
      url: text(source.url, "source url", 500),
      retrievedAt: text(source.retrievedAt, "source retrievedAt", 40),
    },
  };
}
