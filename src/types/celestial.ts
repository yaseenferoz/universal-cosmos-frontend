/** Hand-curated catalog IDs with bundled imagery and exploration profiles. */
export type CoreObjectId =
  | "sun"
  | "mercury"
  | "venus"
  | "earth"
  | "moon"
  | "iss"
  | "hubble"
  | "tiangong"
  | "jwst"
  | "voyager-1"
  | "voyager-2"
  | "new-horizons"
  | "parker-solar-probe"
  | "juno-spacecraft"
  | "mars"
  | "jupiter"
  | "saturn"
  | "uranus"
  | "neptune"
  | "phobos"
  | "deimos"
  | "io"
  | "europa"
  | "ganymede"
  | "callisto"
  | "enceladus"
  | "titan"
  | "titania"
  | "mimas"
  | "tethys"
  | "dione"
  | "rhea"
  | "iapetus"
  | "miranda"
  | "ariel"
  | "umbriel"
  | "oberon"
  | "triton"
  | "ceres"
  | "vesta"
  | "bennu";

/**
 * Any catalog object. Generated bodies (JPL satellites, dwarf planets, asteroids and
 * comets) use slug IDs; code that needs per-object assets must handle a missing entry.
 * Synthetic background stars have no IDs.
 */
export type ObjectId = CoreObjectId | (string & {});

export type Quality = "auto" | "low" | "medium" | "high";

export interface CelestialObject {
  id: ObjectId;
  /** Connected identity UUID; display values remain bundled. */
  backendId?: string;
  /** Set when physical/orbital measurements came from the connected backend (its source text). */
  measurementSource?: string;
  name: string;
  category: string;
  description: string;
  parentId: ObjectId | null;
  /** Equatorial radius for planets/Moon; mean for Sun; ISS uses half its reference span. */
  radiusKm: number;
  massKg: number;
  /** Surface gravity; giants use atmospheric reference level. ISS uses zero as N/A, displayed as orbital free fall. */
  gravityMs2: number;
  /** Sidereal orbital period about parent. Zero means not modeled (Sun). */
  orbitalPeriodDays: number;
  /** Signed sidereal rotation: negative indicates retrograde rotation. */
  rotationPeriodHours: number;
  /** Approximate mean distance to parent; not a current measured separation. */
  semiMajorAxisKm: number;
  axialTiltDeg: number;
  color: string;
  source: { label: string; url: string };
  /** Arbitrary display units. Angles are radians; phases are invented for composition. */
  display: {
    radius: number;
    orbitRadius: number;
    initialPhase: number;
    inclination: number;
  };
  facts: { label: string; value: string }[];
  /** Quantities with no published measurement; their numeric fields are display placeholders. */
  unmeasured?: ("radius" | "mass" | "rotation")[];
  /**
   * Quantities the app does not model for this object; their numeric fields are 0. A deep-space
   * craft follows a trajectory (on an escape path it has no orbital period) with an illustrative
   * attitude.
   */
  notModeled?: ("orbitalPeriod" | "rotation")[];
}

export interface SolarSystem {
  id: "solar";
  name: string;
  objectIds: ObjectId[];
  referenceObject: "sun";
  /** Visualization clock origin, not an epoch of measured orbital elements. */
  visualizationEpoch: string;
  model: "illustrative-circular";
  notice: string;
}

export interface ScientificPosition {
  x: number;
  y: number;
  z: number;
  unit: "km";
  referenceObject: ObjectId;
  frame: string;
}

export type EphemerisResult =
  | {
      status: "unavailable";
      objectId: ObjectId;
      epoch: string;
      position: null;
      reason: string;
    }
  | {
      status: "available";
      objectId: ObjectId;
      epoch: string;
      position: ScientificPosition;
      provenance: { source: string; url: string; model: string };
    };

/** Actual backend wire contracts. Adapters normalize these into the domain above. */
export interface BackendObjectSummary {
  id: string;
  slug: string;
  name: string;
  objectType: string;
  description: string | null;
  parentObjectId: string | null;
  catalogue: { name: string; identifier: string | null } | null;
}
export interface ApiPagination {
  page: number;
  pageSize: number;
  total: number;
  totalPages: number;
}
export interface ApiSuccessResponse<T> {
  success: true;
  data: T;
  meta: { source: string; timestamp: string; pagination?: ApiPagination };
}
export type ObjectsResponse = ApiSuccessResponse<BackendObjectSummary[]>;
export type SearchResponse = ObjectsResponse;
export type ObjectResponse = ApiSuccessResponse<
  BackendObjectSummary & {
    physicalProperties: Record<string, unknown> | null;
    orbitalElements: Record<string, unknown>[];
    coordinates: Record<string, unknown>[];
    sources: Record<string, unknown>[];
  }
