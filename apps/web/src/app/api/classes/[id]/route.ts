import { classCtx } from "@/features/classroom/context";
import { getClass, patchClass, postLeave } from "@/features/classroom/handlers";

export async function GET(_req: Request, ctx: RouteContext<"/api/classes/[id]">) {
  return getClass(await classCtx(), (await ctx.params).id);
}

export async function PATCH(request: Request, ctx: RouteContext<"/api/classes/[id]">) {
  return patchClass(await classCtx(), (await ctx.params).id, request);
}

/** A learner leaves the class (teachers remove members on /members/[userId]). */
export async function DELETE(_req: Request, ctx: RouteContext<"/api/classes/[id]">) {
  return postLeave(await classCtx(), (await ctx.params).id);
}
