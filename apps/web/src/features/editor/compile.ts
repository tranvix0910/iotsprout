import type { BoardId } from "@iotsprout/circuit";
import type { CompileResult } from "./compileProxy";

/** Compiles a sketch for `board` (the Uno by default) through /api/compile. Never throws. */
export async function compileSketch(
  code: string,
  signal?: AbortSignal,
  board: BoardId = "arduino-uno",
): Promise<CompileResult> {
  try {
    const res = await fetch("/api/compile", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ code, board }),
      signal,
    });
    const body = (await res.json().catch(() => undefined)) as CompileResult | undefined;
    return (
      body ?? { ok: false, log: "", errors: [], message: `Compile failed (HTTP ${res.status}).` }
    );
  } catch (e) {
    if (signal?.aborted) throw e;
    return { ok: false, log: "", errors: [], message: "Could not reach the server." };
  }
}
