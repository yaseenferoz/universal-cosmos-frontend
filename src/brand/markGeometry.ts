/**
 * The Universal Cosmos mark: a small body on a circular orbit around a large one, and the five
 * Lagrange points of the pair. It is drawn in the frame that turns with the orbit, where all five
 * points stand still:
 * - L1 and L2 lie on either side of the small body, on the line through the large one;
 * - L3 lies opposite the small body (just outside its orbit, drawn on it here);
 * - L4 and L5 lead and trail the small body by 60° along its orbit.
 * The body moves counterclockwise on screen, so L4 is the upper point.
 *
 * Schematic, not to scale. For the Sun and Earth, L1 and L2 are 1% of the Sun–Earth distance
 * from Earth. Here they sit a third of the orbit's radius away, so that they read at icon sizes.
 *
 * All lengths are in the units of a 24 × 24 view box.
 */

export const MARK_VIEW = 24;

export interface MarkSpec {
  orbitRadius: number;
  /** L1 and L2's distance from the small body (exaggerated; see above). */
  hill: number;
  primaryRadius: number;
  bodyRadius: number;
  pointRadius: number;
  orbitWidth: number;
  /** Space left between the orbit's line and each point that sits on it. */
  clearance: number;
  /** Fraction of each dash period that is drawn, round caps included. */
  dashFill: number;
  /** Whether L1 and L2 are drawn; at 16 px they would merge with the small body. */
  innerPoints?: boolean;
  orbitOpacity?: number;
}

/** The mark at 24 px and above. */
export const MARK: MarkSpec = {
  orbitRadius: 7.6,
  /** L1 and L2's distance from the small body (exaggerated; see above). */
  hill: 2.6,
  primaryRadius: 2.4,
  bodyRadius: 1.3,
  pointRadius: 0.85,
  orbitWidth: 0.7,
  clearance: 0.55,
  dashFill: 0.55,
};

/** Heavier dots and line for icons of 32 px and below, where the fine mark turns to haze. */
export const MARK_BOLD: MarkSpec = {
  orbitRadius: 7.7,
  hill: 3,
  primaryRadius: 2.9,
  bodyRadius: 1.55,
  pointRadius: 1.15,
  orbitWidth: 1.05,
  clearance: 0.5,
  dashFill: 0.58,
};

/** For 16 px: no L1 and L2, larger dots and a fainter line, so the five dots stay apart. */
export const MARK_TINY: MarkSpec = {
  orbitRadius: 7.9,
  hill: 3,
  primaryRadius: 3.1,
  bodyRadius: 1.75,
  pointRadius: 1.45,
  orbitWidth: 1.1,
  clearance: 0.45,
  dashFill: 0.58,
  innerPoints: false,
  orbitOpacity: 0.5,
};

/** The brand in the explorer's and guides' top bars (24–33 CSS px): the bold drawing. */
export const BRAND_MARK = { spec: MARK_BOLD, dashes: 12 } as const;

/** The large body. Shifted left by half of L2's overhang so that the drawing is centred. */
export function markCentre(spec: MarkSpec = MARK): { x: number; y: number } {
  // Left edge: L3, on the orbit. Right edge: L2 beyond the small body, or the body itself.
  const right = Math.max(spec.innerPoints === false ? 0 : spec.hill + spec.pointRadius, spec.bodyRadius);
  return { x: MARK_VIEW / 2 - (right - spec.pointRadius) / 2, y: MARK_VIEW / 2 };
}

export type MarkDotId = "primary" | "body" | "L1" | "L2" | "L3" | "L4" | "L5";

export interface MarkDot {
  id: MarkDotId;
  x: number;
  y: number;
  r: number;
  /** Angle on the orbit (radians, counterclockwise on screen from the body), for dots on it. */
  orbitAngle?: number;
}

/** The large body, the small body and L1–L5, in that order. */
export function markDots(spec: MarkSpec = MARK): MarkDot[] {
  const { orbitRadius, hill, primaryRadius, bodyRadius, pointRadius } = spec;
  const { x, y } = markCentre(spec);
  const onOrbit = (id: MarkDotId, angle: number, r: number): MarkDot =>
    ({ id, x: x + orbitRadius * Math.cos(angle), y: y - orbitRadius * Math.sin(angle), r, orbitAngle: angle });
  const inner: MarkDot[] = spec.innerPoints === false ? [] : [
    { id: "L1", x: x + orbitRadius - hill, y, r: pointRadius },
    { id: "L2", x: x + orbitRadius + hill, y, r: pointRadius },
  ];
  return [
    { id: "primary", x, y, r: primaryRadius },
    onOrbit("body", 0, bodyRadius),
    ...inner,
    onOrbit("L3", Math.PI, pointRadius),
    onOrbit("L4", Math.PI / 3, pointRadius),
    onOrbit("L5", -Math.PI / 3, pointRadius),
  ];
}

