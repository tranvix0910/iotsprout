import type { Esp32Board, Esp32Client, Esp32Pin } from "@iotsprout/sim-core";

/**
 * The circuit names ESP32 GPIO n "Dn" (packages/circuit, esp32DevkitV1); the esp32-sim service
 * names it "GPIOn". Undefined for names the chip has no pin for ("A0", or GPIO 40 on the ESP32).
 */
export function toEsp32Pin(
  pin: string,
  gpios = ESP32_GPIOS["esp32:esp32:esp32"],
): Esp32Pin | undefined {
  const m = /^D(\d+)$/.exec(pin);
  return m && Number(m[1]) < gpios ? `GPIO${Number(m[1])}` : undefined;
}

/** GPIO count of each chip (SOC_GPIO_PIN_COUNT), as esp32-sim checks it (app/qemu.py). */
export const ESP32_GPIOS: Record<Esp32Board, number> = {
  "esp32:esp32:esp32": 40,
  "esp32:esp32:esp32s3": 49,
  "esp32:esp32:esp32c3": 22,
};

export const fromEsp32Pin = (pin: Esp32Pin): `D${number}` => `D${Number(pin.slice(4))}`;

/**
 * The canvas's simulator API on top of an esp32-sim session. The circuit resolves dividers on a
 * 5 V scale; the ESP32's ADC reads 0–3.3 V, so a divider across its supply keeps its fraction.
 */
export function esp32Sim(client: Esp32Client, board: Esp32Board = "esp32:esp32:esp32") {
  const each = (pin: string, fn: (gpio: Esp32Pin) => void) => {
    const gpio = toEsp32Pin(pin, ESP32_GPIOS[board]);
    if (gpio) fn(gpio);
  };
  return {
    setPin: (pin: string, high: boolean) => each(pin, (g) => client.setPin(g, high)),
    releasePin: (pin: string) => each(pin, (g) => client.releasePin(g)),
    setAnalog: (pin: string, volts: number) =>
      each(pin, (g) => client.setAnalog(g, (Math.min(5, Math.max(0, volts)) * 3.3) / 5)),
    writeSerial: (text: string) => client.writeSerial(text),
    // Device models do not run on the ESP32 yet; their canvas inputs have nowhere to go.
    input: () => {},
    dispose: () => client.dispose(),
  };
}
