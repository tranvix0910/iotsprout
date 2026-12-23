"use client";
import { linePoints, rampCorners, signalAt, worldSpec } from "@iotsprout/world/spec";
import { useEffect, useMemo, useRef } from "react";
import { bodyPose } from "./frames";
import { markColor } from "./marks3d";
import type { RobotRun } from "./run";
import type { Overlays } from "./SandboxView";

/**
 * The top-down 2D view (plan section 6): the sandbox seen from above on a plain canvas, for
 * machines without WebGL or too slow for 3D. Draws the floor, lines, walls, obstacles, goals,
 * the robot as an arrow at its pose, and the same overlays as the 3D view.
 */
export function TopDown2D({
  run,
  world,
  overlays,
  at,
}: {
  run: RobotRun;
  world: unknown;
  overlays: Overlays;
  at: number | undefined;
}) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const spec = useMemo(() => {
    const r = worldSpec.safeParse(world);
    return r.success ? r.data : undefined;
  }, [world]);

  useEffect(() => {
    let raf = 0;
    const draw = () => {
      raf = requestAnimationFrame(draw);
      const el = canvas.current;
      const ctx = el?.getContext("2d");
      if (!el || !ctx || !spec) return;
      const w = (el.width = el.clientWidth * devicePixelRatio);
      const h = (el.height = el.clientHeight * devicePixelRatio);
      const [sx, sz] = spec.floor.size;
      const k = Math.min(w / sx, h / sz) * 0.95;
      // World x to the right, z down: the same as looking down from +y with x right.
      const X = (x: number) => w / 2 + x * k;
      const Z = (z: number) => h / 2 + z * k;
      ctx.fillStyle = "#1c1917";
      ctx.fillRect(0, 0, w, h);
      ctx.fillStyle = spec.floor.color;
      ctx.fillRect(X(-sx / 2), Z(-sz / 2), sx * k, sz * k);
      if (spec.water) {
        const [[x0, z0], [x1, z1]] = spec.water.area ?? [
          [-sx / 2, -sz / 2],
          [sx / 2, sz / 2],
        ];
        ctx.fillStyle = "#2b6cb099";
        ctx.fillRect(
          X(Math.min(x0, x1)),
          Z(Math.min(z0, z1)),
          Math.abs(x1 - x0) * k,
          Math.abs(z1 - z0) * k,
        );
      }
      for (const g of spec.goals) {
        ctx.fillStyle = g.color + "66";
        if (g.halfSize)
          ctx.fillRect(
            X(g.center[0] - g.halfSize[0]),
            Z(g.center[1] - g.halfSize[1]),
            g.halfSize[0] * 2 * k,
            g.halfSize[1] * 2 * k,
          );
        else {
          ctx.beginPath();
          ctx.arc(X(g.center[0]), Z(g.center[1]), (g.radius ?? 0.1) * k, 0, Math.PI * 2);
          ctx.fill();
        }
      }
      for (const t of spec.tags) {
        ctx.fillStyle = t.color;
        ctx.beginPath();
        ctx.arc(X(t.position[0]), Z(t.position[1]), Math.max(t.radius * k, 2), 0, Math.PI * 2);
        ctx.fill();
      }
      for (const r of spec.ramps) {
        const c = rampCorners(r);
        ctx.fillStyle = r.color;
        ctx.beginPath();
        [c[0]!, c[2]!, c[3]!, c[1]!].forEach((p, i) =>
          i ? ctx.lineTo(X(p[0]), Z(p[2])) : ctx.moveTo(X(p[0]), Z(p[2])),
        );
        ctx.fill();
      }
      ctx.lineCap = "round";
      for (const l of spec.floor.lines) {
        ctx.strokeStyle = l.color;
        ctx.lineWidth = Math.max(1, l.width * k);
        ctx.beginPath();
        linePoints(l).forEach(([x, z], i) => (i ? ctx.lineTo(X(x), Z(z)) : ctx.moveTo(X(x), Z(z))));
        ctx.stroke();
      }
      for (const g of spec.gates) {
        const h = (g.heading * Math.PI) / 180;
        const dx = Math.sin(h) * (g.width / 2),
          dz = Math.cos(h) * (g.width / 2);
        ctx.strokeStyle = g.color;
        ctx.lineWidth = 4;
        ctx.beginPath();
        ctx.moveTo(X(g.center[0] - dx), Z(g.center[1] - dz));
        ctx.lineTo(X(g.center[0] + dx), Z(g.center[1] + dz));
        ctx.stroke();
      }
      for (const wl of spec.walls) {
        ctx.strokeStyle = wl.color;
        ctx.lineWidth = Math.max(2, wl.thickness * k);
        ctx.beginPath();
        ctx.moveTo(X(wl.from[0]), Z(wl.from[1]));
        ctx.lineTo(X(wl.to[0]), Z(wl.to[1]));
        ctx.stroke();
      }
      for (const sh of spec.sheets) {
        ctx.fillStyle = sh.color;
        ctx.fillRect(
          X(sh.center[0] - sh.size[0] / 2),
          Z(sh.center[1] - sh.size[1] / 2),
          sh.size[0] * k,
          sh.size[1] * k,
        );
      }
      for (const o of spec.obstacles) {
        ctx.fillStyle = o.color;
        const r = o.shape === "box" ? Math.max(o.size[0], o.size[2]) / 2 : o.radius;
        ctx.fillRect(X(o.position[0] - r), Z(o.position[2] - r), 2 * r * k, 2 * r * k);
      }
      const frame = at === undefined ? run.log.latest : run.log.at(at);
      if (!frame) return;
      for (const s of spec.signals) {
        ctx.fillStyle = signalAt(s, frame.ms).color;
        ctx.beginPath();
        ctx.arc(X(s.position[0]), Z(s.position[1]), Math.max(4, 0.03 * k), 0, Math.PI * 2);
        ctx.fill();
      }
      for (const tr of run.marks.until(at ?? Infinity)) {
        ctx.strokeStyle = markColor(tr.kind);
        ctx.fillStyle = markColor(tr.kind);
        ctx.lineWidth = Math.max(1, tr.width * k);
        for (const st of tr.strokes) {
          if (st.length === 4) {
            ctx.fillRect(X(st[0]!) - 2, Z(st[2]!) - 2, 4, 4);
            continue;
          }
          ctx.beginPath();
          for (let i = 0; i < st.length; i += 4)
            (i ? ctx.lineTo : ctx.moveTo).call(ctx, X(st[i]!), Z(st[i + 2]!));
          ctx.stroke();
        }
      }
      const t = frame.telemetry;
      if (overlays.trail) {
        const pts = run.log.trail(at ?? Infinity);
        ctx.strokeStyle = "#38bdf8";
        ctx.lineWidth = 2;
        ctx.beginPath();
        for (let i = 0; i < pts.length; i += 3)
          (i ? ctx.lineTo : ctx.moveTo).call(ctx, X(pts[i]!), Z(pts[i + 2]!));
        ctx.stroke();
      }
      if (overlays.rays && t)
        for (const s of t.sensors) {
          ctx.strokeStyle = s.hit ? "#f97316" : "#a3e635";
          ctx.lineWidth = 2;
          ctx.beginPath();
          ctx.moveTo(X(s.from[0]), Z(s.from[2]));
          ctx.lineTo(X(s.to[0]), Z(s.to[2]));
          ctx.stroke();
        }
      run.log.bodies.forEach((b, i) => {
        const p = bodyPose(frame.poses, i);
        const [qx, qy, qz, qw] = p.quaternion;
        // Forward (+x) rotated by the quaternion, on the floor plane.
        const fx = 1 - 2 * (qy * qy + qz * qz);
        const fz = 2 * (qx * qz - qw * qy);
        const a = Math.atan2(fz, fx);
        ctx.save();
        ctx.translate(X(p.position[0]), Z(p.position[2]));
        ctx.rotate(a);
        if (b.kind === "chassis") {
          const s = Math.max(8, 0.08 * k);
          ctx.fillStyle = "#16a34a";
          ctx.beginPath();
          ctx.moveTo(s, 0);
          ctx.lineTo(-s * 0.7, s * 0.6);
          ctx.lineTo(-s * 0.7, -s * 0.6);
          ctx.closePath();
          ctx.fill();
        } else if (spec.opponents.some((o) => o.id === b.id)) {
          // A sumo opponent: its square footprint in its colour, nose line in white.
          const o = spec.opponents.find((x) => x.id === b.id)!;
          const [lx, , lz] = o.size;
          ctx.fillStyle = o.color;
          ctx.fillRect((-lx / 2) * k, (-lz / 2) * k, lx * k, lz * k);
          ctx.fillStyle = "#ffffff";
          ctx.fillRect((lx / 2) * k - 2, (-lz / 2) * k, 2, lz * k);
        } else if (b.kind === "movable" || b.kind === "scripted" || b.kind === "projectile") {
          ctx.fillStyle = "#a8a29e";
          ctx.beginPath();
          ctx.arc(0, 0, Math.max(4, 0.04 * k), 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.restore();
      });
      if (overlays.com && t) {
        ctx.fillStyle = "#e11d48";
        ctx.beginPath();
        ctx.arc(X(t.com[0]), Z(t.com[2]), 4, 0, Math.PI * 2);
        ctx.fill();
      }
    };
    draw();
    return () => cancelAnimationFrame(raf);
  }, [run, spec, overlays, at]);

  return (
    <canvas
      ref={canvas}
      data-testid="scene2d"
      role="img"
      aria-label="Top-down view of the sandbox"
      className="h-full w-full"
    />
  );
}
