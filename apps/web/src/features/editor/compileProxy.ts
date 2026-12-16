import { BOARD_IDS, boardOf, type BoardId } from "@iotsprout/circuit";
import type { CompileProblem } from "./problems";

/** What the browser gets back from POST /api/compile. */
export type CompileResult =
  /**
   * `hex` for AVR boards; `bin` (base64 flash image) for the RP2040; `flash` (base64 merged
   * flash image, trailing 0xFF removed) for the ESP32.
   */
  | {
      ok: true;
      hex?: string;
      bin?: string;
      flash?: string;
      log: string;
      errors: CompileProblem[];
      cached: boolean;
    }
  | { ok: false; log: string; errors: CompileProblem[]; message?: string };

/** Compiler addresses from the server environment. ESP32 boards use their own compiler image. */
export interface Compilers {
  avr: string | undefined;
  esp32?: string | undefined;
}

/** Same limit as services/compiler (MAX_SKETCH_BYTES). */
export const MAX_SKETCH_BYTES = 64 * 1024;
const TIMEOUT_MS = 100_000; // the first RP2040 compile in a fresh container builds its core
const ESP32_TIMEOUT_MS = 150_000;

const fail = (status: number, message: string) =>
  Response.json({ ok: false, log: "", errors: [], message } satisfies CompileResult, { status });

/**
 * Checks a compile request from the browser and forwards it to the compiler service.
 * The compiler's address stays on the server. The client sends { code, board? }: `board` is a
 * board part type ("arduino-uno", "esp32-devkit-v1"), mapped here to the compiler's board, so
 * the client never names an arbitrary FQBN. It defaults to the Uno.
 */
export async function proxyCompile(
  request: Request,
  compilers: string | undefined | Compilers,
  fetchImpl: typeof fetch = fetch,
  /** Error tracking for compiler failures; the sandboxed compiler cannot reach Sentry itself. */
  report: (message: string) => void = () => {},
): Promise<Response> {
  const urls = typeof compilers === "object" ? compilers : { avr: compilers };

  // Like every JSON route: a cross-site form or no-cors fetch cannot send this content type.
  if (!/^application\/json\b/i.test(request.headers.get("content-type") ?? ""))
    return fail(415, "Send JSON (Content-Type: application/json).");
  // JSON escaping can grow the code up to 6x, so the body limit is above MAX_SKETCH_BYTES.
  const raw = await readLimited(request, MAX_SKETCH_BYTES * 6 + 1024);
  if (raw === undefined) return fail(413, "The sketch is too long (64 KB at most).");
  let code: unknown;
  let board: unknown;
  try {
    ({ code, board = "arduino-uno" } =
      (JSON.parse(raw) as {
        code?: unknown;
        board?: unknown;
      } | null) ?? {});
  } catch {
    return fail(400, 'Send JSON like { "code": "..." }.');
  }
  if (typeof code !== "string") return fail(400, "code must be a string.");
  if (typeof board !== "string" || !(BOARD_IDS as readonly string[]).includes(board))
    return fail(400, `board must be one of ${BOARD_IDS.join(", ")}.`);
  const def = boardOf(board as BoardId)!;
  const esp32 = def.engine === "esp32";
  const compilerUrl = esp32 ? urls.esp32 : urls.avr;
  if (!compilerUrl)
    return fail(
      503,
      esp32
        ? "ESP32 boards are not set up on this server (ESP32_COMPILER_URL)."
        : "The compiler is not configured. Set COMPILER_URL on the server.",
    );
  if (new TextEncoder().encode(code).length > MAX_SKETCH_BYTES)
    return fail(413, "The sketch is too long (64 KB at most).");

  let upstream: Response;
  try {
    upstream = await fetchImpl(new URL("/compile", compilerUrl), {
      method: "POST",
      headers: { "content-type": "application/json", "x-forwarded-for": clientAddress(request) },
      body: JSON.stringify({ code, board: def.fqbn }),
      // An ESP32 compile in a fresh container builds the whole core first.
      signal: AbortSignal.timeout(esp32 ? ESP32_TIMEOUT_MS : TIMEOUT_MS),
      cache: "no-store",
    });
  } catch (e) {
    report(`Compiler unreachable: ${e instanceof Error ? e.message : String(e)}`);
    return fail(502, "Could not reach the compiler. Try again in a moment.");
  }

  const body = (await upstream.json().catch(() => undefined)) as
    | {
        ok?: boolean;
        hex?: string | null;
        bin?: string | null;
        flash?: string | null;
        log?: string;
        errors?: CompileProblem[];
        cached?: boolean;
        detail?: unknown;
      }
    | undefined;
  if (!upstream.ok || !body) {
    // 429 (rate limit) and 503 (busy) carry a message meant for the learner. Any other
    // failure detail is the compiler's own and stays on the server.
    const forLearner = upstream.status === 429 || upstream.status === 503;
    if (!forLearner) report(`Compiler failed with HTTP ${upstream.status}`);
    return fail(
      forLearner ? upstream.status : 502,
      forLearner && typeof body?.detail === "string"
        ? body.detail
        : "The compiler failed. Try again in a moment.",
    );
  }

  const firmware = body.hex
    ? { hex: body.hex }
    : body.bin
      ? { bin: body.bin }
      : body.flash
        ? { flash: body.flash }
        : undefined;
  const result: CompileResult =
    body.ok && firmware
      ? {
          ok: true,
          ...firmware,
          log: body.log ?? "",
          errors: body.errors ?? [],
          cached: !!body.cached,
        }
      : { ok: false, log: body.log ?? "", errors: body.errors ?? [] };
  return Response.json(result);
}

/**
 * The visitor's address for the compiler's per-client rate limit; without it every visitor
 * shares one limit. Only the last X-Forwarded-For entry is used: it is the one the host's
 * proxy added, while earlier entries come from the client and can be forged.
 */
export function clientAddress(request: { headers: Headers }): string {
  const last = request.headers.get("x-forwarded-for")?.split(",").at(-1)?.trim();
  return last || request.headers.get("x-real-ip")?.trim() || "unknown";
}

/** Reads the body as text, stopping (undefined) once it passes `max` bytes. */
export async function readLimited(request: Request, max: number): Promise<string | undefined> {
  if (Number(request.headers.get("content-length") ?? 0) > max) return undefined;
  if (!request.body) return "";
  const reader = request.body.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > max) {
      void reader.cancel();
      return undefined;
    }
    chunks.push(value);
  }
  return new TextDecoder().decode(Buffer.concat(chunks));
}
