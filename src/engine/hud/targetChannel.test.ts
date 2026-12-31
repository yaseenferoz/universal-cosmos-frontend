import { describe, expect, it } from "vitest";
import { MAX_TARGET_FRACTION, MIN_TARGET_RADIUS_PX, placementShown, TargetChannel, type TargetElement } from "./targetChannel";

function fakeElement() {
  const properties = new Map<string, string>();
  const attributes = new Map<string, string>();
  let writes = 0;
  const element: TargetElement = {
    style: { setProperty: (name, value) => { properties.set(name, value); writes++; } },
    setAttribute: (name, value) => { attributes.set(name, value); writes++; },
  };
  return { element, properties, attributes, writes: () => writes };
}

describe("target reticle placement", () => {
  it("shows a target whose centre is on screen and whose disk does not fill the view", () => {
    expect(placementShown(400, 300, 20, 800, 600)).toBe(true);
    expect(placementShown(0, 0, 20, 800, 600)).toBe(true);
    expect(placementShown(-1, 300, 20, 800, 600)).toBe(false);
    expect(placementShown(400, 601, 20, 800, 600)).toBe(false);
    expect(placementShown(400, 300, MAX_TARGET_FRACTION * 600 + 1, 800, 600)).toBe(false);
    expect(placementShown(400, 300, Number.NaN, 800, 600)).toBe(false);
    expect(placementShown(400, 300, 20, 0, 600)).toBe(false);
  });

  it("writes custom properties only when the target moves, and starts hidden", () => {
    const channel = new TargetChannel();
    const fake = fakeElement();
    channel.attach(fake.element);
    expect(fake.attributes.get("data-placed")).toBe("false");
    channel.place({ x: 100, y: 200, radius: 40 });
    expect(fake.properties.get("--tx")).toBe("100.0px");
    expect(fake.properties.get("--ty")).toBe("200.0px");
    expect(fake.properties.get("--tr")).toBe("40.0px");
    expect(fake.attributes.get("data-placed")).toBe("true");
    const before = fake.writes();
    channel.place({ x: 100.1, y: 200.1, radius: 40.1 });
    expect(fake.writes()).toBe(before);
    channel.place({ x: 101, y: 200.1, radius: 40.1 });
    expect(fake.writes()).toBe(before + 1);
    expect(fake.properties.get("--tx")).toBe("101.0px");
  });

  it("gives point-like targets a minimum bracket and hides once, not every frame", () => {
    const channel = new TargetChannel();
    const fake = fakeElement();
    channel.attach(fake.element);
    channel.place({ x: 10, y: 10, radius: 0.2 });
    expect(fake.properties.get("--tr")).toBe(`${MIN_TARGET_RADIUS_PX.toFixed(1)}px`);
    channel.place(null);
    expect(fake.attributes.get("data-placed")).toBe("false");
    const before = fake.writes();
    channel.place(null);
    expect(fake.writes()).toBe(before);
  });

  it("forgets its last placement when a new element attaches, and ignores frames with none", () => {
    const channel = new TargetChannel();
    channel.place({ x: 1, y: 2, radius: 30 });
    const first = fakeElement();
    channel.attach(first.element);
    channel.place({ x: 50, y: 60, radius: 30 });
    const second = fakeElement();
    channel.attach(second.element);
    channel.place({ x: 50, y: 60, radius: 30 });
    expect(second.properties.get("--tx")).toBe("50.0px");
    expect(second.attributes.get("data-placed")).toBe("true");
    channel.attach(null);
    expect(() => channel.place({ x: 5, y: 5, radius: 5 })).not.toThrow();
  });
});
