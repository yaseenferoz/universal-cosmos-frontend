import type { CelestialObject } from "../../../types/celestial";
import type { BodyParameters } from "./plans";

/** CODATA 2018 Newtonian constant of gravitation, m³ kg⁻¹ s⁻². */
const G = 6.6743e-11;

/** The Moon (GRAIL GM; synchronous rotation), for sessions without a catalogue body. */
export const MOON_DESCENT_BODY: Omit<BodyParameters, "radiusM"> = { id: "moon", gmM3s2: 4.9048695e12, rotationRadS: 2.6617e-6 };

/**
 * GM and spin from the catalogue: GM from the mass (or, where the mass is a placeholder, from the
 * surface gravity times the radius squared) and the signed sidereal rotation period (negative:
 * retrograde). The radius is the exploration's own reference radius.
 */
export function descentBodyFor(object: CelestialObject, radiusM: number): Omit<BodyParameters, "radiusM"> {
  const massKnown = object.massKg > 0 && !object.unmeasured?.includes("mass");
  const gm = massKnown ? G * object.massKg : Math.max(object.gravityMs2, 0.01) * radiusM ** 2;
  const hours = object.notModeled?.includes("rotation") ? 0 : object.rotationPeriodHours;
  return { id: object.id, gmM3s2: gm, rotationRadS: hours ? (2 * Math.PI) / (hours * 3600) : 0 };
}
