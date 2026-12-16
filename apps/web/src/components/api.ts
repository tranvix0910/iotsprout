"use client";

/** JSON request from the browser; `error` is the server's message when it refused. */
export async function call<T = unknown>(
  url: string,
  init?: { method?: string; body?: unknown },
): Promise<{ ok: true; data: T } | { ok: false; error: string; status: number }> {
  try {
    const res = await fetch(url, {
      method: init?.method ?? "GET",
      headers: init?.body !== undefined ? { "content-type": "application/json" } : undefined,
      body: init?.body !== undefined ? JSON.stringify(init.body) : undefined,
      cache: "no-store",
    });
    const data = res.status === 204 ? undefined : await res.json().catch(() => undefined);
    if (res.ok) return { ok: true, data: data as T };
    const msg = (data as { error?: string; issues?: string[] } | undefined) ?? {};
    return {
      ok: false,
      status: res.status,
      error: [msg.error ?? `That did not work (HTTP ${res.status}).`, ...(msg.issues ?? [])].join(
        " ",
      ),
    };
  } catch {
    return { ok: false, status: 0, error: "Could not reach the server." };
  }
}
