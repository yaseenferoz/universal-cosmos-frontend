import { describe, expect, it } from "vitest";
import { celestialObjects } from "./catalog";
import { binaryModel } from "./deep/pulsarOrbit";
import { formatLink, parseLink } from "./links";
import { resolveStarMapLink } from "./stars/starLinks";
import { loadRealCatalogs } from "./testing/realCatalogs";
import { tourById, TOURS } from "./tours";

const { stars, deep } = loadRealCatalogs();
const stops = TOURS.flatMap((tour) => tour.stops.map((stop, index) => ({ tour: tour.id, index, stop })));

describe("guided tours", () => {
  it("have distinct ids and a handful of stops each", () => {
    expect(new Set(TOURS.map((tour) => tour.id)).size).toBe(TOURS.length);
    for (const tour of TOURS) {
      expect(tour.stops.length).toBeGreaterThanOrEqual(4);
      expect(tour.stops.length).toBeLessThanOrEqual(9);
      expect(tourById(tour.id)).toBe(tour);
    }
    expect(tourById("nowhere")).toBeUndefined();
    expect(tourById(null)).toBeUndefined();
  });

  it("stop only at places that exist, as their shared address would open them", () => {
    for (const { tour, index, stop } of stops) {
      const where = `${tour} stop ${index + 1}`;
      // Each stop survives the trip through an address, as a shared link would.
      expect(parseLink(formatLink(stop.target)), where).toEqual(stop.target);
      if (stop.target.kind === "object") {
        const key = stop.target.key;
        expect(celestialObjects.some((object) => object.id === key), where).toBe(true);
      } else if (stop.target.kind !== "view" || stop.target.view === "milky-way") {
        expect(resolveStarMapLink(stop.target, stars, deep), where).not.toBeNull();
      }
    }
  });

  it("show orbits only for binary pulsars", () => {
    const orbitStops = stops.filter(({ stop }) => stop.view === "orbit");
    expect(orbitStops.length).toBeGreaterThan(0);
    for (const { tour, index, stop } of orbitStops) {
      const place = resolveStarMapLink(stop.target, stars, deep);
      const ref = place && "ref" in place ? place.ref : null;
      expect(ref?.kind, `${tour} stop ${index + 1}`).toBe("pulsar");
      const pulsar = ref ? deep.pulsars.pulsars[ref.index] : undefined;
      expect(pulsar && binaryModel(pulsar), `${tour} stop ${index + 1}`).not.toBeNull();
    }
  });

  it("keep captions short enough to read in a few seconds", () => {
    for (const { tour, index, stop } of stops) {
      expect(stop.title.length, `${tour} stop ${index + 1}`).toBeGreaterThan(0);
      expect(stop.caption.length, `${tour} stop ${index + 1}`).toBeGreaterThan(40);
      expect(stop.caption.length, `${tour} stop ${index + 1}`).toBeLessThanOrEqual(240);
    }
  });
});
