/**
 * index.html draws a loading screen (#boot) at first paint, before the app's script arrives. The
 * app's own loading screen, the same markup in the same place, takes over from it: it copies each
 * running animation's current time, so the mark turns on without a jump, then removes the static
 * screen. Views without that loading screen fade the static one out instead.
 */

const BOOT_ID = "boot";
/** Matches the fade in index.html's `.boot` transition. */
export const BOOT_FADE_MS = 700;

function animationName(animation: Animation): string | undefined {
  return "animationName" in animation ? String(animation.animationName) : undefined;
}

/** Continues the static screen's animations in `screen` (same structure), then removes it. */
export function adoptBootScreen(screen: Element): void {
  const boot = document.getElementById(BOOT_ID);
  if (!boot) return;
  const from = boot.getAnimations({ subtree: true });
  const to = screen.getAnimations({ subtree: true });
  to.forEach((animation, index) => {
    const source = from[index];
    const name = animationName(animation);
    if (source && name && name === animationName(source) && source.currentTime !== null) {
      animation.currentTime = source.currentTime;
    }
  });
  boot.remove();
}

/** Fades the static screen out, for views that show their own progress. */
export function releaseBootScreen(): void {
  const boot = document.getElementById(BOOT_ID);
  if (!boot || boot.classList.contains("is-leaving")) return;
  boot.classList.add("is-leaving");
  window.setTimeout(() => boot.remove(), BOOT_FADE_MS);
}
