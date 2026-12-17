import { MODULES, type PartDef } from "@iotsprout/circuit";

type Live = Record<string, unknown>;

/**
 * RGB of each e-paper pixel code (sim-core EPAPER_CODE): black, white, then the inks of the
 * colour panels: red, green, blue, yellow, orange.
 */
export const EPAPER_INK: readonly (readonly [number, number, number])[] = [
  [0, 0, 0],
  [255, 255, 255],
  [200, 30, 30],
  [30, 140, 70],
  [40, 70, 180],
  [235, 200, 40],
  [235, 120, 30],
];

/** Shows, rotates and labels the drawing's live elements (see circuit's catalog/art.ts). */
function render(root: HTMLElement, live: Live): void {
  for (const el of root.querySelectorAll<SVGElement>("[data-show]"))
    el.style.display = live[el.dataset.show!] ? "" : "none";
  for (const el of root.querySelectorAll<SVGElement>("[data-hide]"))
    el.style.display = live[el.dataset.hide!] ? "none" : "";
  for (const el of root.querySelectorAll<SVGElement>("[data-rotate]")) {
    const deg = Number(live[el.dataset.rotate!] ?? 0);
    el.setAttribute(
      "transform",
      `rotate(${Number.isFinite(deg) ? deg : 0} ${el.dataset.cx ?? 0} ${el.dataset.cy ?? 0})`,
    );
  }
  for (const el of root.querySelectorAll<SVGElement>("[data-text]"))
    el.textContent = String(live[el.dataset.text!] ?? "");
}

/**
 * A `data-press` area (a touch pad) sends the button-press and button-release events the
 * @wokwi/elements buttons send, by pointer or with Space/Enter while focused.
 */
function pressable(host: HTMLElement, pad: SVGElement): void {
  let down = false;
  const set = (on: boolean) => {
    if (down === on) return;
    down = on;
    host.dispatchEvent(new CustomEvent(on ? "button-press" : "button-release"));
  };
  pad.addEventListener("pointerdown", () => set(true));
  for (const e of ["pointerup", "pointerleave", "pointercancel", "blur"])
    pad.addEventListener(e, () => set(false));
  pad.addEventListener("keydown", (e) => {
    if (e.key === " " || e.key === "Enter") {
      e.preventDefault();
      set(true);
    }
  });
  pad.addEventListener("keyup", (e) => {
    if (e.key === " " || e.key === "Enter") set(false);
  });
}

function defineModule(def: PartDef): void {
  const keys = Object.keys(def.live ?? {});
  const markup = def.draw!();
  class ModuleElement extends HTMLElement {
    private values: Live = { ...def.live };
    private context: CanvasRenderingContext2D | null = null;
    /** A display's pixels; PartView writes them and calls redraw(). */
    imageData: ImageData | undefined;
    /** Colour of each pixel code, for displays with more than on/off pixels. */
    readonly ink = def.model === "epaper" ? EPAPER_INK : undefined;

    connectedCallback() {
      if (this.childElementCount) return;
      // Constant markup from packages/circuit, never user input.
      this.innerHTML = markup;
      // An img's children are hidden from assistive tech, so a drawing with a pad is a group.
      this.setAttribute("role", this.querySelector("[data-press]") ? "group" : "img");
      this.setAttribute("aria-label", def.label);
      const canvas = this.querySelector<HTMLCanvasElement>("canvas[data-screen]");
      this.context = canvas?.getContext("2d") ?? null;
      if (canvas && this.context) {
        this.imageData = this.context.createImageData(canvas.width, canvas.height);
        // Paper is white until the first refresh; OLED glass starts dark.
        if (def.model === "epaper") this.imageData.data.fill(255);
        else for (let i = 3; i < this.imageData.data.length; i += 4) this.imageData.data[i] = 255;
        this.redraw();
      }
      render(this, this.values);
      for (const pad of this.querySelectorAll<SVGElement>("[data-press]")) pressable(this, pad);
    }

    redraw() {
      if (this.context && this.imageData) this.context.putImageData(this.imageData, 0, 0);
    }

    /** Current live values, for tests and debugging. */
    get live(): Live {
      return { ...this.values };
    }

    set(key: string, value: unknown) {
      if (this.values[key] === value) return;
      this.values[key] = value;
      if (this.isConnected) render(this, this.values);
    }
  }
  for (const key of keys)
    Object.defineProperty(ModuleElement.prototype, key, {
      get(this: ModuleElement) {
        return this.live[key];
      },
      set(this: ModuleElement, value: unknown) {
        this.set(key, value);
      },
    });
  customElements.define(def.element, ModuleElement);
}

/** Web components for the modules IoTSprout draws itself (`iotsprout-*` tags with a `draw`). */
export function defineModuleElements(): void {
  for (const def of MODULES) if (def.draw && !customElements.get(def.element)) defineModule(def);
}
