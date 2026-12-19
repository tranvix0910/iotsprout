import * as THREE from "three";
import type { ToolTrace } from "./frames";

/*
 * Tool marks in 3D (T15.17): pen ink and laser burns as thin flat ribbons on the surface they
 * were made on, CNC cuts as darker grooves, printer filament as round beads (one box per
 * segment, merged into one geometry per tool). Rebuilt only when the MarkLog changes.
 */

const INK: Record<string, string> = {
  pen: "#1d4ed8",
  laser: "#3f2a14",
  cutter: "#5b3a1a",
  nozzle: "#f97316",
};

/** Mesh of every stroke of one tool. Points are [x, y, z, ms]. */
function traceMesh(t: ToolTrace): THREE.Mesh | undefined {
  const pos: number[] = [];
  const idx: number[] = [];
  const bead = t.kind === "nozzle";
  // A filament bead is about as tall as the layer: half its width.
  const w = t.kind === "laser" ? Math.max(t.width, 0.002) : t.width;
  const h = bead ? w * 0.5 : 0.0002;
  for (const s of t.strokes) {
    if (s.length < 8) {
      if (s.length === 4 && t.kind === "laser") {
        // A single laser dot: a small square.
        const [x, y, z] = s as [number, number, number];
        const k = pos.length / 3;
        pos.push(
          x - w,
          y + h,
          z - w,
          x + w,
          y + h,
          z - w,
          x + w,
          y + h,
          z + w,
          x - w,
          y + h,
          z + w,
        );
        idx.push(k, k + 2, k + 1, k, k + 3, k + 2);
      }
      continue;
    }
    for (let i = 4; i < s.length; i += 4) {
      const ax = s[i - 4]!,
        ay = s[i - 3]!,
        az = s[i - 2]!;
      const bx = s[i]!,
        by = s[i + 1]!,
        bz = s[i + 2]!;
      let dx = bx - ax,
        dz = bz - az;
      const len = Math.hypot(dx, dz);
      if (len < 1e-9) continue;
      dx /= len;
      dz /= len;
      const nx = -dz * (w / 2),
        nz = dx * (w / 2);
      const k = pos.length / 3;
      // Top face of a flat strip (a bead also gets its two sides).
      pos.push(
        ax + nx,
        ay + h,
        az + nz,
        ax - nx,
        ay + h,
        az - nz,
        bx + nx,
        by + h,
        bz + nz,
        bx - nx,
        by + h,
        bz - nz,
      );
      idx.push(k, k + 2, k + 1, k + 1, k + 2, k + 3);
      if (bead) {
        pos.push(
          ax + nx,
          ay,
          az + nz,
          ax - nx,
          ay,
          az - nz,
          bx + nx,
          by,
          bz + nz,
          bx - nx,
          by,
          bz - nz,
        );
        idx.push(k, k + 4, k + 6, k, k + 6, k + 2, k + 1, k + 3, k + 7, k + 1, k + 7, k + 5);
      }
    }
  }
  if (!idx.length) return undefined;
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  const m = new THREE.Mesh(
    g,
    bead
      ? new THREE.MeshStandardMaterial({
          color: INK.nozzle,
          roughness: 0.5,
          side: THREE.DoubleSide,
        })
      : new THREE.MeshBasicMaterial({ color: INK[t.kind] ?? "#111111", side: THREE.DoubleSide }),
  );
  m.name = `marks:${t.tool}`;
  return m;
}

/** Replaces the children of `g` with the meshes of `traces`, disposing the old ones. */
export function drawMarks(g: THREE.Group, traces: ToolTrace[]): void {
  for (const c of g.children)
    if (c instanceof THREE.Mesh) {
      c.geometry.dispose();
      (c.material as THREE.Material).dispose();
    }
  g.clear();
  for (const t of traces) {
    const m = traceMesh(t);
    if (m) g.add(m);
  }
}

/** Ink colours, for the 2D view. */
export const markColor = (kind: string) => INK[kind] ?? "#111111";
