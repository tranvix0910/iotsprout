import { PARTS, drawPico } from "@iotsprout/circuit";

/**
 * Web components for boards @wokwi/elements does not draw: the Raspberry Pi Pico and Pico W
 * (`iotsprout-pi-pico`, `iotsprout-pi-pico-w`) and the boards whose part has a `draw` (Micro,
 * Pro Mini, ESP32-S3 and C3 DevKits). Like the wokwi boards, the `led` property lights the
 * on-board LED, in the colour of its `data-on`.
 */
export function defineBoardElements(): void {
  const drawn = Object.values(PARTS).filter((d) => d.board && d.draw);
  for (const [tag, markup, label] of [
    ["iotsprout-pi-pico", drawPico(false), "Raspberry Pi Pico"],
    ["iotsprout-pi-pico-w", drawPico(true), "Raspberry Pi Pico W"],
    ...drawn.map((d) => [d.element, d.draw!(), d.label] as const),
  ] as const) {
    if (customElements.get(tag)) continue;
    customElements.define(
      tag,
      class extends HTMLElement {
        private lit = false;
        get led(): boolean {
          return this.lit;
        }
        set led(on: boolean) {
          this.lit = !!on;
          const led = this.querySelector<SVGElement>("#led");
          led?.setAttribute(
            "fill",
            this.lit ? (led.dataset.on ?? "#4ade80") : (led.dataset.off ?? "#3b2a00"),
          );
        }
        connectedCallback() {
          if (this.childElementCount) return;
          // Constant markup from packages/circuit, never user input.
          this.innerHTML = markup;
          this.setAttribute("role", "img");
          this.setAttribute("aria-label", label);
          this.led = this.lit;
        }
      },
    );
  }
}
