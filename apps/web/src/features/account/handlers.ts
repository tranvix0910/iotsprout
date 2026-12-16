import { z } from "zod";
import type { RateLimiter } from "../auth/rateLimit";
import { allow, err, readJson, type Ctx } from "../platform/http";
import { deleteAccount, exportData, getSettings, saveSettings, SettingsBody } from "./account";

export interface AccountCtx extends Ctx {
  writes: RateLimiter;
}

/** Deleting needs the address typed back, so a stray request cannot do it. */
export const DeleteBody = z.strictObject({ confirm: z.string().max(320) });

export async function getMySettings(ctx: AccountCtx) {
  const g = allow(ctx);
  if (g instanceof Response) return g;
  const s = await getSettings(g.db, g.user.id);
  return s ? Response.json(s) : err(404, "No such account.");
}

export async function patchMySettings(ctx: AccountCtx, request: Request) {
  const g = allow(ctx);
  if (g instanceof Response) return g;
  if (!ctx.writes.hit(g.user.id)) return err(429, "Too many changes at once. Wait a minute.");
  const body = await readJson(request, SettingsBody, 4096);
  if (body instanceof Response) return body;
  const r = await saveSettings(g.db, g.user.id, body);
  return r.ok ? Response.json(r.settings) : err(400, r.error);
}

export async function getExport(ctx: AccountCtx) {
  const g = allow(ctx);
  if (g instanceof Response) return g;
  if (!ctx.writes.hit(g.user.id)) return err(429, "Too many requests at once. Wait a minute.");
  const data = await exportData(g.db, g.user.id);
  if (!data) return err(404, "No such account.");
  return new Response(JSON.stringify(data, null, 2) + "\n", {
    headers: {
      "content-type": "application/json; charset=utf-8",
      "content-disposition": `attachment; filename="iotsprout-data-${data.exportedAt.slice(0, 10)}.json"`,
      "cache-control": "no-store",
    },
  });
}

export async function deleteMe(ctx: AccountCtx, request: Request) {
  const g = allow(ctx);
  if (g instanceof Response) return g;
  const body = await readJson(request, DeleteBody, 1024);
  if (body instanceof Response) return body;
  const expected = (g.user.email ?? "delete my account").toLowerCase();
  if (body.confirm.trim().toLowerCase() !== expected)
    return err(
      400,
      `Type ${g.user.email ? "your email address" : '"delete my account"'} to confirm.`,
    );
  return (await deleteAccount(g.db, g.user.id))
    ? new Response(null, { status: 204 })
    : err(404, "No such account.");
}
