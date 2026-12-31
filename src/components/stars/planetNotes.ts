import type { PlanetDescription } from "../../engine/stars/planetAppearance";
import { formatNumber } from "./format";

const times = (value: number) => `${formatNumber(value, value < 10 ? 2 : value < 100 ? 1 : 0)} ×`;

/**
 * How the planet's look was decided, in sentences for the information panel: what was
 * measured, whether it can keep an atmosphere and why, and where it sits against the
 * habitable-zone limits. The numbers are the ones the globe and the landing use.
 */
export function planetNotes(description: PlanetDescription, rockDensityMeasured: boolean): string[] {
  const { size, look, atmosphere, observation, effectiveK, equilibriumK } = description;
  const notes: string[] = [];
  if (observation) notes.push(`${observation.basis === "inferred" ? "Published" : "Measured"}: ${observation.finding} (${observation.reference})`);
  if (effectiveK !== undefined)
    notes.push(`It glows with its own heat: ${Math.round(effectiveK)} K is the effective temperature matching its measured luminosity`
      + `${equilibriumK !== undefined ? `, far above the ${Math.round(equilibriumK)} K its star's light gives` : ""}. Young giants are still hot from their formation.`);
  if (atmosphere && look.atmosphere !== "envelope") {
    const massNote = atmosphere.massFrom === "estimated" ? " (mass estimated from its radius)"
      : atmosphere.massFrom === "minimum" ? " (from its minimum mass; the true value may be higher)" : "";
    const verdict = atmosphere.retention === "kept" ? "it can likely keep an atmosphere"
      : atmosphere.retention === "thin" ? "close to the line: a thin atmosphere at most, as on Mars"
        : "an atmosphere would likely have been stripped";
    notes.push(`Can it keep air? Escape velocity ${formatNumber(atmosphere.escapeKms, 1)} km/s${massNote}. It gets ${times(atmosphere.insolation)} Earth's starlight; `
      + `counting its star's X-rays and UV, ${times(atmosphere.xuvInsolation)} Earth's, against ${times(atmosphere.shoreline)} at the cosmic shoreline `
      + `(Zahnle & Catling 2017): ${verdict}.`);
    if (observation?.atmosphere === "no-thick" && atmosphere.retention === "kept") notes.push("The measurement overrides this estimate: it is drawn without a thick atmosphere.");
    if (look.atmosphere === "thick" && look.kind !== "lava") {
      const place = atmosphere.climate === "beyond-runaway" ? "past the runaway-greenhouse limit, so it is drawn with Venus-like clouds"
        : atmosphere.climate === "temperate" ? "inside both limits, so liquid water is possible; drawn with water clouds" : "beyond the maximum-greenhouse limit, so it is drawn frozen";
      notes.push(`Habitable-zone limits for this star and mass (Kopparapu et al. 2014): oceans boil above ${times(atmosphere.zone.inner)} and freeze below `
        + `${times(atmosphere.zone.outer)} Earth's starlight. At ${times(atmosphere.insolation)} it is ${place}.`);
    }
    if (size.radiusEarth >= 1.5 && !rockDensityMeasured)
      notes.push(`At ${formatNumber(size.radiusEarth, 2)} × Earth's radius it sits at the radius valley: it may be rocky, as drawn, or hold a hydrogen envelope. Only a measured mass can tell.`);
  }
  return notes;
}
