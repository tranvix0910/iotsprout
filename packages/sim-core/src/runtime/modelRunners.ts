import { GPIOPinState, I2CMode, type RP2040 } from "rp2040js";
import { CLOCK_HZ, type SPIDevice } from "../avr/AvrRunner";
import type { Attiny85Runner, TinyPin } from "../avr/attiny85";
import type { I2CDevice } from "../avr/i2c";
import type { ArduinoPin } from "../avr/pins";
import type { ModelRunner } from "../devices/runner";
import type { PicoPin, PicoRunner, Rp2040Board } from "../rp2040/PicoRunner";

type Pin = ArduinoPin;
const CYCLES_PER_NANO = CLOCK_HZ / 1e9;

/**
 * Hardware bus pins in the simulator's names ("Dn" is GPIO n). From the Arduino-Pico variants:
 * the Pico's Wire is GP4/GP5 and SPI GP16/18/19; the Nano RP2040 Connect's Wire is GPIO 12/13
 * (A4/A5) and SPI GPIO 4/6/7 (D12/D13/D11). Both are the chip's I2C0 and SPI0.
 */
const RP2040_BUSES: Record<Rp2040Board, ModelRunner["board"]["buses"]> = {
  pico: { sda: "D4", scl: "D5", mosi: "D19", miso: "D16", sck: "D18" },
  picow: { sda: "D4", scl: "D5", mosi: "D19", miso: "D16", sck: "D18" },
  nanoconnect: { sda: "D12", scl: "D13", mosi: "D7", miso: "D4", sck: "D6" },
};

/**
 * Device models on an RP2040 board. Model time runs in 16 MHz cycles on the chip's own clock
 * (alarms), so the sketch sleeping in WFI wakes for them. Analog volts are on the models' 0–5 V
 * scale, read as a fraction of the 3.3 V full scale, like the page's dividers (engines.ts).
 *
 * shortcut: PIO is not stepped in simulated time (rp2040js runs it on setTimeout), so models fed
 * by PIO (Adafruit NeoPixel on the RP2040) see nothing; clock PIO in runFor if a lesson needs it.
 */
export function rp2040ModelRunner(
  runner: PicoRunner,
  board: Rp2040Board,
  toPico: (pin: string) => PicoPin | undefined,
  toName: (gpio: number) => string,
): ModelRunner {
  const chip = runner.chip;
  const clock = chip.clock;
  const pending = new Map<() => void, { cancel(): void; schedule(ns: number): void }[]>();
  const nanos = (cycles: number) => Math.max(0, cycles) / CYCLES_PER_NANO;
  const gp = (pin: string) => {
    const p = toPico(pin);
    if (!p) throw new Error(`Unknown RP2040 pin: ${pin}`);
    return p;
  };
  const gpio = (pin: string) => chip.gpio[Number(gp(pin).slice(2))]!;

  // ADC: a model's source is sampled when the conversion starts; other channels keep the value
  // the page set (channelValues).
  const analog = new Map<number, number | (() => number)>();
  let reading = 0;
  const done = clock.createAlarm(() => chip.adc.completeADCRead(reading, false));
  chip.adc.onADCRead = (channel) => {
    const src = analog.get(channel);
    const volts = typeof src === "function" ? src() : src;
    reading =
      volts === undefined
        ? (chip.adc.channelValues[channel] ?? 0)
        : Math.round((Math.min(5, Math.max(0, volts)) / 5) * 4095);
    done.schedule(chip.adc.sampleTime * 1000);
  };

  const buses = RP2040_BUSES[board];
  const i2c = new Map<number, I2CDevice>();
  let spi: SPIDevice | undefined;

  const models: ModelRunner = {
    cpu: {
      get cycles() {
        return clock.nanos * CYCLES_PER_NANO;
      },
      addClockEvent(callback, cycles) {
        const list = pending.get(callback) ?? [];
        const alarm = clock.createAlarm(() => {
          list.splice(list.indexOf(alarm), 1);
          if (!list.length) pending.delete(callback);
          callback();
        });
        list.push(alarm);
        pending.set(callback, list);
        alarm.schedule(nanos(cycles));
        return callback;
      },
      updateClockEvent(callback, cycles) {
        const alarm = pending.get(callback)?.[0];
        alarm?.schedule(nanos(cycles));
        return alarm !== undefined;
      },
      clearClockEvent(callback) {
        const list = pending.get(callback);
        const alarm = list?.shift();
        alarm?.cancel();
        if (list && !list.length) pending.delete(callback);
        return alarm !== undefined;
      },
    },
    get millis() {
      return runner.millis;
    },
    board: { id: "rp2040", buses },
    hasPin: (pin) => toPico(pin) !== undefined,
    adcChannel: (pin) => (/^A[0-3]$/.test(pin) ? Number(pin.slice(1)) : undefined),
    onArduinoPin: (fn) =>
      runner.onPin((pin, high) => fn(toName(Number(pin.slice(2))) as Pin, high)),
    onPortWrite: (fn) => {
      const off = chip.gpio.slice(0, 29).map((g) => g.addListener(() => fn()));
      return () => off.forEach((o) => o());
    },
    readPin: (pin) => runner.readPin(gp(pin)),
    isOutput: (pin) => runner.isOutput(gp(pin)),
    setPin: (pin, high) => runner.setPin(gp(pin), high),
    releasePin: (pin) => runner.releasePin(gp(pin)),
    setAnalog: (pin, volts) => {
      const channel = models.adcChannel(pin);
      if (channel === undefined) throw new Error(`${pin} is not an analog pin`);
      analog.set(channel, volts);
    },
    // Serial1 (UART0) and Serial2 (UART1); models talk to the hardware UARTs, not USB.
    writeSerial: (text, port = 0) => runner.writeSerial(text, port ? "uart1" : "uart0"),
    onSerial: (fn, port = 0) => runner.onSerial(fn, port ? "uart1" : "uart0"),
    addI2CDevice: (address, device) => {
      if (!i2c.size) attachI2c(chip, i2c, gpio(buses.sda), gpio(buses.scl), models);
      i2c.set(address, device);
    },
    setSPIDevice: (device) => {
      if (!spi) chip.spi[0]!.onTransmit = (byte) => chip.spi[0]!.completeTransmit(spi!(byte));
      spi = device;
    },
  };
  return models;
}

