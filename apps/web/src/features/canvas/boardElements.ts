import { drawPico } from "@iotsprout/circuit";

/**
 * Web components for boards @wokwi/elements does not draw: the Raspberry Pi Pico and Pico W
 * (`iotsprout-pi-pico`, `iotsprout-pi-pico-w`). Like the wokwi boards, the `led` property
 * lights the on-board LED.
 */
export function defineBoardElements(): void {
  for (const [tag, wireless, label] of [
    ["iotsprout-pi-pico", false, "Raspberry Pi Pico"],
    ["iotsprout-pi-pico-w", true, "Raspberry Pi Pico W"],
  ] as const) {
    if (customElements.get(tag)) continue;
    const markup = drawPico(wireless);
    customElements.define(
      tag,
      class extends HTMLElement {
        private lit = false;
        get led(): boolean {
          return this.lit;
        }
        set led(on: boolean) {
          this.lit = !!on;
          this.querySelector("#led")?.setAttribute("fill", this.lit ? "#4ade80" : "#3b2a00");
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
