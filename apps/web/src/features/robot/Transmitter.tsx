"use client";
import { useEffect, useRef, useState } from "react";
import {
  CENTRED,
  channelMicros,
  gamepadSticks,
  keyboardSticks,
  RC_KEYS,
  type Sticks,
} from "./gamepad";

const NAMES = ["Aileron", "Elevator", "Throttle", "Rudder", "Arm", "Mode"];

/**
 * The virtual RC transmitter (T15.11). While "Transmitter on" is checked and the sandbox has
 * focus, the keyboard (or the first connected gamepad) moves the sticks; every 20 ms the
 * channels that changed go to each RC receiver part on the canvas as `ch1`…`ch6` inputs, and
 * the receiver model sends them to the board as PPM or SBUS.
 */
export function Transmitter({
  receivers,
  send,
  focusTarget,
}: {
  /** Ids of the rc-receiver parts in the circuit. */
  receivers: string[];
  send(part: string, name: string, value: number): void;
  /** The element whose key presses drive the sticks (the sandbox panel). */
  focusTarget: React.RefObject<HTMLElement | null>;
}) {
  const [on, setOn] = useState(false);
  const [sticks, setSticks] = useState<Sticks>(CENTRED);
  const [pad, setPad] = useState<string>();
  const state = useRef({
    sticks: CENTRED,
    keys: new Set<string>(),
    sent: [] as number[],
    held: { arm: false, mode: false },
  });
  // Playground passes a new receivers array on every render; reading it through a ref keeps the
  // 20 ms interval alive, otherwise a page that re-renders faster than that never sends.
  const out = useRef({ receivers, send });
  useEffect(() => {
    out.current = { receivers, send };
  });

  useEffect(() => {
    const el = focusTarget.current;
    if (!on || !el) return;
    const s = state.current;
    const down = (e: KeyboardEvent) => {
      if (!RC_KEYS.has(e.code)) return;
      e.preventDefault();
      if (e.code === "Digit1" && !e.repeat) s.sticks = { ...s.sticks, arm: !s.sticks.arm };
      if (e.code === "Digit2" && !e.repeat) s.sticks = { ...s.sticks, mode: !s.sticks.mode };
      s.keys.add(e.code);
    };
    const up = (e: KeyboardEvent) => s.keys.delete(e.code);
    const blur = () => s.keys.clear();
    el.addEventListener("keydown", down);
    el.addEventListener("keyup", up);
    el.addEventListener("blur", blur, true);
    let last = performance.now();
    const id = setInterval(() => {
      const now = performance.now();
      const gp =
        typeof navigator.getGamepads === "function"
          ? navigator.getGamepads().find((g) => g?.connected)
          : undefined;
      if (gp) {
        const r = gamepadSticks(gp, s.sticks, s.held);
        s.sticks = r.sticks;
        s.held = r.held;
      } else s.sticks = keyboardSticks(s.keys, s.sticks, (now - last) / 1000);
      last = now;
      setPad(gp?.id);
      setSticks(s.sticks);
      const ch = channelMicros(s.sticks);
      ch.forEach((v, i) => {
        if (s.sent[i] === v) return;
        s.sent[i] = v;
        for (const part of out.current.receivers) out.current.send(part, `ch${i + 1}`, v);
      });
    }, 20);
    return () => {
      clearInterval(id);
      el.removeEventListener("keydown", down);
      el.removeEventListener("keyup", up);
      el.removeEventListener("blur", blur, true);
      s.sent = [];
    };
  }, [on, focusTarget]);

  const ch = channelMicros(sticks);
  return (
    <section aria-label="RC transmitter" className="flex flex-col gap-2 text-xs">
      <label className="flex items-center gap-2 text-sm text-stone-200">
        <input
          type="checkbox"
          checked={on}
          onChange={(e) => setOn(e.target.checked)}
          data-testid="transmitter-on"
        />
        Transmitter on
      </label>
      {!receivers.length && (
        <p className="text-stone-400">Add an RC receiver to the circuit to fly or drive by hand.</p>
      )}
      <p className="text-stone-400">
        {pad
          ? `Gamepad: ${pad}`
          : "Keys (click the 3D view first): W/S pitch, A/D roll, Q/E yaw, R/F throttle, 1 arm, 2 mode. A gamepad works too."}
      </p>
      <ul className="grid grid-cols-2 gap-x-3 gap-y-0.5 font-mono" data-testid="rc-channels">
        {ch.map((v, i) => (
          <li key={i} data-channel={i + 1} data-micros={v}>
            <span className="text-stone-400">
              {i + 1} {NAMES[i]}
            </span>{" "}
            <span className="text-stone-100">{v} µs</span>
          </li>
        ))}
      </ul>
    </section>
  );
}
