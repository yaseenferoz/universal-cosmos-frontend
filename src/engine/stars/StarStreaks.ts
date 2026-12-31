import {
  AdditiveBlending, BufferAttribute, InstancedBufferAttribute, InstancedBufferGeometry, LineSegments, ShaderMaterial, Vector3,
} from "three";

/**
 * Seconds of travel a streak spans. Longer than a frame on purpose: the trail reads as speed
 * (a long-exposure look), and only stars the camera sweeps past quickly grow one.
 */
export const STREAK_SHUTTER_S = 0.12;

/**
 * Motion streaks for fast travel between the stars: each star is also drawn as a line from
 * where it is now to where it appeared `STREAK_SHUTTER_S` earlier, so nearby stars sweep
 * past as trails while distant ones (and the destination ahead) stay points. One instanced
 * draw over the star cloud's own arrays, faded in by streak length on screen.
 */
export class StarStreaks {
  readonly lines: LineSegments<InstancedBufferGeometry, ShaderMaterial>;
  private readonly position: InstancedBufferAttribute;

  /**
   * @param positions star positions relative to the floating origin (the star cloud's array; call `rebased` when it changes)
   * @param absMag absolute magnitude per star
   * @param colors linear RGB per star
   */
  constructor(positions: Float32Array, absMag: Float32Array, colors: Float32Array) {
    const geometry = new InstancedBufferGeometry();
    // Two vertices per streak: z = 0 is the star now, z = 1 the trailing end.
    geometry.setAttribute("position", new BufferAttribute(new Float32Array([0, 0, 0, 0, 0, 1]), 3));
    this.position = new InstancedBufferAttribute(positions, 3);
    geometry.setAttribute("starPosition", this.position);
    geometry.setAttribute("absMag", new InstancedBufferAttribute(absMag, 1));
    geometry.setAttribute("starColor", new InstancedBufferAttribute(colors, 3));
    geometry.instanceCount = absMag.length;
    this.lines = new LineSegments(geometry, new ShaderMaterial({
      uniforms: {
        shutter: { value: new Vector3() },
        magnitudeLimit: { value: 6.5 },
        strength: { value: 0 },
        viewportPx: { value: new Vector3(1, 1, 0) },
      },
      vertexShader: `
        attribute vec3 starPosition;
        attribute float absMag;
        attribute vec3 starColor;
        uniform vec3 shutter, viewportPx;
        uniform float magnitudeLimit, strength;
        varying vec3 vColor;
        void main() {
          vec4 now = modelViewMatrix * vec4(starPosition, 1.0);
          vec4 before = modelViewMatrix * vec4(starPosition + shutter, 1.0);
          float d = max(length(now.xyz), 1e-12);
          float m = absMag + 5.0 * log2(d) * 0.30103 - 5.0;
          float v = exp2(1.3287712 * (magnitudeLimit - m)) * 0.05;
          vec4 a = projectionMatrix * now, b = projectionMatrix * before;
          // Screen length of the streak; one that reaches behind the camera is long.
          float lengthPx = before.z < 0.0 ? length((a.xy / a.w - b.xy / b.w) * viewportPx.xy * 0.5) : 1e4;
          float show = strength * smoothstep(3.0, 16.0, lengthPx);
          if (v * show < 0.015 || now.z > 0.0) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); return; }
          // Bright at the star, fading along the trail.
          vColor = starColor * min(v, 2.0) * show * 0.7 * (1.0 - position.z);
          gl_Position = position.z > 0.5 ? b : a;
        }`,
      fragmentShader: `
        varying vec3 vColor;
        void main() {
          gl_FragColor = vec4(vColor, 1.0);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`,
      blending: AdditiveBlending, transparent: true, depthTest: false, depthWrite: false,
    }));
    this.lines.frustumCulled = false;
    this.lines.renderOrder = -999;
    this.lines.visible = false;
  }

  /** The star cloud re-expressed its positions about a new origin. */
  rebased(): void {
    this.position.clearUpdateRanges();
    this.position.needsUpdate = true;
  }

  /** Magnitudes and colours of stars start … start + count − 1 changed. */
  starsChanged(start: number, count: number): void {
    const geometry = this.lines.geometry;
    for (const [name, size] of [["absMag", 1], ["starColor", 3]] as const) {
      const attribute = geometry.getAttribute(name) as InstancedBufferAttribute;
      attribute.addUpdateRange(start * size, count * size);
      attribute.needsUpdate = true;
    }
  }

  /**
   * Per frame: camera velocity (parsecs per second, smoothed by the caller) and how strongly
   * to show streaks (0 hides them).
   */
  update(velocityPcPerS: Vector3, strength: number, magnitudeLimit: number, widthPx: number, heightPx: number): void {
    const uniforms = this.lines.material.uniforms;
    this.lines.visible = strength > 0.01 && velocityPcPerS.lengthSq() > 0;
    if (!this.lines.visible) return;
    (uniforms.shutter.value as Vector3).copy(velocityPcPerS).multiplyScalar(STREAK_SHUTTER_S);
    uniforms.strength.value = strength;
    uniforms.magnitudeLimit.value = magnitudeLimit;
    (uniforms.viewportPx.value as Vector3).set(widthPx, heightPx, 0);
  }

  dispose(): void {
    this.lines.geometry.dispose();
    this.lines.material.dispose();
  }
}
