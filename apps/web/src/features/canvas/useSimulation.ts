"use client";
import { boardOf, type BoardId, type Resolution } from "@iotsprout/circuit";
import { Esp32Client, SimulatorClient, type Esp32Board, type SimBoard } from "@iotsprout/sim-core";
import { browserLink } from "../iot/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { inputCommands, liveFrame, PinTracker, type LiveFrame } from "./live";
import type { CanvasStore } from "./store";

export type RunState = "stopped" | "loading" | "running" | "error";

/** What both simulators offer the canvas: the Worker (SimulatorClient) and esp32-sim (Esp32Client). */
interface Sim {
  setPin(pin: string, high: boolean): void;
  releasePin(pin: string): void;
  setAnalog(pin: string, volts: number): void;
  writeSerial(text: string): void;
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
      const outputs = new Set<string>();
      const c = Esp32Client.connect(url, {
        onPins: (changes) => {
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
      client.current = c;
      try {
        await c.load(flash, fqbn);
        if (client.current === c) setState("running");
      } catch (e) {
        if (client.current === c) fail(e instanceof Error ? e.message : String(e));
      }
    },
    [fail, update],
  );

  const start = useCallback(
    /**
     * Runs compiled firmware for `board` (the Uno by default). With `network`, the sketch's
     * IoTSproutMQTT calls go to the user's MQTT space.
     */
    async (hex: string, opts: { network?: boolean; board?: BoardId } = {}) => {
      stop();
      tones.current.unlock();
      setError(undefined);
      setState("loading");
      const def = boardOf(opts.board ?? "arduino-uno")!;
      if (def.sim === "esp32") return startEsp32(hex, def.fqbn as Esp32Board);
      const c = SimulatorClient.create({
        onModes: (m) => {
          tracker.current.setModes(m);
          update();
        },
        onPins: (changes, ms) => {
          tracker.current.apply(changes, ms);
          update();
        },
        onSerial: (text) => onSerial.current?.(text),
        onError: fail,
      });
      client.current = c;
      try {
        let transport;
        if (opts.network) {
          transport = await browserLink().attach(c.networkSink);
          if (client.current !== c) return transport.close(); // stopped while connecting
          network.current = transport;
        }
        await c.load(hex, transport, def.sim as SimBoard);
        if (client.current === c) setState("running");
      } catch {
        // onError already reported it
      }
    },
    [stop, update, fail, startEsp32],
  );

  // Circuit edits while running (pressing a button, turning a knob) change the inputs at once.
  useEffect(
    () => store.subscribe((s, prev) => s.project !== prev.project && update()),
    [store, update],
  );
  useEffect(() => stop, [stop]);

  const writeSerial = useCallback((text: string) => client.current?.writeSerial(text), []);

  return { state, error, frame, start, stop, writeSerial, running: state === "running" };
}
