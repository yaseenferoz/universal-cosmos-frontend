/// <reference lib="webworker" />
import { bakeGalaxyMap, type GalaxyMapRequest } from "./galaxyMapBake";

/** Bakes one face-on galaxy map off the main thread (seconds of CPU); the bytes are transferred. */
self.onmessage = (event: MessageEvent<GalaxyMapRequest>) => {
  const data = bakeGalaxyMap(event.data);
  self.postMessage(data, { transfer: [data.buffer] });
};
