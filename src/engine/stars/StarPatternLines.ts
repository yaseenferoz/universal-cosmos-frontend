import {
  AdditiveBlending, BufferAttribute, BufferGeometry, LineBasicMaterial, LineSegments, MathUtils, Vector3,
} from "three";
import type { StarCatalog } from "../../data/stars/starCatalog";
import { patternSegments } from "../../data/stars/starPatterns";

/** The patterns are figures seen from home: fully drawn within this distance of the Sun (pc)… */
const SHOWN_WITHIN_PC = 3;
/** …and gone beyond this one, where the same stars no longer line up that way. */
const GONE_BEYOND_PC = 12;
const OPACITY = 0.3;

/**
 * Lines joining the stars of a few familiar patterns (data/stars/starPatterns.ts), drawn while
 * the star map runs through time so that their changing shapes can be seen. The ends are the
 * catalogue stars' own positions, so the lines move with the stars.
 */
export class StarPatternLines {
  readonly lines: LineSegments<BufferGeometry, LineBasicMaterial>;
  private readonly ends: Int32Array;
  private readonly positions: Float32Array;

  constructor(private readonly catalog: StarCatalog) {
    this.ends = Int32Array.from(patternSegments(catalog));
    this.positions = new Float32Array(this.ends.length * 3);
    const geometry = new BufferGeometry();
    geometry.setAttribute("position", new BufferAttribute(this.positions, 3));
    this.lines = new LineSegments(geometry, new LineBasicMaterial({
      color: 0x9fbcff, transparent: true, opacity: 0, blending: AdditiveBlending, depthTest: false, depthWrite: false,
    }));
    this.lines.frustumCulled = false;
    this.lines.renderOrder = -999;
    this.lines.visible = false;
  }

  /** Line ends relative to the floating origin (after the stars move or the origin changes). */
  rebase(origin: Vector3): void {
    const source = this.catalog.positions;
    for (let k = 0; k < this.ends.length; k++) {
      const star = this.ends[k];
      this.positions[k * 3] = source[star * 3] - origin.x;
      this.positions[k * 3 + 1] = source[star * 3 + 1] - origin.y;
      this.positions[k * 3 + 2] = source[star * 3 + 2] - origin.z;
    }
    this.lines.geometry.getAttribute("position").needsUpdate = true;
  }

  /** `strength` 0–1 (whether the sky is being run through time), faded with distance from the Sun. */
  setVisibility(strength: number, fromSunPc: number): void {
    const opacity = OPACITY * strength * (1 - MathUtils.smoothstep(fromSunPc, SHOWN_WITHIN_PC, GONE_BEYOND_PC));
    this.lines.material.opacity = opacity;
    this.lines.visible = opacity > 0.003;
  }

  dispose(): void {
    this.lines.geometry.dispose();
    this.lines.material.dispose();
  }
}
