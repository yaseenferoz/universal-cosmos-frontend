/** A screen rectangle in canvas CSS pixels (x right, y down). */
export interface LabelRect {
  x: number;
  y: number;
  width: number;
  height: number;
}

/** A label to place beside a point: its anchor, the dot's radius, and the text's size. */
export interface LabelRequest {
  x: number;
  y: number;
  radius: number;
  width: number;
  height: number;
}

/** A hairline from a dot's edge to its label's box. */
export interface LabelLeader {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}

/** Where a label's text starts (left edge, baseline) once placed, and its leader if set away from its dot. */
export interface PlacedLabel {
  x: number;
  y: number;
  rect: LabelRect;
  leader: LabelLeader | null;
}

const GAP = 4;
/** How much farther out the second ring of spots sits (drawn with a leader line). */
const FAR = 16;

const overlaps = (a: LabelRect, b: LabelRect) =>
  a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;

/** Whether a segment passes through a rectangle (Liang–Barsky clipping). */
export function segmentCrosses(line: LabelLeader, rect: LabelRect): boolean {
  const dx = line.x1 - line.x0, dy = line.y1 - line.y0;
  const p = [-dx, dx, -dy, dy];
  const q = [line.x0 - rect.x, rect.x + rect.width - line.x0, line.y0 - rect.y, rect.y + rect.height - line.y0];
  let enter = 0, exit = 1;
  for (let i = 0; i < 4; i++) {
    if (p[i] === 0) {
      if (q[i] < 0) return false;
      continue;
    }
    const t = q[i] / p[i];
    if (p[i] < 0) enter = Math.max(enter, t);
    else exit = Math.min(exit, t);
    if (enter > exit) return false;
  }
  return true;
}

/** The leader from the dot's edge to the nearest point of the label's box, 2 px short of both. */
function leaderTo(request: LabelRequest, rect: LabelRect): LabelLeader {
  const tx = Math.max(rect.x, Math.min(request.x, rect.x + rect.width));
  const ty = Math.max(rect.y, Math.min(request.y, rect.y + rect.height));
  const length = Math.hypot(tx - request.x, ty - request.y) || 1;
  const ux = (tx - request.x) / length, uy = (ty - request.y) / length;
  const start = request.radius + 2;
  return { x0: request.x + ux * start, y0: request.y + uy * start, x1: tx - ux * 2, y1: ty - uy * 2 };
}

/** Spots around a dot: right, left, above, below, then (far) the same plus the diagonals. */
function candidates(request: LabelRequest): { rect: LabelRect; leader: boolean }[] {
  const { x, y, radius, width, height } = request;
  const near = radius + GAP, far = near + FAR, diagonal = far * Math.SQRT1_2;
  const spot = (left: number, top: number, leader: boolean) => ({ rect: { x: left, y: top, width, height }, leader });
  return [
    spot(x + near, y - height / 2, false),
    spot(x - near - width, y - height / 2, false),
    spot(x - width / 2, y - near - height, false),
    spot(x - width / 2, y + near, false),
    spot(x + diagonal, y - diagonal - height, true),
    spot(x - diagonal - width, y - diagonal - height, true),
    spot(x + diagonal, y + diagonal, true),
    spot(x - diagonal - width, y + diagonal, true),
    spot(x + far, y - height / 2, true),
    spot(x - far - width, y - height / 2, true),
    spot(x - width / 2, y - far - height, true),
    spot(x - width / 2, y + far, true),
  ];
}

/**
 * Greedy label placement for the eclipse sky view. Requests are taken in order (the caller
 * sorts them brightest first); each label tries right of its dot, then left, above and below,
 * then a wider ring (drawn with a leader line), and takes the first spot that stays inside the
 * bounds and clears every obstacle, text box and earlier label. Obstacles (dots, the Sun) only
 * keep labels off; text boxes (captions, compass points) and placed labels also keep leaders
 * off. A label with no free spot is left out (null) rather than drawn over something.
 */
export function placeLabels(requests: readonly LabelRequest[], bounds: LabelRect, obstacles: readonly LabelRect[], text: readonly LabelRect[] = []): (PlacedLabel | null)[] {
  const blocked: LabelRect[] = [...obstacles, ...text];
  const words: LabelRect[] = [...text];
  return requests.map((request) => {
    for (const { rect, leader } of candidates(request)) {
      const inside = rect.x >= bounds.x && rect.y >= bounds.y && rect.x + rect.width <= bounds.x + bounds.width && rect.y + rect.height <= bounds.y + bounds.height;
      if (!inside || blocked.some((other) => overlaps(rect, other))) continue;
      const line = leader ? leaderTo(request, rect) : null;
      if (line && words.some((other) => segmentCrosses(line, other))) continue;
      blocked.push(rect);
      words.push(rect);
      return { x: rect.x, y: rect.y + request.height * 0.8, rect, leader: line };
    }
    return null;
  });
}
