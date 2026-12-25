import { ANALOG_PART_DEFS } from "@iotsprout/circuit";

/**
 * Web components for the analog parts (`iotsprout-analog-*` tags). Each draws its part's own
 * SVG from packages/circuit for the props in its `analogProps` property, so a capacitor shows
 * its value, the bench supply its voltage and a meter its live reading.
 */
export function defineAnalogElements(): void {
  for (const def of ANALOG_PART_DEFS) {
    const analog = def.analog!;
    if (customElements.get(def.element)) continue;
    customElements.define(
      def.element,
      class extends HTMLElement {
        private props: Record<string, unknown> = {};
        private live: unknown;
        private drawn: string | undefined;

        get analogProps(): Record<string, unknown> {
          return this.props;
        }

        set analogProps(value: Record<string, unknown>) {
          this.props = value;
          this.draw();
        }

        /** A meter's live value while the circuit runs; anything but a number shows dashes. */
        set reading(value: unknown) {
          this.live = value;
          this.draw();
        }

        connectedCallback() {
          this.setAttribute("role", "img");
          this.setAttribute("aria-label", def.label);
          this.draw();
        }

        private draw() {
          // Markup built in packages/circuit from numbers and a fixed list of shapes, never
          // from free text in the project.
          const markup = analog.svg({ ...analog.defaults, ...this.props, reading: this.live });
          if (markup === this.drawn) return;
          this.drawn = markup;
          this.innerHTML = markup;
        }
      },
    );
  }
}
