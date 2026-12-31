import { Color, ShaderMaterial } from "three";

/** A star's disk in space: bright, but below full saturation so colour and limb darkening stay visible. */
export const SPACE_STAR_RADIANCE = 1.7;

/**
 * A resolved star: a sphere with linear limb darkening (u = 0.6, solar-like), coloured by the
 * star's temperature. Drawn without depth (painter's order), so background stars stay behind it.
 */
export function createStarBodyMaterial(): ShaderMaterial {
  return new ShaderMaterial({
    uniforms: { starColor: { value: new Color(1, 1, 1) }, radiance: { value: SPACE_STAR_RADIANCE } },
    vertexShader: `varying vec3 vNormalView; varying vec3 vViewPosition;
      void main() {
        vec4 view = modelViewMatrix * vec4(position, 1.0);
        vViewPosition = view.xyz; vNormalView = normalize(normalMatrix * normal);
        gl_Position = projectionMatrix * view;
      }`,
    fragmentShader: `uniform vec3 starColor; uniform float radiance; varying vec3 vNormalView; varying vec3 vViewPosition;
      void main() {
        float mu = max(dot(normalize(vNormalView), normalize(-vViewPosition)), 0.0);
        // Linear limb darkening (u = 0.6, solar-like); photosphere far above display white.
        float limb = 1.0 - 0.6 * (1.0 - mu);
        gl_FragColor = vec4(starColor * radiance * limb, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
    transparent: true, depthTest: false, depthWrite: false,
  });
}
