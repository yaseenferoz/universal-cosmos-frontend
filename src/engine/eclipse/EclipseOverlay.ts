import {
  BufferGeometry,
  DataTexture,
  DoubleSide,
  Float32BufferAttribute,
  Group,
  LineBasicMaterial,
  LineSegments,
  Mesh,
  MeshBasicMaterial,
  MultiplyBlending,
  Points,
  PointsMaterial,
  Quaternion,
  RGBAFormat,
  Vector3,
  type Object3D,
} from "three";
import type { BesselianElements, GeographicPoint } from "./besselian";
import { totalityPath } from "./besselian";
import { bodyDirection, ECLIPSE_DELTA_T_SECONDS, geographicOf } from "./eclipseShadow";

/** Drawn this far above the mean surface (the clouds are at 12 km), km. */
const OVERLAY_HEIGHT_KM = 16;
/** Path sampling, seconds of shadow travel: about 15–60 km along the track. */
const PATH_STEP_S = 20;

/** Points of a path side, as body-fixed positions at `radius`; null where the limit is off the globe. */
function pathPositions(points: readonly (GeographicPoint | null)[], radius: number): (Vector3 | null)[] {
  return points.map((point) => (point ? bodyDirection(point.latDeg, point.lonDeg).multiplyScalar(radius) : null));
}

/** Segments between consecutive known points of one polyline. */
function polylineSegments(points: readonly (Vector3 | null)[]): Float32Array {
  const values: number[] = [];
  for (let i = 1; i < points.length; i++) {
    const a = points[i - 1];
    const b = points[i];
    if (a && b) values.push(a.x, a.y, a.z, b.x, b.y, b.z);
  }
  return new Float32Array(values);
}

/** The band between the two limits: two triangles per step where both limits are known at both ends. */
function bandTriangles(north: readonly (Vector3 | null)[], south: readonly (Vector3 | null)[]): Float32Array {
  const values: number[] = [];
  for (let i = 1; i < north.length; i++) {
    const n0 = north[i - 1], s0 = south[i - 1], n1 = north[i], s1 = south[i];
    if (!n0 || !s0 || !n1 || !s1) continue;
    values.push(n0.x, n0.y, n0.z, s0.x, s0.y, s0.z, n1.x, n1.y, n1.z);
    values.push(n1.x, n1.y, n1.z, s0.x, s0.y, s0.z, s1.x, s1.y, s1.z);
  }
  return new Float32Array(values);
}

/** A small ring for the place marker (drawn at a fixed size on screen). */
function ringTexture(): DataTexture {
  const size = 32;
  const data = new Uint8Array(size * size * 4);
  for (let y = 0; y < size; y++)
    for (let x = 0; x < size; x++) {
      const r = Math.hypot(x + 0.5 - size / 2, y + 0.5 - size / 2) / (size / 2);
      const ring = Math.max(0, 1 - Math.abs(r - 0.68) / 0.16);
      const dot = r < 0.2 ? 1 : 0;
      const alpha = Math.min(1, ring + dot);
      const index = (y * size + x) * 4;
      data[index] = 255;
      data[index + 1] = 236;
      data[index + 2] = 186;
      data[index + 3] = Math.round(alpha * 255);
    }
  const texture = new DataTexture(data, size, size, RGBAFormat);
  texture.needsUpdate = true;
  return texture;
}

/**
 * The path of totality drawn on Earth: the band between NASA's northern and southern limits,
 * computed from the published Besselian elements (besselian.ts), its edges and central line, and a
 * marker for the chosen place. It is a child of the globe's spinning surface, so it turns with the
 * Earth; positions are geodetic latitude and longitude on the display sphere, the way the globe's
 * maps are drawn. Shown only while the eclipse panel is open.
 */
export class EclipseOverlay {
  readonly group = new Group();
  private readonly band: Mesh<BufferGeometry, MeshBasicMaterial>;
  private readonly edges: LineSegments<BufferGeometry, LineBasicMaterial>;
  private readonly central: LineSegments<BufferGeometry, LineBasicMaterial>;
  private readonly marker: Points<BufferGeometry, PointsMaterial>;
  private readonly radius: number;

