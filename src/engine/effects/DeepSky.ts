import {
  BackSide,
  Mesh,
  ShaderMaterial,
  SphereGeometry,
  SRGBColorSpace,
  Texture,
  Vector3,
} from "three";
import { fetchImageTexture, type TextureUploader } from "../loaders/ScientificTextureLoader";
import { skyExposureCompensation } from "./skyExposure";
import { J2000_OBLIQUITY } from "./skyOrientation";

/**
 * One map on every device. The glow samples it at about 0.35° per texel and one level finer
 * (glowLevelFor), so a 2048 × 1024 map shows all that a 4096 × 2048 one would: the larger map
 * (2.3 MB, against 0.36 MB) drew the same sky to within 1/255 on average.
 */
const SKY_TEXTURE = "/textures/deep-sky-2048.webp?v=2020ha2";

/** Allow a slow connection longer than a planet map's request. */
const SKY_TIMEOUT_MS = 60_000;

/** Mip level whose texel spans ~0.35 deg (1024 texels around the sky). */
export function glowLevelFor(width: number): number {
  return Math.max(0, Math.log2(Math.max(1, width) / 1024));
}

function releaseTexture(texture: Texture): void {
  texture.dispose();
  const image: unknown = texture.image;
  if (typeof ImageBitmap !== "undefined" && image instanceof ImageBitmap) image.close();
}

/** NASA SVS J2000 Milky Way and enhanced measured H-alpha; body axes remain illustrative. */
export class DeepSky {
  readonly mesh: Mesh<SphereGeometry, ShaderMaterial>;
  private texture: Texture | null = null;
  /**
   * Moves the decoded map to the GPU a strip per frame (set by the engine). Without it the
   * 4096 x 2048 map uploads, with its mipmaps, in one call on first draw.
   */
  uploader: TextureUploader | null = null;
  private requested = false;
  private generation = 0;
  private disposed = false;

  constructor() {
    const material = new ShaderMaterial({
      uniforms: {
        skyMap: { value: null as Texture | null },
        glowLod: { value: 2 },
        visibility: { value: 0 },
        exposureCompensation: { value: 1 },
      },
      vertexShader: `varying vec2 skyUv;
        void main() {
          // The SVS map has RA increasing leftward; mirroring u makes the dome a proper
          // rotation of the equatorial sky (see skyOrientation.ts).
          skyUv = vec2(1.0 - uv.x, uv.y);
          vec4 projected = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
          gl_Position = projected.xyww;
        }`,
      fragmentShader: `uniform sampler2D skyMap;
        uniform float glowLod;
        uniform float visibility;
        uniform float exposureCompensation;
        varying vec2 skyUv;
        void main() {
          // Diffuse Milky Way and dust lanes only. The survey image also contains
          // unresolved faint stars; magnified, they read as grain and soft blobs.
          // Sampling a fixed coarse mip (~0.35 deg per texel, see glowLod) turns them
          // into smooth integrated starlight while keeping degree-scale dust lanes.
          // Stars are drawn as crisp points by the Starfield layer instead.
          // An explicit LOD also removes the mip seam at the u = 0/1 wrap.
          vec3 coarse = textureLod(skyMap, skyUv, glowLod).rgb;
          // One level finer, keep only what is darker than the coarse glow (dust-lane
          // edges); brighter excursions there are mostly faint-star grain.
          vec3 fine = textureLod(skyMap, skyUv, max(glowLod - 1.0, 0.0)).rgb;
          vec3 diffuse = mix(coarse, min(fine, coarse), 0.7);
          // Keep the large-scale cloud structure below the crisp point stars.
          diffuse = diffuse / (vec3(1.0) + diffuse * 2.0);
          gl_FragColor = vec4(diffuse * visibility * exposureCompensation * 0.85, 1.0);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`,
      side: BackSide,
      depthTest: false,
      depthWrite: false,
    });
    this.mesh = new Mesh(new SphereGeometry(1, 32, 16), material);
    this.mesh.renderOrder = -2000;
    // Celestial pole → ecliptic frame: rotate about the equinox (+X) by the obliquity.
    this.mesh.rotation.x = -J2000_OBLIQUITY;
    this.mesh.frustumCulled = false;
    this.mesh.visible = false;
  }

  get ready(): boolean {
    return this.texture !== null;
  }

  /** Starts loading the map (once; later calls do nothing). */
  load(): void {
    if (this.disposed || this.requested) return;
    this.requested = true;
    const generation = ++this.generation;
    const stale = () => this.disposed || generation !== this.generation;
    // Decoded off the main thread (ImageBitmap), then uploaded in strips (a map decoded and
    // uploaded in one go froze the page for a quarter to most of a second at 4096).
    void fetchImageTexture(SKY_TEXTURE, SKY_TIMEOUT_MS).then((decoded) => {
      if (stale()) {
        releaseTexture(decoded);
        return null;
      }
      decoded.colorSpace = SRGBColorSpace;
      return this.uploader ? this.uploader(decoded) : decoded;
    }).then((texture) => {
      if (!texture) return;
      if (stale()) {
        releaseTexture(texture);
        return;
      }
      if (this.texture) releaseTexture(this.texture);
      this.texture = texture;
      this.mesh.material.uniforms.skyMap.value = texture;
      const image = texture.image as { width?: number } | undefined;
      this.mesh.material.uniforms.glowLod.value = glowLevelFor(image?.width ?? 2048);
    }).catch(() => {
      // Keep the fallback star points without retrying the same URL every frame.
    });
  }

  update(cameraPosition: Vector3, visibility: number, exposure = 1, adaptation = 1): void {
    this.mesh.position.copy(cameraPosition);
    this.mesh.material.uniforms.visibility.value = Math.max(0, Math.min(1, visibility));
    this.mesh.material.uniforms.exposureCompensation.value = skyExposureCompensation(exposure) * Math.max(1, Math.min(3, adaptation));
    this.mesh.visible = this.ready;
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.generation++;
    if (this.texture) releaseTexture(this.texture);
    this.mesh.geometry.dispose();
    this.mesh.material.dispose();
  }
}
