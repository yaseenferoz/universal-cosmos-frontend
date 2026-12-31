import { describe, expect, it } from "vitest";
import { formatLink, linkSlug, parseLink } from "./links";

describe("link slugs", () => {
  it("are readable lower-case keys", () => {
    expect(linkSlug("Crab Pulsar")).toBe("crab-pulsar");
    expect(linkSlug("Barnard's Star")).toBe("barnards-star");
    expect(linkSlug("PSR J0534+2200")).toBe("psr-j0534+2200");
    expect(linkSlug("Sagittarius A*")).toBe("sagittarius-a");
    expect(linkSlug("  M 31 ")).toBe("m-31");
    expect(linkSlug("Proxima Centauri b")).toBe("proxima-centauri-b");
    expect(linkSlug("Alnitak (ζ Ori)")).toBe("alnitak-ori");
    expect(linkSlug("Bételgeuse")).toBe("betelgeuse");
  });
});

describe("links", () => {
  it("round-trip every kind and the views", () => {
    for (const target of [
      { kind: "object", key: "saturn" }, { kind: "star", key: "sirius" }, { kind: "pulsar", key: "psr-j0534+2200" },
      { kind: "exoplanet", key: "trappist-1-e" }, { kind: "galaxy", key: "andromeda-galaxy~12" },
      { kind: "eclipse", key: "2027-08-02" }, { kind: "sky", key: "mauna-kea" }, { kind: "sky", key: "-33.87_151.21" },
      { kind: "view", view: "overview" }, { kind: "view", view: "milky-way" },
    ] as const)
      expect(parseLink(formatLink(target))).toEqual(target);
    expect(formatLink(null)).toBe("");
    expect(formatLink({ kind: "pulsar", key: "j0534+2200" })).toBe("?pulsar=j0534%2B2200");
  });

  it("read a typed plus sign as a plus, and ignore case and empty or unknown parameters", () => {
    expect(parseLink("?pulsar=J0534+2200")).toEqual({ kind: "pulsar", key: "j0534+2200" });
    expect(parseLink("?star=")).toBeNull();
    expect(parseLink("?view=nowhere")).toBeNull();
    expect(parseLink("?utm_source=x")).toBeNull();
    expect(parseLink("")).toBeNull();
    expect(parseLink(`?star=${"a".repeat(500)}`)).toBeNull();
  });

  it("prefer an object over a view when an address has both", () => {
    expect(parseLink("?view=stars&star=vega")).toEqual({ kind: "star", key: "vega" });
    expect(parseLink("?object=moon&eclipse=2027-08-02")).toEqual({ kind: "eclipse", key: "2027-08-02" });
    expect(parseLink("?object=earth&sky=tokyo")).toEqual({ kind: "sky", key: "tokyo" });
    // Coordinates stay readable in the address.
    expect(formatLink({ kind: "sky", key: "-33.87_151.21" })).toBe("?sky=-33.87_151.21");
  });
});
