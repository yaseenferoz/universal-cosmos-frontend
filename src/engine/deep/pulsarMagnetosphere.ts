import { AdditiveBlending, BufferGeometry, Color, Float32BufferAttribute, LineSegments, ShaderMaterial, Vector3 } from "three";

/** Planes of closed field lines about the magnetic axis, with open lines between them. */
const AZIMUTHS = 6;
/** Successive closed lines reach this many times farther out. */
const LINE_SPACING = 1.75;
const SEGMENTS = 120;
const LINE_COLOUR = new Color(0.62, 0.72, 1.0);
const OPEN_LINE_STRENGTH = 0.25;
/** Lines fade within about 12° of the magnetic axis (sine of that angle). */
const AXIS_FADE_SIN = 0.2;
/** Field lines are drawn out to the light cylinder or this many view scales, whichever is nearer. */
const FIELD_LINES_WITHIN = 8;
const LINE_OPACITY = 0.22;
/**
 * Lines are at full opacity for a close-up framed this wide (km) or wider; closer framings dim
 * them by (view / this)^0.6, matching the fall-off with radius, so a dipole looks the same on screen.
 */
const FULL_OPACITY_VIEW_KM = 1500;

/**
 * Dipole field lines about the magnetic axis (+Y), in km: r = L sin²θ, θ from the axis. Closed
 * lines from L = 1.6 R out to the last closed line, which touches the light cylinder (L = R_LC);
 * open lines leave the polar caps (inside θ_pc = asin √(R/R_LC)) and are drawn to the light
 * cylinder. A static dipole is the standard picture well inside the light cylinder; near and
 * beyond it the real field is swept back into the pulsar wind, which is not drawn.
 *
 * A slowly spinning star's light cylinder lies far outside the view (RX J1856.5-3754's is
 * 340,000 km away): lines are then drawn only out to `reachKm`, since the many larger ones would
 * leave the surface within a few degrees of the poles and bunch into a bright fan there. Returns
 * segment pairs and a brightness per vertex (fainter where the field is weaker).
 */
export function dipoleFieldLines(starKm: number, lightCylinderKm: number, reachKm = Infinity): { positions: Float32Array; strength: Float32Array } {
  const positions: number[] = [], strength: number[] = [];
  const point = (radius: number, theta: number, phi: number, sign: number) =>
    [radius * Math.sin(theta) * Math.cos(phi), sign * radius * Math.cos(theta), radius * Math.sin(theta) * Math.sin(phi)];
  const brightness = (radius: number) => Math.min(1, (3 * starKm / radius) ** 0.6);
  const addLine = (shell: number, from: number, to: number, phi: number, sign: number, fadeTo: number) => {
    for (let i = 0; i < SEGMENTS; i++) {
      for (const k of [i, i + 1]) {
        const theta = from + ((to - from) * k) / SEGMENTS;
        const radius = shell * Math.sin(theta) ** 2;
        positions.push(...point(radius, theta, phi, sign));
        // Open lines fade out towards the light cylinder, and are fainter: for slow pulsars their
        // polar caps are tiny and the lines bunch into one.
        const fade = fadeTo > 0 ? OPEN_LINE_STRENGTH * (1 - Math.max(0, Math.min(1, (radius / fadeTo - 0.7) / 0.3))) : 1;
        // Near the magnetic axis every line leaves almost radially and they pile up; fade them there.
        strength.push(brightness(radius) * fade * Math.min(1, Math.sin(theta) / AXIS_FADE_SIN));
      }
    }
  };
  const outer = Math.min(lightCylinderKm, reachKm), reachesCylinder = lightCylinderKm <= reachKm;
  const shells: number[] = [];
  for (let shell = starKm * 1.6; shell < outer; shell *= LINE_SPACING) shells.push(shell);
  if (reachesCylinder) shells.push(lightCylinderKm);
  for (let a = 0; a < AZIMUTHS; a++) {
    const phi = ((a + 0.25) / AZIMUTHS) * Math.PI * 2;
    for (const shell of shells) {
      const foot = Math.asin(Math.sqrt(starKm / shell));
      addLine(shell, foot, Math.PI - foot, phi, 1, 0);
    }
    // Open lines from inside each polar cap, out to the light cylinder (when it is in reach).
    if (!reachesCylinder) continue;
    const cap = Math.asin(Math.sqrt(Math.min(1, starKm / lightCylinderKm)));
    for (const fraction of [0.45, 0.85]) {
      const foot = cap * fraction, shell = starKm / Math.sin(foot) ** 2;
      const end = Math.asin(Math.sqrt(Math.min(1, lightCylinderKm / shell)));
      for (const sign of [1, -1]) addLine(shell, foot, end, phi + Math.PI / AZIMUTHS, sign, lightCylinderKm);
    }
  }
  return { positions: new Float32Array(positions), strength: new Float32Array(strength) };
}

/**
 * The field lines, faint and additive, in the magnetic frame, for a close-up framed `viewKm` wide.
 * A vertex behind the star (as seen from the camera, against the star's apparent disk) is hidden.
 */
export function createFieldLines(starKm: number, lightCylinderKm: number, viewKm: number, apparentKm: number, schwarzschildKm: number): LineSegments<BufferGeometry, ShaderMaterial> {
  const { positions, strength } = dipoleFieldLines(starKm, lightCylinderKm, viewKm * FIELD_LINES_WITHIN);
  const opacity = LINE_OPACITY * Math.min(1, (viewKm / FULL_OPACITY_VIEW_KM) ** 0.6);
  const geometry = new BufferGeometry();
  geometry.setAttribute("position", new Float32BufferAttribute(positions, 3));
  geometry.setAttribute("strength", new Float32BufferAttribute(strength, 1));
  const lines = new LineSegments(geometry, new ShaderMaterial({
    uniforms: { cameraLocal: { value: new Vector3(0, 0, 1e4) }, apparentKm: { value: apparentKm }, rsKm: { value: schwarzschildKm }, colour: { value: LINE_COLOUR }, opacity: { value: opacity } },
    vertexShader: /* glsl */ `
      attribute float strength;
      uniform vec3 cameraLocal;
      uniform float apparentKm, rsKm;
      varying float vStrength;
      void main() {
        // Hidden behind the star: the star's centre lies between the camera and the vertex,
        // within the apparent radius of the line of sight.
        vec3 toVertex = position - cameraLocal;
        float along = dot(-cameraLocal, toVertex) / dot(toVertex, toVertex);
        vec3 nearest = cameraLocal + toVertex * clamp(along, 0.0, 1.0);
        float disk = apparentKm * sqrt(max(0.0, 1.0 - rsKm / length(cameraLocal)));
        vStrength = along > 0.0 && along < 1.0 && length(nearest) < disk ? 0.0 : strength;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }`,
    fragmentShader: /* glsl */ `
      uniform vec3 colour;
      uniform float opacity;
      varying float vStrength;
      void main() {
        gl_FragColor = vec4(colour * opacity * vStrength, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
    blending: AdditiveBlending, transparent: true, depthTest: false, depthWrite: false,
  }));
  lines.frustumCulled = false;
  return lines;
}