/** An arc of the orbit's centre line, from `start` to `end` radians (end > start). */
export type OrbitArc = readonly [start: number, end: number];

const TAU = Math.PI * 2;

/**
 * The orbit's line as arcs. With `dashes` > 0, dashes are centred on multiples of 2π / dashes;
 * a multiple of 6 puts a dash under every point on the orbit, and that dash gives way to the
 * point. With 0 the line is solid, broken only around those points. Arcs are centre lines: round
 * caps add half the line's width at each end.
 */
export function orbitArcs(dashes: number, spec: MarkSpec = MARK): OrbitArc[] {
  const { orbitRadius: R, orbitWidth: w, clearance, dashFill } = spec;
  const beads = markDots(spec).filter((dot) => dot.orbitAngle !== undefined)
    .map((dot) => ({ angle: dot.orbitAngle as number, half: (dot.r + clearance + w / 2) / R }));

  let pieces: OrbitArc[];
  if (dashes > 0) {
    const period = TAU / dashes;
    const half = Math.max(0, dashFill * period * R - w) / 2 / R;
    pieces = Array.from({ length: dashes }, (_, k) => [k * period - half, k * period + half] as const);
  } else {
    pieces = [[0, TAU]];
  }

  for (const bead of beads) {
    pieces = pieces.flatMap((arc) => subtract(arc, bead.angle - bead.half, bead.angle + bead.half));
  }
  const shortest = 0.25 * w / R;
  return pieces.filter(([start, end]) => end - start > shortest);
}

/** `arc` less the interval [from, to], comparing angles modulo 2π. */
function subtract(arc: OrbitArc, from: number, to: number): OrbitArc[] {
  const [start, end] = arc;
  let result: OrbitArc[] = [arc];
  for (const shift of [-TAU, 0, TAU]) {
    const lo = from + shift, hi = to + shift;
    if (hi <= start || lo >= end) continue;
    result = result.flatMap(([a, b]) => {
      const out: OrbitArc[] = [];
      if (lo > a) out.push([a, Math.min(lo, b)]);
      if (hi < b) out.push([Math.max(hi, a), b]);
      return out;
    });
  }
  return result;
}

const num = (value: number) => String(Number(value.toFixed(3)));

/** SVG path data for the arcs, drawn counterclockwise on screen. */
export function orbitPath(arcs: readonly OrbitArc[], spec: MarkSpec = MARK): string {
  const { orbitRadius: R } = spec;
  const { x, y } = markCentre(spec);
  const point = (angle: number) => `${num(x + R * Math.cos(angle))} ${num(y - R * Math.sin(angle))}`;
  return arcs.map(([start, end]) => {
    if (end - start >= TAU - 1e-9) {
      return `M${point(0)}A${num(R)} ${num(R)} 0 1 0 ${point(Math.PI)}A${num(R)} ${num(R)} 0 1 0 ${point(0)}`;
    }
    return `M${point(start)}A${num(R)} ${num(R)} 0 ${end - start > Math.PI ? 1 : 0} 0 ${point(end)}`;
  }).join("");
}

export interface MarkMarkupOptions {
  dashes?: number;
  spec?: MarkSpec;
  /** Fill and stroke colour; the default follows the CSS `color`. */
  colour?: string;
}

/** Opacities of the drawing's parts. */
export const MARK_OPACITY = { orbit: 0.58, point: 0.9 } as const;

/**
 * The mark's SVG content. The orbit, the small body and L1–L5 are grouped as `lm-frame` (the
 * frame that turns with the orbit), with its centre of rotation set inline, so that a rotation
 * animation turns the whole frame about the large body.
 */
