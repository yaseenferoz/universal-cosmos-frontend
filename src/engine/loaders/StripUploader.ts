import { Box2, DataTexture, LinearFilter, LinearMipmapLinearFilter, Vector2, type Texture, type WebGLRenderer } from "three";

/**
 * Uploads very large decoded images (Earth's 8192 x 4096 close-range map is 128 MB of RGBA) a
 * horizontal strip per frame instead of in one blocking texSubImage2D: on an integrated GPU the
 * single upload stalls the page for ~300 ms. The GPU texture is allocated empty, filled strip by
 * strip, and mipmapped after the last strip; callers keep showing their previous texture until
 * the promise resolves.
 */
export const STRIP_BUDGET_MS = 6;
/** Longest a strip's GPU fence is waited for before the next strip goes anyway (lost context, no fences). */
const FENCE_TIMEOUT_MS = 2000;

/** Next strip height (multiple of 32 rows): scaled towards the time budget, at most 2x per step. */
export function nextStripRows(rows: number, elapsedMs: number, budgetMs = STRIP_BUDGET_MS, min = 32, max = 1024): number {
  const factor = elapsedMs > 0 ? Math.min(2, Math.max(0.5, budgetMs / elapsedMs)) : 2;
  return Math.max(min, Math.min(max, Math.round((rows * factor) / 32) * 32));
}

/** Texture.mipmapsAutoUpdate exists in three r187 but not yet in its type definitions (r183). */
type MipmappedTexture = DataTexture & { mipmapsAutoUpdate: boolean };

interface StripJob {
  source: Texture;
  target: MipmappedTexture;
  width: number;
  height: number;
  row: number;
  rows: number;
  resolve: (texture: Texture) => void;
  reject: (error: Error) => void;
}

function closeImage(texture: Texture): void {
  const image: unknown = texture.image;
  if (typeof ImageBitmap !== "undefined" && image instanceof ImageBitmap) image.close();
  texture.dispose();
}

/**
 * The GPU side of a strip can take far longer than the call that queues it (Chrome converts
 * and copies the pixels in its GPU process, shared by every canvas). Without waiting for it,
 * strips sent from a hidden view's timer piled up there and the next synchronous WebGL call
 * froze the page for over a second. So each strip waits for the previous one's fence.
 */
export class StripUploader {
  private readonly jobs: StripJob[] = [];
  private readonly region = new Box2();
  private readonly position = new Vector2();
  private disposed = false;
  private fence: WebGLSync | null = null;
  private fenceSince = 0;

  constructor(private readonly renderer: WebGLRenderer) {}

  private get gl(): WebGL2RenderingContext | null {
    const gl = (this.renderer as Partial<Pick<WebGLRenderer, "getContext">>).getContext?.() as WebGL2RenderingContext | undefined;
    return gl && typeof gl.fenceSync === "function" ? gl : null;
  }

  /** Whether the GPU has finished the previous strip (non-blocking; WebGL2 fences update between tasks). */
  private previousStripDone(): boolean {
    const fence = this.fence;
    const gl = this.gl;
    if (!fence || !gl) return true;
    if (gl.getSyncParameter(fence, gl.SYNC_STATUS) !== gl.SIGNALED && performance.now() - this.fenceSince < FENCE_TIMEOUT_MS) return false;
    gl.deleteSync(fence);
    this.fence = null;
    return true;
  }

  /** Copy a decoded, not yet uploaded texture to the GPU over several frames (see step). */
  upload(source: Texture): Promise<Texture> {
    if (this.disposed) return Promise.reject(new Error("Texture uploader was disposed."));
    const { width, height } = source.image as { width: number; height: number };
    const target = new DataTexture(null, width, height) as MipmappedTexture;
    // Allocate storage only; the strips provide the pixels.
    target.source.dataReady = false;
    target.colorSpace = source.colorSpace;
    target.wrapS = source.wrapS;
    target.wrapT = source.wrapT;
    target.anisotropy = source.anisotropy;
    target.name = source.name;
    target.flipY = false; // ImageBitmaps are flipped while decoding
    target.minFilter = LinearMipmapLinearFilter;
    target.magFilter = LinearFilter;
    target.generateMipmaps = true;
    target.mipmapsAutoUpdate = false;
    target.needsUpdate = true;
    this.renderer.initTexture(target);
    return new Promise((resolve, reject) => {
      this.jobs.push({ source, target, width, height, row: 0, rows: 128, resolve, reject });
    });
  }

  /** Upload one strip of the oldest job (call once per frame), once the GPU has finished the last one. */
  step(): void {
    const job = this.jobs[0];
    if (!job || !this.previousStripDone()) return;
    const rows = Math.min(job.rows, job.height - job.row);
    const last = job.row + rows >= job.height;
    this.region.min.set(0, job.row);
    this.region.max.set(job.width, job.row + rows);
    this.position.set(0, job.row);
    job.target.mipmapsAutoUpdate = last; // mipmaps once, after the final strip
    const started = performance.now();
    try {
      this.renderer.copyTextureToTexture(job.source, job.target, this.region, this.position);
    } catch (error) {
      this.jobs.shift();
      closeImage(job.source);
      job.target.dispose();
      job.reject(error instanceof Error ? error : new Error("Texture upload failed."));
      return;
    }
    const gl = this.gl;
    if (gl) {
      this.fence = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
      this.fenceSince = performance.now();
    }
    job.row += rows;
    job.rows = nextStripRows(rows, performance.now() - started);
    if (!last) return;
    this.jobs.shift();
    closeImage(job.source);
    job.resolve(job.target);
  }

  get pending(): number {
    return this.jobs.length;
  }

  dispose(): void {
    this.disposed = true;
    if (this.fence) this.gl?.deleteSync(this.fence);
    this.fence = null;
    for (const job of this.jobs.splice(0)) {
      closeImage(job.source);
      job.target.dispose();
      job.reject(new Error("Texture uploader was disposed."));
    }
  }
}
