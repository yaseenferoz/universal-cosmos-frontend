const COMPASS = ["north", "north-east", "east", "south-east", "south", "south-west", "west", "north-west"];

/**
 * Distance (m) and eight-point compass direction from one point to a nearby one on a sphere of
 * `radiusM`, using a local flat (equirectangular) approximation: accurate to well under 1% within
 * a few kilometres, which is all it is used for (a lander beside the arrival point).
 */
export function nearbyOffset(from: { latDeg: number; lonDeg: number }, to: { latDeg: number; lonDeg: number }, radiusM: number): { metres: number; direction: string } {
  const radians = Math.PI / 180;
  const north = (to.latDeg - from.latDeg) * radians * radiusM;
  const east = (((to.lonDeg - from.lonDeg + 540) % 360) - 180) * radians * radiusM * Math.cos(from.latDeg * radians);
  const bearing = (Math.atan2(east, north) / radians + 360) % 360;
  return { metres: Math.hypot(north, east), direction: COMPASS[Math.round(bearing / 45) % 8] };
}
