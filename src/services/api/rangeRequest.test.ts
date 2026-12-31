import { describe, expect, it } from "vitest";
import { readRange } from "./rangeRequest";

describe("catalogue range requests", () => {
  it("asks for exactly the bytes wanted and returns them", async () => {
    let asked = "";
    const fetcher = (async (_url: string, init?: RequestInit) => {
      asked = new Headers(init?.headers).get("Range") ?? "";
      return new Response(new Uint8Array([1, 2, 3, 4]), { status: 206 });
    }) as typeof fetch;
    const bytes = new Uint8Array(await readRange(fetcher, "/stars/gaia-dr3-v9-ids.bin", 48, 4));
    expect(asked).toBe("bytes=48-51");
    expect([...bytes]).toEqual([1, 2, 3, 4]);
  });

  it("refuses a whole-file answer and a short one instead of reading them", async () => {
    const whole = (async () => new Response(new Uint8Array(1000), { status: 200 })) as unknown as typeof fetch;
    await expect(readRange(whole, "/x.bin", 0, 16)).rejects.toThrow(/did not return the requested range/);
    const short = (async () => new Response(new Uint8Array(3), { status: 206 })) as unknown as typeof fetch;
    await expect(readRange(short, "/x.bin", 0, 16)).rejects.toThrow(/truncated/);
    await expect(readRange(short, "/x.bin", -1, 16)).rejects.toThrow(/Invalid/);
  });
});