>;
export type SystemResponse = ApiSuccessResponse<{
  name: string;
  rootObjectId: string;
  objects: BackendObjectSummary[];
}>;
/** Backend windows are TDB vectors, not the normalized UTC single-position contract. */
export type EphemerisResponse = ApiSuccessResponse<{
  objectId: string;
  targetId: string;
  center: string;
  timeScale: "TDB";
  referenceFrame: "ICRF";
  referencePlane: "FRAME";
  correction: "NONE";
  units: { position: "km"; velocity: "km/s"; epoch: "Julian day (TDB)" };
  start: string;
  stop: string;
  step: string;
  samples: {
    julianDateTdb: number;
    calendarDateTdb: string;
    position: { x: number; y: number; z: number };
    velocity: { x: number; y: number; z: number };
  }[];
  source: {
    provider: string;
    sourceUrl: string;
    dataVersion: string | null;
    retrievedAt: string;
    attribution: string;
  };
}>;

export interface RequestOptions {
  signal?: AbortSignal;
}

/**
 * CCSDS Orbit Mean-Elements Message fields used by SGP4, as CelesTrak publishes them:
 * mean elements in the TEME frame with a UTC epoch (no zone designator), angles in degrees,
 * mean motion in rev/day. Meaningful only when propagated with SGP4.
 */
export interface OrbitMeanElements {
  OBJECT_NAME: string;
  OBJECT_ID: string;
  EPOCH: string;
  MEAN_MOTION: number;
  ECCENTRICITY: number;
  INCLINATION: number;
  RA_OF_ASC_NODE: number;
  ARG_OF_PERICENTER: number;
  MEAN_ANOMALY: number;
  NORAD_CAT_ID: number;
  ELEMENT_SET_NO: number;
  REV_AT_EPOCH: number;
  BSTAR: number;
  MEAN_MOTION_DOT: number;
  MEAN_MOTION_DDOT: number;
}

/** Spacecraft with live public orbital elements at the backend (`/spacecraft/:id/elements`). */
export type SpacecraftId = "iss" | "hubble" | "tiangong";

/** A spacecraft's current public orbital elements, with provenance. */
export interface SpacecraftElements {
  noradCatalogId: number;
  objectName: string;
  /** Element epoch, UTC milliseconds since 1970. */
  epochMs: number;
  omm: OrbitMeanElements;
  /** True when the backend could not refresh them and served its last copy. */
  stale: boolean;
  source: { provider: string; url: string; retrievedAt: string };
}

/**
 * Prepared scientific catalogues in their compact formats (paths as published under
 * public/): stars, exoplanet systems, galaxies, nebulae, star clusters, black holes, pulsars and
 * the cosmic web (survey galaxies and the ΛCDM model that fills what no survey measured). Local
 * mode reads the bundled files; HTTP mode reads the backend's versions, rebuilt from its database.
 */
export const CATALOGUE_FILES = [
  "stars/hyg-v41.bin", "stars/hyg-v41-names.json", "stars/hyg-v41-spect.txt", "stars/hyg-v41-motion.bin", "stars/exoplanets.json",
  "stars/gaia-dr3-v9.bin", "stars/gaia-dr3-v10.bin", "stars/gaia-dr3-v11.bin",
  "stars/gaia-dr3-v9-ids.bin", "stars/gaia-dr3-v10-ids.bin", "stars/gaia-dr3-v11-ids.bin",
  "deep/galaxies.bin", "deep/galaxies.json", "deep/nebulae.json", "deep/clusters.json", "deep/black-holes.json", "deep/pulsars.json",
  "deep/web-nearby.bin", "deep/web-boss.bin", "deep/web-model.bin",
] as const;
export type CatalogueFile = (typeof CATALOGUE_FILES)[number];

export interface CelestialService {
  getObjects(options?: RequestOptions): Promise<CelestialObject[]>;
  getObject(
    id: string,
    options?: RequestOptions,
  ): Promise<CelestialObject | null>;
  search(query: string, options?: RequestOptions): Promise<CelestialObject[]>;
  getSystem(id: "solar", options?: RequestOptions): Promise<SolarSystem>;
  getEphemeris(
    id: ObjectId,
    isoDate: string,
    options?: RequestOptions,
  ): Promise<EphemerisResult>;
  /** Raw bytes of a prepared catalogue file (parsed and validated by the data layer). */
  getCatalogueFile(path: CatalogueFile, options?: RequestOptions): Promise<ArrayBuffer>;
  /**
   * `length` bytes of a catalogue file from byte `offset` (an HTTP range request), for files
   * read a record at a time (the Gaia star identifiers). Fails rather than fetch the whole file
   * when the server ignores the range.
   */
  getCatalogueRange(path: CatalogueFile, offset: number, length: number, options?: RequestOptions): Promise<ArrayBuffer>;
  /**
   * Current public orbital elements (live tracking), or null when this data source has none.
   * Local mode makes no network requests and always returns null.
   */
  getSpacecraftElements(id: SpacecraftId, options?: RequestOptions): Promise<SpacecraftElements | null>;
}
