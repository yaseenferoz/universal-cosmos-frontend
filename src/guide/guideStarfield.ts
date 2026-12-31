/**
 * The guide pages' sky: real stars, and scrolling the page carries the reader toward the star
 * named on <html data-voyage="HIP" data-voyage-name="…">. Decorative (hidden from assistive
 * technology); the caption states the numbers. Skipped without WebGL2, when the browser asks to
 * save data, and on pages with no destination. Reduced motion keeps the view at the Sun.
 */
import { parseStarCatalog, supersedeStars } from "../data/stars/starCatalog";
import { celestialService } from "../services/api";
import { aimForward, StarVoyageRenderer } from "./StarVoyageRenderer";
import { findHipparcos, planVoyage, selectVoyageStars, VOYAGE_LIMIT_MAG, voyageCaption, voyagePosition, type Voyage, type VoyageStars } from "./starVoyage";

const MAX_PIXEL_RATIO = 2;
/** Pointer look-around: how far the view turns, in screen half-widths, at the window's edge. */
const LOOK_RANGE = 0.06;
/** Approach rate of the eased view, per second. */
const EASING = 6;

interface SavedDataConnection { saveData?: boolean }

function wantsReducedData(): boolean {
  return (navigator as Navigator & { connection?: SavedDataConnection }).connection?.saveData === true;
}

const scrollRange = () => document.documentElement.scrollHeight - window.innerHeight;

function scrollProgress(): number {
  const range = scrollRange();
  return range > 1 ? Math.min(1, Math.max(0, window.scrollY / range)) : 0;
}

/**
 * Where the destination sits on screen (normalised device coordinates): in the margin beside
 * the reading column when there is room, otherwise above the middle of the screen.
 */
function destinationPlacement(column: Element | null): [number, number] {
  const width = window.innerWidth;
  const rect = column?.getBoundingClientRect();
  if (rect && width - rect.right >= 160) return [(rect.right + width) / width - 1, 0.35];
  return [0, 0.6];
}

/** Up for the view: ecliptic north, unless the destination lies near the ecliptic pole. */
function voyageUp(voyage: Voyage): number[] {
  return Math.abs(voyage.direction[1]) > 0.95 ? [1, 0, 0] : [0, 1, 0];
}

