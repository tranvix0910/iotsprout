"use client";
import type { Resolution } from "@iotsprout/circuit";
import { SimulatorClient } from "@iotsprout/sim-core";
import { browserLink } from "../iot/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { inputCommands, liveFrame, PinTracker, type LiveFrame } from "./live";
import type { CanvasStore } from "./store";

export type RunState = "stopped" | "loading" | "running" | "error";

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
  const client = useRef<SimulatorClient | undefined>(undefined);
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

  const start = useCallback(
    /** With `network`, the sketch's IoTSproutMQTT calls go to the user's MQTT space. */
    async (hex: string, opts: { network?: boolean } = {}) => {
      stop();
      tones.current.unlock();
      setError(undefined);
      setState("loading");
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
        onError: (message) => {
          setError(message);
          setState("error");
        },
      });
      client.current = c;
      try {
        let transport;
        if (opts.network) {
          transport = await browserLink().attach(c.networkSink);
          if (client.current !== c) return transport.close(); // stopped while connecting
          network.current = transport;
        }
        await c.load(hex, transport);
        if (client.current === c) setState("running");
      } catch {
        // onError already reported it
      }
    },
    [stop, update],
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
