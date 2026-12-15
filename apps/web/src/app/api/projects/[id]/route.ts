import { requestCtx } from "@/features/projects/context";
import { read, remove, update } from "@/features/projects/handlers";

export async function GET(_req: Request, ctx: RouteContext<"/api/projects/[id]">) {
  return read(await requestCtx(), (await ctx.params).id);
}

export async function PATCH(request: Request, ctx: RouteContext<"/api/projects/[id]">) {
  return update(await requestCtx(), (await ctx.params).id, request);
}

export async function DELETE(_req: Request, ctx: RouteContext<"/api/projects/[id]">) {
  return remove(await requestCtx(), (await ctx.params).id);
}
