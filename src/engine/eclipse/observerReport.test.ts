import { describe, expect, it } from "vitest";
import { ECLIPSE_2027_ELEMENTS, ECLIPSE_2027_PLACES } from "../../data/eclipses/eclipse2027";
import { ECLIPSE_DELTA_T_SECONDS } from "./eclipseShadow";
import { obscurationNow, observerReport, phaseAt, sunAltitudeAt } from "./observerReport";

const place = (id: string) => ECLIPSE_2027_PLACES.find((item) => item.id === id)!;
const report = (lat: number, lon: number) => observerReport(ECLIPSE_2027_ELEMENTS, ECLIPSE_DELTA_T_SECONDS, lat, lon);

describe("what one place sees", () => {
  it("reports Luxor's totality, its contacts in order and the Sun up at each", () => {
    const luxor = report(place("luxor").latDeg, place("luxor").lonDeg);
    expect(luxor.kind).toBe("total");
    const times = [luxor.partialStart, luxor.totalStart, luxor.maximum, luxor.totalEnd, luxor.partialEnd].map((contact) => contact!.utcMs);
    expect([...times].sort((a, b) => a - b)).toEqual(times);
    for (const contact of [luxor.partialStart, luxor.maximum, luxor.partialEnd]) expect(contact!.sunAltitudeDeg).toBeGreaterThan(40);
    // 10:02:07–10:08:27 UTC with this app's clock (TT − UTC = 69.184 s).
    expect(luxor.totalStart!.utcMs).toBeCloseTo(Date.parse("2027-08-02T10:02:07Z"), -3);
    expect(luxor.totalEnd!.utcMs).toBeCloseTo(Date.parse("2027-08-02T10:08:27Z"), -3);
  });

  it("names the phase at each moment", () => {
    const luxor = report(place("luxor").latDeg, place("luxor").lonDeg);
    expect(phaseAt(luxor, Date.parse("2027-08-02T08:00:00Z"))).toBe("before");
    expect(phaseAt(luxor, Date.parse("2027-08-02T09:30:00Z"))).toBe("partial");
    expect(phaseAt(luxor, Date.parse("2027-08-02T10:05:00Z"))).toBe("total");
    expect(phaseAt(luxor, Date.parse("2027-08-02T12:00:00Z"))).toBe("after");
  });

  it("gives Cairo a partial eclipse and Tokyo none", () => {
    const cairo = report(place("cairo").latDeg, place("cairo").lonDeg);
    expect(cairo.kind).toBe("partial");
    expect(cairo.totalStart).toBeNull();
    expect(cairo.circumstances!.obscuration).toBeGreaterThan(0.9);
    const tokyo = report(35.68, 139.69);
    expect(tokyo.kind).toBe("none");
    expect(phaseAt(tokyo, Date.parse("2027-08-02T10:00:00Z"))).toBe("none");
  });

  it("marks an eclipse that happens below the horizon", () => {
    // Western Brazil: inside the penumbra's reach in the early hours, but the Sun has not risen there.
    const night = report(-5, -70);
    expect(["set", "none"]).toContain(night.kind);
    if (night.kind === "set") expect(night.maximum!.sunAltitudeDeg).toBeLessThan(0);
  });

  it("measures the covered share and the Sun's height at an instant (nothing outside the elements)", () => {
    const { latDeg, lonDeg } = place("luxor");
    expect(obscurationNow(ECLIPSE_2027_ELEMENTS, ECLIPSE_DELTA_T_SECONDS, Date.parse("2027-08-02T10:05:00Z"), latDeg, lonDeg)).toBe(1);
    const partial = obscurationNow(ECLIPSE_2027_ELEMENTS, ECLIPSE_DELTA_T_SECONDS, Date.parse("2027-08-02T09:30:00Z"), latDeg, lonDeg);
    expect(partial).toBeGreaterThan(0.2);
    expect(partial).toBeLessThan(0.9);
    expect(obscurationNow(ECLIPSE_2027_ELEMENTS, ECLIPSE_DELTA_T_SECONDS, Date.parse("2027-08-03T10:00:00Z"), latDeg, lonDeg)).toBe(0);
    expect(sunAltitudeAt(ECLIPSE_2027_ELEMENTS, ECLIPSE_DELTA_T_SECONDS, Date.parse("2027-08-03T10:00:00Z"), latDeg, lonDeg)).toBeNull();
  });
});
