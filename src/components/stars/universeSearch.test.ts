import { describe, expect, it } from "vitest";
import { loadRealCatalogs } from "../../data/testing/realCatalogs";
import { matchesBeyondSolarSystem, searchUniverse } from "./universeSearch";

const { stars, deep } = loadRealCatalogs();
const first = (query: string) => matchesBeyondSolarSystem(stars, deep, query, 8)[0]?.row;

describe("one search across every view", () => {
  it("finds stars, planets, galaxies, nebulae, clusters, black holes and pulsars from the Solar System's search", () => {
    expect(first("Sirius")).toMatchObject({ kind: "star", name: "Sirius" });
    expect(first("TRAPPIST-1 e")).toMatchObject({ kind: "planet", name: "TRAPPIST-1 e" });
    expect(first("Andromeda")).toMatchObject({ kind: "galaxy" });
    expect(first("Orion Nebula")).toMatchObject({ kind: "nebula", name: "Orion Nebula" });
    expect(first("Pleiades")).toMatchObject({ kind: "cluster" });
    expect(first("Cygnus X-1")).toMatchObject({ kind: "black-hole" });
    expect(first("Crab Pulsar")).toMatchObject({ kind: "pulsar" });
  });

  it("leaves the Sun and its planets to the Solar System's own results", () => {
    const sun = matchesBeyondSolarSystem(stars, deep, "Sun", 8);
    expect(sun.some(({ result }) => result.kind === "star" && result.star === 0)).toBe(false);
    const saturn = matchesBeyondSolarSystem(stars, deep, "Saturn", 8);
    expect(saturn.some(({ result }) => result.kind === "star" && result.star === 0)).toBe(false);
    // The star map's own search still lists them.
    expect(searchUniverse(stars, deep, "Saturn").some((result) => result.kind === "star" && result.star === 0)).toBe(true);
  });

  it("waits for two characters and bounds the list", () => {
    expect(searchUniverse(stars, deep, "s")).toEqual([]);
    expect(matchesBeyondSolarSystem(stars, deep, "HD", 8)).toHaveLength(8);
  });
});
