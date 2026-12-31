import { beforeEach, describe, expect, it } from "vitest";
import { simulationUtcMs } from "../utils/simulationTime";
import { arrivalTimeFor, eclipseWindowUtc, setModelTime, useEclipseStore } from "./eclipseStore";
import { MINUTE_PER_SECOND, useExplorationStore } from "./explorationStore";

const eclipse = useEclipseStore.getState();
const exploration = useExplorationStore.getState();
beforeEach(() => {
  useEclipseStore.setState(eclipse, true);
  useExplorationStore.setState(exploration, true);
});
const modelUtc = () => simulationUtcMs(useExplorationStore.getState().simulationDays, useExplorationStore.getState().simulationEpoch);

describe("the eclipse panel's state", () => {
  it("opens on Earth a few minutes before the place's totality, playing at a minute a second", () => {
    useExplorationStore.setState({ selectedId: "mars", informationOpen: true });
    useEclipseStore.getState().openEclipse("tarifa");
    const state = useEclipseStore.getState();
    expect(state.open).toBe(true);
    expect(state.observer.placeId).toBe("tarifa");
    expect(state.viewRequest).toBe(eclipse.viewRequest + 1);
    expect(state.viewTarget).toEqual({ latDeg: state.observer.latDeg, lonDeg: state.observer.lonDeg });
    const after = useExplorationStore.getState();
    expect(after).toMatchObject({ selectedId: "earth", informationOpen: false, playing: true, speed: MINUTE_PER_SECOND });
    expect(modelUtc()).toBeCloseTo(arrivalTimeFor(state.observer)!, -1);
    const [start, end] = eclipseWindowUtc();
    expect(modelUtc()).toBeGreaterThan(start);
    expect(modelUtc()).toBeLessThan(end);
  });

  it("leaves the clock alone when it is already inside the eclipse", () => {
    setModelTime(Date.parse("2027-08-02T11:30:00Z"), false);
    const request = useExplorationStore.getState().resetTimeRequest;
    useEclipseStore.getState().openEclipse();
    expect(useExplorationStore.getState().resetTimeRequest).toBe(request);
    expect(modelUtc()).toBeCloseTo(Date.parse("2027-08-02T11:30:00Z"), -1);
    expect(useEclipseStore.getState().observer.placeId).toBe("luxor");
  });

  it("takes a picked point, wraps its longitude and stops picking", () => {
    const state = useEclipseStore.getState();
    state.setPicking(true);
    state.choosePoint(30, 200);
    expect(useEclipseStore.getState()).toMatchObject({ picking: false, observer: { latDeg: 30, lonDeg: -160, placeId: null, name: "Picked point" } });
    state.choosePoint(Number.NaN, 0);
    state.choosePoint(95, 0);
    expect(useEclipseStore.getState().observer.latDeg).toBe(30);
  });

  it("chooses listed places, ignores unknown ones, and closes", () => {
    const state = useEclipseStore.getState();
    state.choosePlace("benghazi");
    expect(useEclipseStore.getState().observer.name).toBe("Benghazi");
    state.choosePlace("atlantis");
    expect(useEclipseStore.getState().observer.name).toBe("Benghazi");
    state.lookAt({ latDeg: 1, lonDeg: 2 }, 1);
    expect(useEclipseStore.getState()).toMatchObject({ viewTarget: { latDeg: 1, lonDeg: 2 }, viewFraming: 1 });
    state.setPicking(true);
    state.close();
    expect(useEclipseStore.getState()).toMatchObject({ open: false, picking: false });
  });

  it("has no visit time for places the shadow misses", () => {
    expect(arrivalTimeFor({ latDeg: 35.68, lonDeg: 139.69 })).toBeNull();
  });
});
