import { beforeEach, describe, expect, it } from "vitest";
import { SKY_PLACES, customPlace, placeForTimeZone, placeFromKey, zoneOffsetMinutes } from "../data/sky/skyPlaces";
import { DEFAULT_LAYERS, useSkyStore } from "./skyStore";

const tokyo = SKY_PLACES.find((place) => place.id === "tokyo");
const paranal = SKY_PLACES.find((place) => place.id === "paranal");

describe("the night-sky settings", () => {
  beforeEach(() => useSkyStore.setState({ active: false, place: null, light: "city", layers: DEFAULT_LAYERS }));

  it("opens at a city near the viewer the first time, and at the last place afterwards", () => {
    useSkyStore.getState().open();
    const first = useSkyStore.getState().place;
    expect(useSkyStore.getState().active).toBe(true);
    expect(first).not.toBeNull();
    useSkyStore.getState().close();
    if (!tokyo) throw new Error("no Tokyo");
    useSkyStore.getState().setPlace(tokyo);
    useSkyStore.getState().open();
    expect(useSkyStore.getState().place?.id).toBe("tokyo");
  });

  it("takes each place's typical light pollution, which can then be changed", () => {
    if (!paranal || !tokyo) throw new Error("missing places");
    useSkyStore.getState().open(paranal);
    expect(useSkyStore.getState().light).toBe("dark");
    useSkyStore.getState().setLight("suburban");
    useSkyStore.getState().close();
    useSkyStore.getState().open();
    expect(useSkyStore.getState().light).toBe("suburban");
    useSkyStore.getState().setPlace(tokyo);
    expect(useSkyStore.getState().light).toBe("city");
  });

  it("switches layers one at a time", () => {
    useSkyStore.getState().toggleLayer("guides");
    expect(useSkyStore.getState().layers).toEqual({ ...DEFAULT_LAYERS, guides: true });
  });
});

describe("places to stand", () => {
  it("chooses a city from the device's time zone, or the nearest clock", () => {
    const now = Date.UTC(2026, 11, 29, 12);
    expect(placeForTimeZone("Asia/Tokyo", now, 540).id).toBe("tokyo");
    expect(placeForTimeZone("Asia/Kolkata", now, 330).timeZone).toBe("Asia/Kolkata");
    // Unknown zone name: nearest offset (UTC+9 → Tokyo).
    expect(placeForTimeZone("Asia/Seoul", now, 540).id).toBe("tokyo");
    expect(placeForTimeZone(undefined, now, 0).timeZone).toMatch(/Europe\/London|Africa|Atlantic/);
  });

  it("reads zone offsets, daylight saving included", () => {
    expect(zoneOffsetMinutes("Asia/Kolkata", Date.UTC(2026, 0, 1))).toBe(330);
    expect(zoneOffsetMinutes("Europe/London", Date.UTC(2026, 6, 1))).toBe(60);
    expect(zoneOffsetMinutes("Europe/London", Date.UTC(2026, 0, 1))).toBe(0);
    expect(Number.isNaN(zoneOffsetMinutes("Not/A_Zone", 0))).toBe(true);
  });

  it("reads link keys: a place id or rounded coordinates", () => {
    expect(placeFromKey("mauna-kea")?.name).toMatch(/Mauna Kea/);
    const custom = placeFromKey("-33.87_151.21");
    expect(custom).toMatchObject({ latDeg: -33.87, lonDeg: 151.21, kind: "custom" });
    expect(placeFromKey("95_10")).toBeNull();
    expect(placeFromKey("nowhere")).toBeNull();
    expect(customPlace(12.3456, 190).lonDeg).toBe(-170);
    expect(customPlace(12.3456, 77.6).id).toBe("12.35_77.6");
  });
});
