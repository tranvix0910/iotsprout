import { LOGIC_PARTS, drawPart } from "@iotsprout/circuit";

/**
 * Web components for the logic parts and breadboards (`iotsprout-*` tags), drawn from the
 * circuit package's own SVG markup so they work in the canvas like @wokwi/elements parts.
 */
export function defineLogicElements(): void {
  for (const def of LOGIC_PARTS) {
    if (customElements.get(def.element)) continue;
    const markup = drawPart(def.type);
    customElements.define(
      def.element,
      class extends HTMLElement {
        connectedCallback() {
          if (this.childElementCount) return;
          // Constant markup from packages/circuit, never user input.
          this.innerHTML = markup;
          this.setAttribute("role", "img");
          this.setAttribute("aria-label", def.label);
        }
      },
    );
  }
}
