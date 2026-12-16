import { classCtx } from "@/features/classroom/context";
import { removeAssignment } from "@/features/classroom/handlers";

export async function DELETE(_req: Request, ctx: RouteContext<"/api/assignments/[id]">) {
  return removeAssignment(await classCtx(), (await ctx.params).id);
}
