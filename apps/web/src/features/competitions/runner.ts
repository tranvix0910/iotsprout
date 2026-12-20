import { boardOf, type BoardId } from "@iotsprout/circuit";
import type { Ctx } from "./handlers";
import { OFFICIAL } from "./official";

/** How the server compiles, grades and looks up the official arenas (no session here). */
export const serverRunner: Pick<Ctx, "compile" | "grade" | "official"> = {
  compile,
  async grade(project, hex, cp) {
    // Rapier loads on the first run only.
    const [{ grade }, { prepareWorld, worldSandbox }] = await Promise.all([
      import("@iotsprout/grader"),
      import("@iotsprout/grader/world"),
    ]);
    await prepareWorld();
    return grade(project, hex, cp, { sandbox: worldSandbox });
  },
  official(id) {
    const o = OFFICIAL[id];
    return { project: o.project(), checkpoints: o.checkpoints, score: o.score };
  },
};

async function compile(code: string, board: string) {
  const url = process.env.COMPILER_URL;
  if (!url) return { ok: false as const, message: "the compiler is not configured (COMPILER_URL)" };
  try {
    const res = await fetch(new URL("/compile", url), {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ code, board: boardOf(board as BoardId)!.fqbn }),
      signal: AbortSignal.timeout(100_000),
      cache: "no-store",
    });
    const body = (await res.json().catch(() => undefined)) as
      { ok?: boolean; hex?: string; errors?: { message: string; severity?: string }[] } | undefined;
    if (body?.ok && body.hex) return { ok: true as const, hex: body.hex };
    const first = body?.errors?.find((e) => e.severity !== "warning")?.message;
    return { ok: false as const, message: first ?? `the compiler answered HTTP ${res.status}` };
  } catch {
    return { ok: false as const, message: "could not reach the compiler" };
  }
}
