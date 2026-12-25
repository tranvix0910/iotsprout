import type { RP2040, RPPIO, StateMachine } from "rp2040js";

/**
 * Runs the chip's PIO state machines on the simulated clock. rp2040js steps them from setTimeout,
 * so their pins would change at random simulated times. Here each machine wakes from an alarm at
 * its own clock divider's rate, and sleeps while it is stalled on a FIFO, a pin or an IRQ, so an
 * idle machine costs nothing.
 *
 * shortcut: PIO runs at the clock the sketch set (200 MHz in Arduino-Pico) while PicoRunner runs
 * the CPU at 125 MHz to stay near real time; use one clock if a sketch must count CPU cycles.
 */
export function clockPio(chip: RP2040): void {
  for (const pio of chip.pio) {
    pio.run = () => {}; // never the setTimeout loop
    const wakes = pio.machines.map((m) => clockMachine(chip, pio, m));
    const write = pio.writeUint32.bind(pio);
    pio.writeUint32 = (offset, value) => {
      write(offset, value);
      pio.checkChangedPins(); // an instruction run through SMx_INSTR can move pins
      for (const wake of wakes) wake();
    };
  }
}

/** Returns a function that starts or stops the machine to match its enable bit. */
function clockMachine(chip: RP2040, pio: RPPIO, machine: StateMachine): () => void {
  let scheduled = false;
  const after = (cycles: number) => {
    scheduled = true;
    // A divider of 0 means 65536.
    const divider = (machine.clockDivInt || 65536) + machine.clockDivFrac / 256;
    alarm.schedule((cycles * divider * 1e9) / chip.clkSys);
  };
  const alarm = chip.clock.createAlarm(() => {
    scheduled = false;
    const { cycles, pc } = machine;
    machine.step();
    pio.checkChangedPins();
    if (machine.waiting || scheduled) return;
    const spent = Math.max(1, machine.cycles - cycles);
    after(spent + (machine.pc <= pc ? skipCountdown(pio, machine) : 0));
  });

  // FIFO writes and reads, pin changes and IRQs end a stall through checkWait.
  const checkWait = machine.checkWait.bind(machine);
  machine.checkWait = () => {
    const stalled = machine.waiting;
    checkWait();
    if (stalled && !machine.waiting && machine.enabled && !scheduled)
      after(1 + Math.max(0, machine.waitDelay));
  };

  return () => {
    if (machine.enabled && !machine.waiting && !scheduled) after(1);
    else if (!machine.enabled && scheduled) {
      alarm.cancel();
      scheduled = false;
    }
  };
}

const NOPS = new Set([0xa021, 0xa042]); // mov x, x and mov y, y
const LONGEST_LOOP = 8;

/**
 * Servo and tone programs time their pulses by counting X or Y down at the full system clock,
 * millions of steps a second. If the machine is at the start of such a loop (only jumps on X and
 * Y and no-ops, no pin changes), takes all but the last few rounds at once and returns the PIO
 * cycles they last. A round repeats exactly until X or Y reaches 0 or X meets Y.
 */
function skipCountdown(pio: RPPIO, machine: StateMachine): number {
  const start = machine.pc;
  const { sidesetCount } = machine;
  const sideOptional = !!(machine.execCtrl & (1 << 30));
  const x0 = machine.x >>> 0;
  const y0 = machine.y >>> 0;
  let x = x0;
  let y = y0;
  let pc = start;
  let cycles = 0;
  for (let i = 0; i < LONGEST_LOOP; i++) {
    const op = pio.instructions[pc]!;
    const field = (op >> 8) & 0x1f;
    if (sidesetCount && (!sideOptional || field & 0x10)) return 0;
    cycles += 1 + (field & ((1 << (5 - sidesetCount)) - 1));
    let jump = false;
    if (op >> 13 === 0) {
      const condition = (op >> 5) & 7;
      if (condition === 0) jump = true;
      else if (condition === 1) jump = x === 0;
      else if (condition === 2) jump = x-- !== 0;
      else if (condition === 3) jump = y === 0;
      else if (condition === 4) jump = y-- !== 0;
      else if (condition === 5) jump = x !== y;
      else return 0;
      if (x < 0 || y < 0) return 0;
    } else if (!NOPS.has(op & 0xe0ff)) return 0;
    pc = jump ? op & 0x1f : pc === machine.wrapTop ? machine.wrapBottom : (pc + 1) & 0x1f;
    if (pc !== start) continue;
    const dx = x0 - x;
    const dy = y0 - y;
    if (!dx && !dy) return 0;
    const rounds =
      Math.floor(
        Math.min(
          dx ? x0 / dx : Infinity,
          dy ? y0 / dy : Infinity,
          dx !== dy ? Math.abs(x0 - y0) / Math.abs(dx - dy) : Infinity,
        ),
      ) - 2;
    if (rounds <= 0) return 0;
    machine.x = x0 - rounds * dx;
    machine.y = y0 - rounds * dy;
    machine.cycles += rounds * cycles;
    return rounds * cycles;
  }
  return 0;
}