export function markMarkup({ dashes = 18, spec = MARK, colour = "currentColor" }: MarkMarkupOptions = {}): string {
  const [primary, ...rest] = markDots(spec);
  const centre = markCentre(spec);
  const orbit = `<path class="lm-orbit" d="${orbitPath(orbitArcs(dashes, spec), spec)}" fill="none" stroke="${colour}" stroke-width="${spec.orbitWidth}" stroke-linecap="round" opacity="${spec.orbitOpacity ?? MARK_OPACITY.orbit}"/>`;
  const dots = rest.map((dot) => dot.id === "body"
    ? `<circle class="lm-body" cx="${num(dot.x)}" cy="${num(dot.y)}" r="${dot.r}" fill="${colour}"/>`
    : `<circle class="lm-point lm-${dot.id.toLowerCase()}" cx="${num(dot.x)}" cy="${num(dot.y)}" r="${dot.r}" fill="${colour}" opacity="${MARK_OPACITY.point}"/>`);
  return `<g class="lm-frame" style="transform-origin:${num(centre.x)}px ${num(centre.y)}px">${orbit}${dots.join("")}</g>`
    + `<circle class="lm-primary" cx="${num(primary.x)}" cy="${num(primary.y)}" r="${primary.r}" fill="${colour}"/>`;
}

/** Favicon colours: the explorer's accent blue on its night background. */
export const ICON_COLOURS = { background: "#0a0f18", ink: "#a3d5fb" } as const;
export const ICON_CORNER = 5.4;

/**
 * Each icon size range gets its own drawing: the fine mark above 56 px; the bold mark with 18
 * dashes (drawn for 48 px) or 12 (drawn for 32 px); and at 20 px and below the tiny mark with a
 * solid line, where dashes would blur into a grey ring.
 */
export interface IconTier {
  /** The largest size, in pixels, this drawing is used at. */
  maxPx: number;
  /** The size it is drawn for: the large body's centre falls on a pixel centre there. */
  designPx: number;
  spec: MarkSpec;
  dashes: number;
  /** The drawing's scale inside the rounded square, about the square's centre. */
  scale: number;
}

export const ICON_TIERS: readonly IconTier[] = [
  { maxPx: Infinity, designPx: 64, spec: MARK, dashes: 18, scale: 0.84 },
  { maxPx: 56, designPx: 48, spec: MARK_BOLD, dashes: 18, scale: 0.88 },
  { maxPx: 40, designPx: 32, spec: MARK_BOLD, dashes: 12, scale: 0.9 },
  { maxPx: 20, designPx: 16, spec: MARK_TINY, dashes: 0, scale: 0.9 },
];

export function iconTier(px: number): IconTier {
  return ICON_TIERS.reduce((chosen, tier) => (px <= tier.maxPx ? tier : chosen), ICON_TIERS[0]);
}

/**
 * The shift, in view-box units, that moves a tier's large body onto the nearest pixel centre at
 * its design size, so that the brightest dot is drawn sharp rather than smeared across four pixels.
 */
export function pixelSnap(tier: IconTier): { x: number; y: number } {
  const unit = tier.designPx / MARK_VIEW;
  const centre = markCentre(tier.spec);
  const snap = (value: number) => {
    const px = (MARK_VIEW / 2 + (value - MARK_VIEW / 2) * tier.scale) * unit;
    return (Math.floor(px) + 0.5 - px) / unit;
  };
  return { x: snap(centre.x), y: snap(centre.y) };
}

/** The SVG transform placing a tier's drawing in the icon square. */
export function tierTransform(tier: IconTier): string {
  const shift = pixelSnap(tier);
  const offset = MARK_VIEW / 2 * (1 - tier.scale);
  return `translate(${num(offset + shift.x)} ${num(offset + shift.y)}) scale(${tier.scale})`;
}

/**
 * The favicon as a standalone SVG. Browsers draw it at 16 px in tabs (32 px on dense screens);
 * media queries on the image's own size pick the drawing for the size.
 */
export function faviconSvg(): string {
  const classes = ICON_TIERS.map((_, index) => `lm-tier-${index}`);
  const style = classes.slice(1).map((name) => `.${name}`).join(",") + "{display:none}"
    + ICON_TIERS.slice(1).map((tier, index) =>
      `@media (max-width:${tier.maxPx}px){.${classes[index]}{display:none}.${classes[index + 1]}{display:inline}}`).join("");
  const groups = ICON_TIERS.map((tier, index) =>
    `<g class="${classes[index]}" transform="${tierTransform(tier)}">${markMarkup({ dashes: tier.dashes, spec: tier.spec, colour: ICON_COLOURS.ink })}</g>`);
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${MARK_VIEW} ${MARK_VIEW}">`
    + `<style>${style}</style>`
    + `<rect width="${MARK_VIEW}" height="${MARK_VIEW}" rx="${ICON_CORNER}" fill="${ICON_COLOURS.background}"/>`
    + groups.join("")
    + "</svg>\n";
}
