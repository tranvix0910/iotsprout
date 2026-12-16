import { getUser, patchUser } from "@/features/admin/handlers";
import { requestCtx } from "@/features/platform/context";

export async function GET(_req: Request, ctx: RouteContext<"/api/admin/users/[id]">) {
  return getUser(await requestCtx(), (await ctx.params).id);
}

export async function PATCH(request: Request, ctx: RouteContext<"/api/admin/users/[id]">) {
  return patchUser(await requestCtx(), (await ctx.params).id, request);
}
