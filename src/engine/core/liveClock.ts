/**
 * The model clock as the Solar System engine left it after its last frame, for views that animate
 * with the simulation (the eclipse sky) inside their own requestAnimationFrame, so React state
 * never changes per frame. NaN while no engine is running. UTC milliseconds.
 */
export const liveClock = { utcMs: Number.NaN };
