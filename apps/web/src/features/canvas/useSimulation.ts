"use client";
import { modelBindings, partDef, type Resolution } from "@iotsprout/circuit";
import {
  Esp32Client,
  SimulatorClient,
  type Esp32Board,
  type ModelInputValue,
  type ModelView,
  type SimulatorEvents,
} from "@iotsprout/sim-core";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { browserLink } from "../iot/link";
import { RobotRun, robotOf } from "../robot/run";
import { esp32Sim, fromEsp32Pin } from "./esp32";
import { inputCommands, liveFrame, PinTracker, type LiveFrame } from "./live";
import type { CanvasStore } from "./store";

export type RunState = "stopped" | "loading" | "running" | "error";

/**
 * What both simulators offer the canvas, in the circuit's pin names ("D13", "A0"): the Worker
 * (SimulatorClient) and the esp32-sim service (Esp32Client through esp32Sim).
 */
interface Sim {
  setPin(pin: string, high: boolean): void;
  releasePin(pin: string): void;
  setAnalog(pin: string, volts: number): void;
  writeSerial(text: string): void;
  input(part: string, name: string, value: ModelInputValue): void;
  dispose(): void;
}

/** The esp32-sim session URL the server hands out, or undefined when ESP32 is not set up. */
async function esp32SessionUrl(): Promise<string | undefined> {
  const res = await fetch("/api/esp32", { cache: "no-store" }).catch(() => undefined);
  const body = (await res?.json().catch(() => undefined)) as { url?: string } | undefined;
  return body?.url;
}

/** Plays one square-wave tone per sounding buzzer. */
class Tones {
  private ctx: AudioContext | undefined;
  private voices = new Map<string, OscillatorNode>();

  /** Must be called from a click so the browser allows audio. */
  unlock(): void {
    if (typeof AudioContext === "undefined") return;
    this.ctx ??= new AudioContext();
    void this.ctx.resume();
  }

  update(tones: Record<string, number>): void {
    const ctx = this.ctx;
    if (!ctx) return;
    for (const [id, osc] of this.voices)
      if (!(id in tones)) {
        osc.stop();
        this.voices.delete(id);
      }
    for (const [id, hz] of Object.entries(tones)) {
      let osc = this.voices.get(id);
      if (!osc) {
        osc = ctx.createOscillator();
        osc.type = "square";
        const gain = ctx.createGain();
        gain.gain.value = 0.05; // square waves are loud
        osc.connect(gain).connect(ctx.destination);
        osc.start();
        this.voices.set(id, osc);
      }
      osc.frequency.setValueAtTime(hz, ctx.currentTime);
    }
  }

  stop(): void {
    this.update({});
  }
}

/**
 * Runs firmware in the sim-core Web Worker and keeps the canvas in step: board outputs light
 * LEDs, move servos and sound buzzers; buttons and knobs on the canvas drive the board's inputs.
 */