async function start(): Promise<void> {
  const root = document.documentElement;
  const hip = Number(root.dataset.voyage);
  const name = root.dataset.voyageName ?? "the destination";
  if (!Number.isInteger(hip) || hip <= 0 || wantsReducedData()) return;

  const canvas = document.createElement("canvas");
  canvas.className = "voyage-sky";
  canvas.setAttribute("aria-hidden", "true");
  const gl = canvas.getContext("webgl2", { alpha: false, antialias: false, depth: false, powerPreference: "low-power" });
  if (!gl) return;

  const buffer = await celestialService.getCatalogueFile("stars/hyg-v41.bin");
  const catalog = parseStarCatalog(buffer);
  supersedeStars(catalog);
  const index = findHipparcos(catalog, hip);
  if (index < 0) return;
  const voyage = planVoyage(catalog, index);
  const stars: VoyageStars = selectVoyageStars(catalog, voyage);
  const renderer = new StarVoyageRenderer(gl);
  renderer.upload(stars);

  const caption = document.createElement("p");
  caption.className = "voyage-caption";
  const source = document.createElement("span");
  source.textContent = "Real stars · HYG v4.1 measured positions";
  const status = document.createElement("span");
  caption.append(source, " ", status);
  document.body.prepend(canvas);
  document.body.append(caption);

  const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)");
  const up = voyageUp(voyage);
  const observer = [0, 0, 0];
  let progress = reducedMotion.matches ? 0 : scrollProgress();
  let look = [0, 0], lookTarget = [0, 0];
  let frame = 0, last = 0, lastCaption = "", lost = false;
  let placement: [number, number] = [0, 0];
  const column = document.querySelector(".cosmos-guide");

  const resize = () => {
    const ratio = Math.min(window.devicePixelRatio || 1, MAX_PIXEL_RATIO);
    canvas.width = Math.max(1, Math.round(window.innerWidth * ratio));
    canvas.height = Math.max(1, Math.round(window.innerHeight * ratio));
    placement = destinationPlacement(column);
  };

  const render = (time: number) => {
    frame = 0;
    const seconds = last ? Math.min(0.1, (time - last) / 1000) : 1 / 60;
    last = time;
    const target = reducedMotion.matches ? 0 : scrollProgress();
    const blend = 1 - Math.exp(-EASING * seconds);
    progress += (target - progress) * blend;
    if (Math.abs(target - progress) < 1e-5) progress = target;
    look = look.map((value, axis) => value + (lookTarget[axis] - value) * blend);
    voyagePosition(voyage, progress, observer);

    const ratio = canvas.width / Math.max(1, window.innerWidth);
    // At least 50° across on portrait screens.
    const aspect = canvas.width / canvas.height;
    const verticalFovDeg = aspect >= 1 ? 55 : Math.min(100, (2 * Math.atan(Math.tan((50 * Math.PI) / 360) / aspect) * 180) / Math.PI);
    // The destination, the point the stars stream away from, sits at its placement; the pointer shifts it a little.
    const forward = aimForward(voyage.direction, up, placement[0] - look[0], placement[1] - look[1], verticalFovDeg, aspect);
    if (!lost) renderer.draw({ observer, forward, up, verticalFovDeg, width: canvas.width, height: canvas.height, pixelRatio: ratio, limitMag: VOYAGE_LIMIT_MAG });

    const text = voyageCaption(voyage, progress, name, !reducedMotion.matches && scrollRange() > 1);
    if (text !== lastCaption) status.textContent = lastCaption = text;
    const settled = progress === target && Math.abs(look[0] - lookTarget[0]) < 1e-4 && Math.abs(look[1] - lookTarget[1]) < 1e-4;
    if (!settled) request();
    else last = 0;
  };
  const request = () => {
    if (!frame && document.visibilityState === "visible") frame = requestAnimationFrame(render);
  };

  const onResize = () => { resize(); request(); };
  const onPointer = (event: PointerEvent) => {
    if (reducedMotion.matches || event.pointerType !== "mouse") return;
    lookTarget = [(event.clientX / window.innerWidth - 0.5) * 2 * LOOK_RANGE, (0.5 - event.clientY / window.innerHeight) * 2 * LOOK_RANGE];
    request();
  };
  const onLost = (event: Event) => { event.preventDefault(); lost = true; };
  const onRestored = () => { lost = false; renderer.upload(stars); request(); };
  const listeners: Array<[EventTarget, string, EventListener]> = [
    [window, "scroll", request],
    [window, "resize", onResize],
    [window, "pointermove", onPointer as EventListener],
    [document, "visibilitychange", request],
    [reducedMotion, "change", request],
    [canvas, "webglcontextlost", onLost],
    [canvas, "webglcontextrestored", onRestored],
  ];
  listeners.forEach(([target, type, listener]) => target.addEventListener(type, listener, { passive: type !== "webglcontextlost" }));

  const stop = () => {
    if (frame) cancelAnimationFrame(frame);
    frame = 0;
    listeners.forEach(([target, type, listener]) => target.removeEventListener(type, listener));
    renderer.dispose();
    canvas.remove();
    caption.remove();
    window.removeEventListener("pagehide", stop);
    // A page restored from the back-forward cache builds its sky again.
    window.addEventListener("pageshow", (event) => { if (event.persisted) void start().catch(report); }, { once: true });
  };
  window.addEventListener("pagehide", stop);

  resize();
  request();
  requestAnimationFrame(() => canvas.classList.add("is-ready"));
}

function report(error: unknown): void {
  // The page reads the same without its sky.
  console.warn("Guide starfield unavailable:", error);
}

void start().catch(report);
