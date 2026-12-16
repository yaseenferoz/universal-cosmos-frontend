/**
 * The star selected in the Solar System view's sky: a ring on the star and a small card with
 * its catalogue name, distance and a way to travel there. Engine-owned DOM (positioned every
 * frame without React), inside the engine's label layer.
 */
export class SkyStarMarker {
  readonly element = document.createElement("div");
  private readonly title = document.createElement("strong");
  private readonly detail = document.createElement("span");
  private readonly travel = document.createElement("button");
  private shown = false;

  constructor(root: HTMLElement, signal: AbortSignal, actions: { travel: () => void; dismiss: () => void }) {
    this.element.className = "sky-star-marker";
    this.element.hidden = true;
    const ring = document.createElement("span");
    ring.className = "sky-star-ring";
    ring.setAttribute("aria-hidden", "true");
    const card = document.createElement("div");
    card.className = "sky-star-card";
    card.setAttribute("role", "group");
    card.setAttribute("aria-label", "Selected star");
    const text = document.createElement("div");
    text.setAttribute("aria-live", "polite");
    text.append(this.title, this.detail);
    this.travel.type = "button";
    this.travel.className = "sky-star-travel";
    this.travel.textContent = "Fly there";
    const close = document.createElement("button");
    close.type = "button";
    close.className = "sky-star-close";
    close.textContent = "×";
    close.setAttribute("aria-label", "Dismiss the selected star");
    card.append(text, this.travel, close);
    this.element.append(ring, card);
    this.travel.addEventListener("click", actions.travel, { signal });
    close.addEventListener("click", actions.dismiss, { signal });
    this.element.addEventListener("keydown", (event) => {
      if (event.key !== "Escape") return;
      event.stopPropagation();
      actions.dismiss();
    }, { signal });
    root.appendChild(this.element);
  }

  get visible(): boolean {
    return this.shown;
  }

  show(name: string, detail: string): void {
    this.shown = true;
    this.title.textContent = name;
    this.detail.textContent = detail;
    this.travel.setAttribute("aria-label", `Fly to ${name}`);
  }

  /** Travelling there: the ring stays on the star as a reticle; the card's buttons go. */
  setTravelling(travelling: boolean): void {
    this.element.classList.toggle("is-travelling", travelling);
  }

  hide(): void {
    this.shown = false;
    this.element.hidden = true;
  }

  /** Screen position in CSS pixels; `onScreen` false hides it (behind the camera or off-screen). */
  place(x: number, y: number, onScreen: boolean): void {
    const hidden = !this.shown || !onScreen;
    if (this.element.hidden !== hidden) this.element.hidden = hidden;
    if (!hidden) this.element.style.transform = `translate(${x.toFixed(1)}px,${y.toFixed(1)}px)`;
  }
}
