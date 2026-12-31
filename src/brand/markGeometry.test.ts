import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  faviconSvg, ICON_TIERS, iconTier, MARK, MARK_BOLD, MARK_TINY, MARK_VIEW, markCentre, markDots, markMarkup, orbitArcs, pixelSnap, type MarkSpec,
} from "./markGeometry";

const dot = (spec: MarkSpec, id: string) => {
  const found = markDots(spec).find((d) => d.id === id);
  if (!found) throw new Error(`no ${id}`);
  return found;
};
/** Angle of a dot seen from the large body, counterclockwise on screen from the small body. */
const angleFromPrimary = (spec: MarkSpec, id: string) => {
  const c = markCentre(spec), d = dot(spec, id);
  return Math.atan2(c.y - d.y, d.x - c.x) * 180 / Math.PI;
};

describe("the Lagrange mark", () => {
  it("places L4 and L5 sixty degrees ahead of and behind the small body, on its orbit", () => {
    for (const spec of [MARK, MARK_BOLD, MARK_TINY]) {
      expect(angleFromPrimary(spec, "body")).toBeCloseTo(0, 9);
      expect(angleFromPrimary(spec, "L4")).toBeCloseTo(60, 9);
      expect(angleFromPrimary(spec, "L5")).toBeCloseTo(-60, 9);
      expect(Math.abs(angleFromPrimary(spec, "L3"))).toBeCloseTo(180, 9);
      for (const id of ["body", "L3", "L4", "L5"]) {
        const d = dot(spec, id), c = markCentre(spec);
        expect(Math.hypot(d.x - c.x, d.y - c.y)).toBeCloseTo(spec.orbitRadius, 9);
      }
    }
  });

  it("puts L1 and L2 on the line through both bodies, either side of the small one", () => {
    const body = dot(MARK, "body"), l1 = dot(MARK, "L1"), l2 = dot(MARK, "L2");
    expect(l1.y).toBe(body.y);
    expect(l2.y).toBe(body.y);
    expect(body.x - l1.x).toBeCloseTo(MARK.hill, 9);
    expect(l2.x - body.x).toBeCloseTo(MARK.hill, 9);
    expect(l1.x - l1.r).toBeGreaterThan(markCentre(MARK).x + MARK.primaryRadius);
    // At 16 px they would merge with the small body, so that drawing leaves them out.
    expect(markDots(MARK_TINY).map((d) => d.id)).toEqual(["primary", "body", "L3", "L4", "L5"]);
  });

  it("keeps the drawing inside the view box and centred on it", () => {
    for (const spec of [MARK, MARK_BOLD, MARK_TINY]) {
      const half = spec.orbitWidth / 2;
      const left = Math.min(...markDots(spec).map((d) => d.x - d.r), markCentre(spec).x - spec.orbitRadius - half);
      const right = Math.max(...markDots(spec).map((d) => d.x + d.r), markCentre(spec).x + spec.orbitRadius + half);
      expect(left).toBeGreaterThan(0.5);
      expect(right).toBeLessThan(MARK_VIEW - 0.5);
      expect(Math.abs(left - (MARK_VIEW - right))).toBeLessThan(0.2);
    }
  });

  it("breaks the orbit's line around every point on it", () => {
    for (const spec of [MARK, MARK_BOLD, MARK_TINY]) {
      for (const dashes of [0, 12, 18]) {
        const arcs = orbitArcs(dashes, spec);
        expect(arcs.length).toBeGreaterThan(3);
        for (const bead of markDots(spec).filter((d) => d.orbitAngle !== undefined)) {
          // Nearest approach of the line (round caps included) to the point's edge.
          const keep = (bead.r + spec.orbitWidth / 2 + spec.clearance) / spec.orbitRadius - 1e-9;
          for (const [start, end] of arcs) {
            for (const turn of [-1, 0, 1]) {
              const a = (bead.orbitAngle as number) + turn * 2 * Math.PI;
              const gap = a < start ? start - a : a > end ? a - end : 0;
              expect(gap).toBeGreaterThanOrEqual(Math.min(keep, Math.PI));
            }
          }
        }
      }
    }
  });

  it("draws 18 dashes less those that give way to the four points on the orbit", () => {
    expect(orbitArcs(18)).toHaveLength(14);
    expect(orbitArcs(12, MARK_BOLD)).toHaveLength(8);
    expect(orbitArcs(0, MARK_TINY)).toHaveLength(4);
  });

  it("groups everything that turns with the orbit, about the large body", () => {
    const markup = markMarkup();
    const centre = markCentre();
    expect(markup).toMatch(new RegExp(`^<g class="lm-frame" style="transform-origin:${centre.x}px ${centre.y}px">`));
    for (const id of ["l1", "l2", "l3", "l4", "l5"]) expect(markup).toContain(`lm-point lm-${id}`);
    expect(markup.indexOf("lm-primary")).toBeGreaterThan(markup.indexOf("</g>"));
    expect(markup).toContain('fill="currentColor"');
  });
});

describe("the icons", () => {
  it("picks a drawing for each size", () => {
    expect(iconTier(16).spec).toBe(MARK_TINY);
    expect(iconTier(32)).toMatchObject({ spec: MARK_BOLD, dashes: 12 });
    expect(iconTier(48)).toMatchObject({ spec: MARK_BOLD, dashes: 18 });
    expect(iconTier(180).spec).toBe(MARK);
  });

  it("puts the large body on a pixel centre at each drawing's design size", () => {
    for (const tier of ICON_TIERS) {
      const shift = pixelSnap(tier);
      const centre = markCentre(tier.spec);
      const unit = tier.designPx / MARK_VIEW;
      for (const value of [centre.x, centre.y]) {
        const px = (MARK_VIEW / 2 * (1 - tier.scale) + value * tier.scale + (value === centre.x ? shift.x : shift.y)) * unit;
        expect(px - Math.floor(px)).toBeCloseTo(0.5, 9);
      }
      expect(Math.abs(shift.x) * unit).toBeLessThanOrEqual(0.5);
    }
  });

  it("matches the favicon in public/, written by scripts/prepare-icons.ts", () => {
    const file = readFileSync(new URL("../../public/favicon.svg", import.meta.url), "utf8");
    expect(file).toBe(faviconSvg());
    expect(file).toContain("@media (max-width:20px)");
  });
});
