import { describe, expect, it } from "vitest";
import { forgetImaginedSystem, imaginedSystem } from "../../engine/stars/imaginedSystems";
import { EMPTY_SLOT_MAG, PROCEDURAL_SLOTS, reserveProceduralSlots, starDesignations, starDisplayName, type ProceduralStarRecord, type StarCatalog } from "./starCatalog";
import { resolveStarMapLink, starMapLink } from "./starLinks";

function catalogOf(count: number): StarCatalog {
  return {
    count, hygCount: count, attribution: "test", license: "test", exoplanets: null, proceduralStart: count, procedural: new Map(), gaia: new Map(),
    positions: Float64Array.from({ length: count * 3 }, (_, i) => i), absMag: new Float32Array(count).fill(5), colorIndex: new Float32Array(count).fill(0.6),
    hip: new Int32Array(count), temperatureK: new Float32Array(count).fill(Number.NaN), radiusSolar: new Float32Array(count).fill(Number.NaN),
    names: new Map(), systems: new Map(),
  };
}

const record: ProceduralStarRecord = {
  key: "milky-way/9/900/30/0/41", name: "UC J-ABC123-42", galaxy: "the Milky Way", stage: "main-sequence", population: "thin disk",
  massSolar: 0.95, ageGyr: 4, temperatureK: 5600, radiusSolar: 0.92, metallicity: -0.1,
};

/** Put the record's star in a slot, as the star map does when it is picked. */
function adopt(catalog: StarCatalog, slot: number): void {
  catalog.positions.set([1200, -300, 40], slot * 3);
  catalog.absMag[slot] = 5.1;
  catalog.colorIndex[slot] = 0.7;
  catalog.temperatureK[slot] = record.temperatureK;
  catalog.radiusSolar[slot] = record.radiusSolar;
  catalog.procedural.set(slot, record);
}

describe("reserved slots for procedural stars", () => {
  it("are appended empty and never drawn until a star is placed in one", () => {
    const base = catalogOf(5), catalog = reserveProceduralSlots(base);
    expect(catalog.count).toBe(5 + PROCEDURAL_SLOTS);
    expect(catalog.proceduralStart).toBe(5);
    expect(Array.from(catalog.positions.subarray(0, 15))).toEqual(Array.from(base.positions));
    expect(catalog.absMag[5]).toBe(EMPTY_SLOT_MAG);
    expect(Number.isNaN(catalog.colorIndex[catalog.count - 1])).toBe(true);
  });

  it("name the star with its procedural designation, and give it no lasting link", () => {
    const catalog = reserveProceduralSlots(catalogOf(5));
    adopt(catalog, 6);
    expect(starDisplayName(catalog, 6)).toBe(record.name);
    expect(starDesignations(catalog, 6)).toEqual([record.name]);
    expect(starMapLink(catalog, null, { star: 6, planet: null }).target).toEqual({ kind: "view", view: "stars" });
    expect(resolveStarMapLink({ kind: "star", key: "hyg-6" }, catalog, null)).toBeNull();
    expect(resolveStarMapLink({ kind: "star", key: "hyg-4" }, catalog, null)).toEqual({ star: 4, planet: null });
  });

  it("imagine the same planets for the same procedural star in whichever slot it is placed", () => {
    const first = reserveProceduralSlots(catalogOf(5)), second = reserveProceduralSlots(catalogOf(9));
    adopt(first, 5);
    adopt(second, 20);
    const a = imaginedSystem(first, 5), b = imaginedSystem(second, 20);
    expect(a).not.toBeNull();
    expect(a!.planets.map((p) => [p.name, p.semiMajorAxisAu])).toEqual(b!.planets.map((p) => [p.name, p.semiMajorAxisAu]));
    expect(a!.massSolar).toBe(record.massSolar);
    // A slot that takes another star forgets the old system.
    first.procedural.set(5, { ...record, key: "milky-way/9/900/30/0/7", name: "UC J-ABC123-8" });
    forgetImaginedSystem(first, 5);
    expect(imaginedSystem(first, 5)?.host).toBe("UC J-ABC123-8");
  });
});