type Gpio = RP2040["gpio"][number];

/**
 * Routes the RP2040's I2C0 to devices by address. Arduino-Pico's Wire sends a zero-length write
 * (endTransmission after beginTransmission, as libraries do to detect a device) by bit-banging
 * SDA and SCL, so the address byte of that probe is decoded from the pins and ACKed here too.
 */
function attachI2c(
  chip: RP2040,
  devices: Map<number, I2CDevice>,
  sdaPin: Gpio,
  sclPin: Gpio,
  models: ModelRunner,
): void {
  const bus = chip.i2c[0]!;
  let active: I2CDevice | undefined;
  bus.onStart = () => bus.completeStart();
  bus.onConnect = (address, mode) => {
    const device = devices.get(address);
    const ack = device ? (device.connect?.(mode === I2CMode.Write) ?? true) : false;
    active = ack ? device : undefined;
    bus.completeConnect(ack);
  };
  bus.onWriteByte = (value) => bus.completeWrite(active?.write?.(value) ?? false);
  bus.onReadByte = () => bus.completeRead(active?.read?.() ?? 0xff);
  bus.onStop = () => {
    active?.stop?.();
    active = undefined;
    bus.completeStop();
  };

  // The probe: open-drain lines, low only while a pin is an output driving low.
  const sda = `D${sdaPin.index}` as Pin;
  const low = (g: Gpio) => g.value === GPIOPinState.Low;
  let lines = { sda: !low(sdaPin), scl: !low(sclPin) };
  let bits = -1; // -1: idle; 0–7: address bits received; 8: our ACK is on SDA
  let byte = 0;
  let probed: I2CDevice | undefined;
  const update = () => {
    const now = { sda: !low(sdaPin), scl: !low(sclPin) };
    const prev = lines;
    lines = now;
    if (prev.scl && now.scl && prev.sda !== now.sda) {
      if (!now.sda) {
        bits = 0; // START
        byte = 0;
      } else {
        probed?.stop?.(); // STOP
        probed = undefined;
        bits = -1;
      }
      return;
    }
    if (bits < 0) return;
    if (!prev.scl && now.scl && bits < 8) {
      byte = (byte << 1) | (now.sda ? 1 : 0);
      bits++;
    } else if (prev.scl && !now.scl && bits === 8) {
      // The falling edge after the 8th bit: ACK by holding SDA low until the next one.
      if (probed) {
        models.releasePin(sda);
        bits = -1;
        return;
      }
      const device = devices.get(byte >> 1);
      if (!device || !(device.connect?.((byte & 1) === 0) ?? true)) {
        bits = -1;
        return;
      }
      probed = device;
      models.setPin(sda, false);
    }
  };
  sdaPin.addListener(update);
  sclPin.addListener(update);
}

/**
 * Device models on the ATtiny85 (Franzininho): pins ("Dn" is PBn) and the ADC on PB2–PB5.
 *
 * shortcut: no I2C or SPI devices, as the chip's USI would need a bit-level bus model; the buses
 * are empty so bus devices stay unattached. Add a USI bus model when a lesson needs one.
 */
export function attinyModelRunner(runner: Attiny85Runner): ModelRunner {
  const pb = (pin: string) => {
    if (!/^D[0-5]$/.test(pin)) throw new Error(`Unknown ATtiny85 pin: ${pin}`);
    return `PB${pin[1]}` as TinyPin;
  };
  const ADC: Record<string, number> = { D5: 0, D2: 1, D4: 2, D3: 3 };
  return {
    cpu: runner.cpu,
    get millis() {
      return runner.millis;
    },
    board: { id: "attiny85", buses: { sda: "", scl: "", mosi: "", miso: "", sck: "" } },
    hasPin: (pin) => /^D[0-5]$/.test(pin),
    adcChannel: (pin) => ADC[pin],
    onArduinoPin: (fn) => runner.onPin((pin, high) => fn(`D${pin[2]}` as Pin, high)),
    onPortWrite: (fn) => {
      const listener = () => fn();
      runner.port.addListener(listener);
      return () => runner.port.removeListener(listener);
    },
    readPin: (pin) => runner.readPin(pb(pin)),
    isOutput: (pin) => runner.isOutput(pb(pin)),
    setPin: (pin, high) => runner.setPin(pb(pin), high),
    releasePin: (pin) => runner.releasePin(pb(pin)),
    setAnalog: (pin, volts) => runner.setAnalog(pb(pin), volts),
    writeSerial: (text) => runner.writeSerial(text),
    onSerial: (fn) => runner.onSerial(fn),
    addI2CDevice: () => {},
    setSPIDevice: () => {},
  };
}
