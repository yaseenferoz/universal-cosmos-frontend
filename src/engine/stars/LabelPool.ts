export interface LabelItem {
  key: number;
  text: string;
  selected: boolean;
  /** Extra CSS class (e.g. "has-planets"). */
  variant?: string;
}

/**
 * A fixed set of DOM label buttons reused for whatever is in view (no per-frame DOM creation).
 * Content changes a few times a second; positions every frame via transforms.
 */
export class LabelPool {
  private readonly buttons: HTMLButtonElement[] = [];
  private keys: (number | undefined)[] = [];
  private readonly variants: (string | undefined)[] = [];
  // What each button currently shows, so passes write the DOM only where something changed
  // (several pools are reassigned five times a second and positioned every frame).
  private readonly texts: (string | undefined)[] = [];
  private readonly selected: (boolean | undefined)[] = [];
  private readonly hidden: boolean[] = [];
  private readonly transforms: string[] = [];

  constructor(root: HTMLElement, count: number, private readonly className: string, signal: AbortSignal,
    handlers: { select: (key: number) => void; open: (key: number) => void }) {
    for (let i = 0; i < count; i++) {
      const button = document.createElement("button");
      button.className = className;
      button.hidden = true;
      this.hidden.push(true);
      this.transforms.push("");
      const key = () => Number(button.dataset.key);
      button.addEventListener("click", () => { if (Number.isInteger(key())) handlers.select(key()); }, { signal });
      button.addEventListener("dblclick", () => { if (Number.isInteger(key())) handlers.open(key()); }, { signal });
      this.buttons.push(button);
      root.appendChild(button);
    }
  }

  /** Show these items (in priority order; extras beyond the pool are dropped). */
  assign(items: LabelItem[]): void {
    this.keys = this.buttons.map((button, slot) => {
      const item = items[slot];
      if (!item) {
        this.setHidden(slot, true);
        return undefined;
      }
      if (this.keys[slot] !== item.key) button.dataset.key = String(item.key);
      if (this.texts[slot] !== item.text) {
        button.textContent = item.text;
        this.texts[slot] = item.text;
      }
      if (this.variants[slot] !== item.variant) {
        button.className = item.variant ? `${this.className} ${item.variant}` : this.className;
        this.variants[slot] = item.variant;
        this.selected[slot] = undefined;
      }
      if (this.selected[slot] !== item.selected) {
        button.classList.toggle("is-selected", item.selected);
        this.selected[slot] = item.selected;
      }
      return item.key;
    });
  }

  /**
   * Position shown labels; `locate` returns CSS pixels for a key, or null to hide it. `covered`
   * (e.g. HudShelter.covers) hides labels whose text would fall under an interface panel.
   */
  place(locate: (key: number) => { x: number; y: number } | null,
    covered?: (x: number, y: number, textLength: number) => boolean): void {
    this.buttons.forEach((button, slot) => {
      const key = this.keys[slot];
      if (key === undefined) return;
      let at = locate(key);
      if (at && covered?.(at.x, at.y, this.texts[slot]?.length ?? 0)) at = null;
      this.setHidden(slot, at === null);
      if (!at) return;
      const transform = `translate(${at.x + 10}px,${at.y - 8}px)`;
      if (this.transforms[slot] !== transform) {
        button.style.transform = transform;
        this.transforms[slot] = transform;
      }
    });
  }

  private setHidden(slot: number, hidden: boolean): void {
    if (this.hidden[slot] === hidden) return;
    this.buttons[slot].hidden = hidden;
    this.hidden[slot] = hidden;
  }
}
