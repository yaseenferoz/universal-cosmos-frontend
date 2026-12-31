import { AdditiveBlending, BackSide, Color, ConeGeometry, Mesh, ShaderMaterial, Vector3 } from "three";
import type { Quality } from "../../types/celestial";

/** False colour for radio waves (invisible to the eye). */
const RADIO_FALSE_COLOUR = new Color(0.45, 0.58, 1.0);
/**
 * Ray-march samples through each beam, by quality (phones on automatic quality take the medium
 * count). Fewer samples leave more of the dither's grain; the beam's shape is the same.
 */
const BEAM_STEPS: Record<Quality, number> = { low: 12, medium: 20, high: 32, auto: 32 };
const MOBILE_AUTO_STEPS = 20;

export function beamSteps(quality: Quality, mobile: boolean): number {
  return quality === "auto" && mobile ? MOBILE_AUTO_STEPS : BEAM_STEPS[quality];
}
/** The bounding cone is this much wider than the beam, so its soft edge is not cut. */
const BOUND_WIDER = 1.35;
const MAX_BOUND_RAD = (88 * Math.PI) / 180;
/** Sub-beams in the conal ring (illustrative; Deshpande & Rankin 1999 count 20 in B0943+10). */
const SUB_BEAMS = 16;

/**
 * One radio beam, in km, opening along +Y from the star's centre: radio waves emitted along the
 * open field lines from about the emission radius outward, filling a cone of half-width ρ. The
 * glow drawn is the waves' energy density (∝ 1/r² as they spread), integrated along each pixel's
 * line of sight through the cone, so it fades as a real searchlight beam in haze would.
 *
 * Across the beam: a core and a hollow cone (Rankin's core-and-cone picture of pulse profiles),
 * the cone broken into drifting sub-beams (the "carousel" of Ruderman & Sutherland 1975). Their
 * relative strengths, and the false colour, are illustrative. Near the emission radius the beam
 * is narrower (2/3 ρ), as the field lines there have not yet fanned out.
 */
export function createBeam(rhoRad: number, emissionKm: number, lengthKm: number, starKm: number, schwarzschildKm: number, steps = BEAM_STEPS.high): Mesh<ConeGeometry, ShaderMaterial> {
  const bound = Math.min(rhoRad * BOUND_WIDER, MAX_BOUND_RAD);
  // A closed cone, apex at the origin, opening along +Y; drawn from inside (back faces), so each
  // pixel it covers is marched once, wherever the camera is.
  const geometry = new ConeGeometry(Math.tan(bound) * lengthKm * 1.02, lengthKm * 1.02, 64, 1, false);
  geometry.translate(0, -lengthKm * 0.51, 0).rotateX(Math.PI);
  const material = new ShaderMaterial({
    defines: { STEPS: Math.max(4, Math.round(steps)), SUB_BEAMS: `${SUB_BEAMS}.0` },
    uniforms: {
      cameraLocal: { value: new Vector3(0, 0, 1e4) },
      rho: { value: rhoRad }, cosBound: { value: Math.cos(bound) }, emissionKm: { value: emissionKm }, lengthKm: { value: lengthKm },
      starKm: { value: starKm }, rsKm: { value: schwarzschildKm }, strength: { value: 1 }, drift: { value: 0 }, colour: { value: RADIO_FALSE_COLOUR },
    },
    vertexShader: /* glsl */ `
      varying vec3 vLocal;
      void main() {
        vLocal = position;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }`,
    fragmentShader: /* glsl */ `
      uniform vec3 cameraLocal, colour;
      uniform float rho, cosBound, emissionKm, lengthKm, starKm, rsKm, strength, drift;
      varying vec3 vLocal;
      float profile(float x, float phi) {
        float core = exp(-x * x / 0.09);
        float ring = exp(-(x - 0.8) * (x - 0.8) / 0.02);
        return 0.45 * core + ring * (0.72 + 0.28 * cos(SUB_BEAMS * phi + drift));
      }
      void main() {
        vec3 o = cameraLocal;
        vec3 d = normalize(vLocal - cameraLocal);
        // Inside the ball of the beam's length...
        float bq = dot(o, d);
        float disc = bq * bq - (dot(o, o) - lengthKm * lengthKm);
        if (disc <= 0.0) discard;
        float t0 = max(0.0, -bq - sqrt(disc)), t1 = -bq + sqrt(disc);
        // ...and inside the bounding cone's upper nappe: (p.y)² ≥ cos² |p|², p.y ≥ 0.
        float k = cosBound * cosBound;
        float a = d.y * d.y - k;
        a = abs(a) < 1e-6 ? 1e-6 : a;
        float b = 2.0 * (o.y * d.y - k * bq), c = o.y * o.y - k * dot(o, o);
        float dc = b * b - 4.0 * a * c;
        if (dc <= 0.0) discard;
        float r0 = (-b - sqrt(dc)) / (2.0 * a), r1 = (-b + sqrt(dc)) / (2.0 * a);
        if (a < 0.0) {
          // Inside between the roots (one nappe only).
          float near = min(r0, r1), far = max(r0, r1);
          if (o.y + 0.5 * (near + far) * d.y < 0.0) discard;
          t0 = max(t0, near); t1 = min(t1, far);
        } else if (d.y > 0.0) t0 = max(t0, max(r0, r1));
        else t1 = min(t1, min(r0, r1));
        // The star hides the beam behind it, out to the edge of its light-bent disk as seen from here
        // (impact parameter b_max √(1 − Rs/D)); light from behind is not itself bent.
        if (bq < 0.0 && dot(o, o) - bq * bq < starKm * starKm * (1.0 - rsKm / length(o))) t1 = min(t1, -bq);
        if (t1 <= t0) discard;
        float dt = (t1 - t0) / float(STEPS);
        // Interleaved gradient noise spreads the sampling, so no banding.
        float jitter = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))));
        float sum = 0.0;
        for (int i = 0; i < STEPS; i++) {
          vec3 p = o + d * (t0 + (float(i) + jitter) * dt);
          float r = length(p);
          float theta = acos(clamp(p.y / r, -1.0, 1.0));
          float width = rho * (1.0 - emissionKm / (3.0 * max(r, emissionKm)));
          float radial = smoothstep(0.55 * emissionKm, emissionKm, r) * (emissionKm * emissionKm) / (r * r)
            * (1.0 - smoothstep(0.6 * lengthKm, lengthKm, r));
          sum += profile(theta / width, atan(p.z, p.x)) * radial;
        }
        // Normalised by the path across the beam near its start (≈ 2 r ρ), so all beams start alike.
        float glow = strength * sum * dt / (emissionKm * rho);
        gl_FragColor = vec4(colour * glow, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
    blending: AdditiveBlending, transparent: true, depthTest: false, depthWrite: false, side: BackSide,
  });
  const beam = new Mesh(geometry, material);
  beam.frustumCulled = false;
  return beam;
}
