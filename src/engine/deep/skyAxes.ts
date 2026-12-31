import { MathUtils, Vector3 } from "three";

const OBLIQUITY = MathUtils.degToRad(23.4392911);
/** The celestial north pole (J2000) in the engine axes (+X equinox, +Y ecliptic north). */
export const CELESTIAL_NORTH = new Vector3(0, Math.cos(OBLIQUITY), -Math.sin(OBLIQUITY));

/**
 * Directions on the sky at an object seen from the Sun (engine axes): north (toward the celestial
 * pole) and east (increasing right ascension), both perpendicular to `outward`, the unit vector
 * from the Sun to the object. Position angles run from north through east.
 */
export function skyAxes(outward: Vector3): { north: Vector3; east: Vector3 } {
  return {
    north: CELESTIAL_NORTH.clone().addScaledVector(outward, -CELESTIAL_NORTH.dot(outward)).normalize(),
    east: new Vector3().crossVectors(CELESTIAL_NORTH, outward).normalize(),
  };
}
