import { CelestialApiError } from "./errors";

/**
 * Bytes [offset, offset + length) of a file by an HTTP range request. A server that answers
 * with the whole file (200) is cut off rather than read, since these files are large.
 */
export async function readRange(fetcher: typeof fetch, url: string, offset: number, length: number, signal?: AbortSignal): Promise<ArrayBuffer> {
  if (!Number.isInteger(offset) || !Number.isInteger(length) || offset < 0 || length <= 0)
    throw new CelestialApiError("Invalid catalogue range.", 400);
  const response = await fetcher(url, { method: "GET", headers: { Range: `bytes=${offset}-${offset + length - 1}` }, signal });
  if (response.status !== 206) {
    void response.body?.cancel();
    throw new CelestialApiError(`The catalogue server did not return the requested range (HTTP ${response.status}).`, response.status);
  }
  const buffer = await response.arrayBuffer();
  if (buffer.byteLength !== length) throw new CelestialApiError("The catalogue range is truncated.", 206);
  return buffer;
}
