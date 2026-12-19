"use client";
import type { PhysicsTelemetry } from "@iotsprout/sim-core";
import { useEffect, useState } from "react";
import type { RobotRun } from "./run";

const f = (v: number, digits = 2) => (Number.isFinite(v) ? v.toFixed(digits) : "–");

/**
 * The telemetry panel: the robot's state as text, readable by screen readers. Refreshes 4 times
 * a second (a live region announcing 60 updates a second would be unusable), and announces
 * only when the learner asks with "Read aloud", so it never talks over a screen reader.
 */
export function Telemetry({ run, at }: { run: RobotRun; at: number | undefined }) {
  const [t, setT] = useState<{ ms: number; tel: PhysicsTelemetry } | undefined>();
  const [announce, setAnnounce] = useState(false);
  useEffect(() => {
    const read = () => {
      const fr = at === undefined ? run.log.latest : run.log.at(at);
      if (fr?.telemetry) setT({ ms: fr.ms, tel: fr.telemetry });
    };
    read();
    const id = setInterval(read, 250);
    return () => clearInterval(id);
  }, [run, at]);

  if (!t) return <p className="text-sm text-stone-400">Waiting for the sandbox…</p>;
  const { tel, ms } = t;
  const speed = Math.hypot(tel.velocity[0], tel.velocity[2]);
  const rows: [string, string, string][] = [
    ["time", "Time", `${f(ms / 1000, 2)} s`],
    ["x", "Position x", `${f(tel.position[0], 3)} m`],
    ["y", "Position y (height)", `${f(tel.position[1], 3)} m`],
    ["z", "Position z", `${f(tel.position[2], 3)} m`],
    ["speed", "Speed", `${f(speed, 3)} m/s`],
    ["heading", "Heading", `${f(tel.heading, 1)}°`],
    ["pitch", "Pitch", `${f(tel.pitch, 1)}°`],
    ["roll", "Roll", `${f(tel.roll, 1)}°`],
    ["yawrate", "Turn rate", `${f((tel.angularVelocity[1] * 180) / Math.PI, 1)} °/s`],
  ];
  if (tel.battery)
    rows.push([
      "battery",
      "Battery",
      `${f(tel.battery.volts, 2)} V, ${Math.round(tel.battery.soc * 100)}%`,
    ]);
  for (const [id, v] of Object.entries(tel.inputs)) rows.push([`in-${id}`, `Input ${id}`, f(v, 3)]);
  for (const s of tel.sensors)
    rows.push([
      `s-${s.part}`,
      `${s.part} (${s.kind})`,
      s.kind === "line"
        ? s.hit
          ? "over the line"
          : "off the line"
        : s.range !== undefined
          ? `${f(s.range * 100, 1)} cm`
          : s.from.every((v, i) => v === s.to[i])
            ? "—" // no ray: depth, GPS, IMU and the like are read by the sketch
            : "nothing in range",
    ]);

  return (
    <section aria-label="Telemetry" className="flex flex-col gap-2 text-sm">
      <div className="flex items-center justify-between">
        <h3 className="font-semibold text-stone-200">Telemetry</h3>
        <label className="flex items-center gap-1 text-xs text-stone-400">
          <input
            type="checkbox"
            checked={announce}
            onChange={(e) => setAnnounce(e.target.checked)}
          />
          Read aloud
        </label>
      </div>
      <dl
        data-testid="telemetry"
        data-step={tel.step}
        aria-live={announce ? "polite" : "off"}
        aria-atomic="false"
        className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-0.5 font-mono text-xs"
      >
        {rows.map(([id, label, value]) => (
          <div key={id} className="contents">
            <dt className="text-stone-400">{label}</dt>
            <dd className="text-stone-100" data-telemetry={id}>
              {value}
            </dd>
          </div>
        ))}
      </dl>
    </section>
  );
}
