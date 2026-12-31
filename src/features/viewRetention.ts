/**
 * Whether a hidden view may stay alive (paused) for an instant return. Phones are excluded:
 * two live WebGL contexts and their textures are too much memory there.
 */
export const KEEP_HIDDEN_VIEWS = typeof matchMedia === "function" && !matchMedia("(pointer: coarse)").matches;
