import type { ObjectId } from "../types/celestial";
import { imageryFor, type TextureAsset } from "./imagery";

/**
 * Full-resolution surface maps for views from low orbit (Hubble, the ISS, Tiangong), where the
 * standard variants (at most 4096 pixels wide) are magnified many times on screen. Each is the
 * same source image as the body's standard map at its native resolution: sharper, never invented
 * detail. They are large (an 8192 x 4096 map takes ~180 MB of GPU memory with mipmaps), so they
 * load only on capable desktops and only while the camera is close (see closeRangeWanted).
 */
const CLOSE_RANGE: Partial<Record<ObjectId, { url: string; resolution: [number, number] }>> = {
  // scripts/prepare-iss-earth.py; provenance in public/textures/iss-earth-source.json.
  earth: { url: "/textures/iss-earth-day-8192.webp", resolution: [8192, 4096] },
};

/** Requested texture height that selects the close-range map (standard sizes stop at 2048). */
export const CLOSE_RANGE_TEXTURE_SIZE = 4096;

/** The body's surface asset with its high variant replaced by the native-resolution map. */
export function closeRangeSurface(id: ObjectId): TextureAsset | null {
  const base = imageryFor(id).surface;
  const entry = CLOSE_RANGE[id];
  if (!base || !entry) return null;
  return {
    ...base,
    variants: { ...base.variants, high: entry.url },
    resolutions: { ...base.resolutions, high: entry.resolution },
  };
}

export function hasCloseRangeSurface(id: ObjectId): boolean {
  return closeRangeSurface(id) !== null;
}

/**
 * Map height (pixels, pole to pole) at which one texel covers one screen pixel at the surface
 * point nearest the camera: half the circumference over the ground size of a pixel there.
 */
export function neededTextureHeight(radius: number, altitude: number, pixelAngle: number): number {
  return (Math.PI * radius) / (Math.max(altitude, radius * 1e-6) * pixelAngle);
}

/**
 * Whether to use (or keep) the close-range map: when the standard 2048-pixel-high map would be
 * magnified, released again only once a 1024-pixel map would do (so it does not flicker).
 */
export function closeRangeWanted(neededHeight: number, active: boolean): boolean {
  return neededHeight > (active ? 1024 : 2048);
}