  constructor(private readonly surface: Object3D, displayRadius: number, radiusKm: number, elements: BesselianElements) {
    this.radius = displayRadius * (1 + OVERLAY_HEIGHT_KM / radiusKm);
    const path = totalityPath(elements, ECLIPSE_DELTA_T_SECONDS, PATH_STEP_S);
    const north = pathPositions(path.north, this.radius);
    const south = pathPositions(path.south, this.radius);
    const centre = pathPositions(path.central, this.radius);

    const bandGeometry = new BufferGeometry();
    bandGeometry.setAttribute("position", new Float32BufferAttribute(bandTriangles(north, south), 3));
    // The fill multiplies the ground by a warm tint instead of veiling it, so the Moon's umbra,
    // which fills the path, stays black inside it; the edges carry the outline.
    this.band = new Mesh(bandGeometry, new MeshBasicMaterial({
      color: "#ffc45c", transparent: true, opacity: 0.5, blending: MultiplyBlending, premultipliedAlpha: true,
      side: DoubleSide, depthWrite: false, toneMapped: false,
    }));

    const edgeGeometry = new BufferGeometry();
    const edgeValues = new Float32Array([...polylineSegments(north), ...polylineSegments(south)]);
    edgeGeometry.setAttribute("position", new Float32BufferAttribute(edgeValues, 3));
    this.edges = new LineSegments(edgeGeometry, new LineBasicMaterial({
      color: "#ffd78a", transparent: true, opacity: 0.9, depthWrite: false, toneMapped: false,
    }));

    const centralGeometry = new BufferGeometry();
    centralGeometry.setAttribute("position", new Float32BufferAttribute(polylineSegments(centre), 3));
    this.central = new LineSegments(centralGeometry, new LineBasicMaterial({
      color: "#fff4d6", transparent: true, opacity: 0.45, depthWrite: false, toneMapped: false,
    }));

    const markerGeometry = new BufferGeometry();
    markerGeometry.setAttribute("position", new Float32BufferAttribute([0, 0, 0], 3));
    this.marker = new Points(markerGeometry, new PointsMaterial({
      size: 18, sizeAttenuation: false, map: ringTexture(), transparent: true, depthWrite: false, toneMapped: false,
    }));
    this.marker.visible = false;

    for (const [object, order] of [[this.band, 3], [this.central, 4], [this.edges, 4], [this.marker, 5]] as const) {
      object.renderOrder = order;
      object.frustumCulled = false;
      this.group.add(object);
    }
    this.group.name = "eclipse-path";
    this.group.visible = false;
    surface.add(this.group);
  }

  set visible(visible: boolean) {
    this.group.visible = visible;
  }

  get visible(): boolean {
    return this.group.visible;
  }

  /** Marks a place (geodetic degrees), or removes the marker. */
  setPlace(place: GeographicPoint | null): void {
    if (!place || !Number.isFinite(place.latDeg) || !Number.isFinite(place.lonDeg)) {
      this.marker.visible = false;
      return;
    }
    const position = bodyDirection(place.latDeg, place.lonDeg).multiplyScalar(this.radius);
    const attribute = this.marker.geometry.getAttribute("position");
    attribute.setXYZ(0, position.x, position.y, position.z);
    attribute.needsUpdate = true;
    this.marker.visible = true;
  }

  /** The geographic point under a world-space hit on the globe. */
  geographicAt(worldPoint: Vector3): GeographicPoint {
    return geographicOf(this.surface.worldToLocal(worldPoint.clone()));
  }

  /** Where a geographic point faces, in world axes, from the globe's centre (unit vector). */
  worldDirection(latDeg: number, lonDeg: number, target = new Vector3()): Vector3 {
    return bodyDirection(latDeg, lonDeg, target).applyQuaternion(this.surface.getWorldQuaternion(new Quaternion()));
  }

  dispose(): void {
    this.surface.remove(this.group);
    this.band.geometry.dispose();
    this.band.material.dispose();
    this.edges.geometry.dispose();
    this.edges.material.dispose();
    this.central.geometry.dispose();
    this.central.material.dispose();
    this.marker.geometry.dispose();
    this.marker.material.map?.dispose();
    this.marker.material.dispose();
  }
}