export function useSimulation(store: CanvasStore, events: { onSerial?(text: string): void } = {}) {
  const [state, setState] = useState<RunState>("stopped");
  const [error, setError] = useState<string>();
  const [frame, setFrame] = useState<LiveFrame>();
  const [devices, setDevices] = useState<Record<string, ModelView>>({});
  /** The 3D sandbox of a robot project while it runs. */
  const [robot, setRobot] = useState<RobotRun>();
  const client = useRef<Sim | undefined>(undefined);
  const network = useRef<{ close(): void } | undefined>(undefined);
  const tracker = useRef(new PinTracker());
  const last = useRef<{ resolution?: Resolution; key?: string }>({});
  const tones = useRef(new Tones());
  const onSerial = useRef(events.onSerial);
  useEffect(() => {
    onSerial.current = events.onSerial;
  });

  const update = useCallback(() => {
    const c = client.current;
    if (!c) return;
    const next = liveFrame(store.getState().project, tracker.current);
    for (const cmd of inputCommands(last.current.resolution, next.resolution)) {
      if (cmd.type === "setPin") c.setPin(cmd.pin, cmd.high);
      else if (cmd.type === "releasePin") c.releasePin(cmd.pin);
      else c.setAnalog(cmd.pin, cmd.volts);
    }
    last.current.resolution = next.resolution;
    tones.current.update(next.tones);
    // Pin batches arrive every frame; only re-render when what is shown changes.
    const key = JSON.stringify([next.props, next.board]);
    if (key !== last.current.key) {
      last.current.key = key;
      setFrame(next);
    }
  }, [store]);

  const stop = useCallback(() => {
    client.current?.dispose();
    client.current = undefined;
    network.current?.close();
    network.current = undefined;
    tracker.current.reset();
    last.current = {};
    tones.current.stop();
    setFrame(undefined);
    setDevices({});
    setRobot(undefined);
    setState("stopped");
  }, []);

  const fail = useCallback((message: string) => {
    setError(message);
    setState("error");
  }, []);

  /** Runs ESP32 firmware (a base64 flash image) in the esp32-sim service. */
  const startEsp32 = useCallback(
    async (flash: string, fqbn: Esp32Board) => {
      const url = await esp32SessionUrl();
      if (!url) return fail("ESP32 simulation is not set up on this server (ESP32_SIM_URL).");
      const outputs = new Set<`D${number}`>();
      const esp = Esp32Client.connect(url, {
        onPins: (raw) => {
          const changes = raw.map((ch) => ({ ...ch, pin: fromEsp32Pin(ch.pin) }));
          // The firmware harness reports levels only for pins set as OUTPUT.
          for (const ch of changes) outputs.add(ch.pin);
          tracker.current.setModes({ outputs: [...outputs], pullups: [] });
          tracker.current.apply(changes, changes.at(-1)?.ms ?? 0);
          update();
        },
        onSerial: (text) => onSerial.current?.(text),
        onError: fail,
        onEnded: (reason) => {
          if (client.current === c) fail(reason);
        },
      });
      const c = esp32Sim(esp, fqbn);
      client.current = c;
      try {
        await esp.load(flash, fqbn);
        if (client.current === c) setState("running");
      } catch (e) {
        if (client.current === c) fail(e instanceof Error ? e.message : String(e));
      }
    },
    [fail, update],
  );

  const start = useCallback(
    /**
     * Runs compiled firmware for the project's board: `hex` on AVR boards, `bin` (base64) on
     * the RP2040, `flash` (base64) on the ESP32. With `network`, the sketch's IoTSproutMQTT
     * calls go to the user's MQTT space.
     */
    async (
      firmware: { hex?: string; bin?: string; flash?: string },
      opts: { network?: boolean } = {},
    ) => {
      stop();
      tones.current.unlock();
      setError(undefined);
      setState("loading");
      const def = partDef(store.getState().project.board).board!;
      if (def.engine === "esp32") {
        if (!firmware.flash) return fail("The compiler returned no ESP32 flash image.");
        return startEsp32(firmware.flash, def.fqbn as Esp32Board);
      }
      const events: SimulatorEvents = {
        onModes: (m) => {
          tracker.current.setModes(m);
          update();
        },
        onPins: (changes, ms) => {
          tracker.current.apply(changes, ms);
          update();
        },
        onSerial: (text) => onSerial.current?.(text),
        onDevices: (views) => setDevices(views),
        onError: fail,
      };
      // Robot projects run in the robot worker (CPU + Rapier). Its module loads only here,
      // so pages and projects without a robot never fetch the physics engine.
      const sandbox = robotOf(store.getState().project);
      let c: SimulatorClient;
      if (sandbox) {
        const marker = { dispose() {} } as Sim;
        client.current = marker;
        const { createRobotSimulator } = await import("@iotsprout/world/client");
        if (client.current !== marker) return; // stopped while loading
        let run: RobotRun | undefined;
        c = createRobotSimulator({
          ...events,
          onWorld: (bodies) => run?.onWorld(bodies),
          onPoses: (poses, ms, telemetry) => run?.onPoses(poses, ms, telemetry),
          onReplay: (r) => run?.onReplay(r),
        });
        run = new RobotRun(c);
        setRobot(run);
        // Seed 1: the same code and sandbox always give the same run.
        c.robot(sandbox.robot, sandbox.world, 1);
      } else c = SimulatorClient.create(events);
      client.current = c;
      try {
        const project = store.getState().project;
        const board = partDef(project.board).board!;
        // Gates, flip-flops and 74HC chips run on the page, fed every board edge in order.
        tracker.current.useLogic(project);
        // Transistors, capacitors, regulators: one analog circuit, stepped with every pin edge.
        tracker.current.useAnalog(project);
        // Device models run from the circuit as wired when Run was pressed.
        const models = modelBindings(project).map(({ part, model, pins, props }) => ({
          part,
          model,
          pins,
          props,
        }));
        let transport;
        if (opts.network) {
          transport = await browserLink().attach(c.networkSink);
          if (client.current !== c) return transport.close(); // stopped while connecting
          network.current = transport;
        }
        const engine = board.engine as Exclude<typeof board.engine, "esp32">;
        await c.load({ hex: firmware.hex, bin: firmware.bin, board: engine, models }, transport);
        if (client.current === c) setState("running");
      } catch {
        // onError already reported it
      }
    },
    [stop, update, store, fail, startEsp32],
  );

  // Circuit edits while running (pressing a button, turning a knob) change the inputs at once,
  // and a changed prop of a model part (a DHT22's temperature) goes to its device.
  useEffect(
    () =>
      store.subscribe((s, prev) => {
        if (s.project === prev.project) return;
        update();
        const c = client.current;
        if (!c) return;
        for (const part of s.project.parts) {
          const before = prev.project.parts.find((p) => p.id === part.id);
          if (!before || before.props === part.props || !partDef(part.type).model) continue;
          for (const [k, v] of Object.entries(part.props))
            if (before.props[k] !== v) c.input(part.id, k, v);
        }
      }),
    [store, update],
  );
  useEffect(() => stop, [stop]);

  const writeSerial = useCallback((text: string) => client.current?.writeSerial(text), []);
  /** A canvas input for a running device model (a key, a sensor value). */
  const input = useCallback(
    (part: string, name: string, value: ModelInputValue) =>
      client.current?.input(part, name, value),
    [],
  );

  // What the canvas draws while running: device outputs over the resolver's part states.
  const running = state === "running";
  const live = useMemo(() => {
    if (!running) return undefined;
    const merged: Record<string, Record<string, unknown>> = { ...frame?.props };
    for (const [id, view] of Object.entries(devices)) merged[id] = { ...merged[id], ...view };
    return merged;
  }, [running, frame?.props, devices]);

  return {
    state,
    error,
    frame,
    devices,
    live,
    start,
    stop,
    writeSerial,
    input,
    running,
    robot,
  };
}
