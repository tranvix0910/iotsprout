import { classCtx } from "@/features/classroom/context";
import { deleteMember } from "@/features/classroom/handlers";

export async function DELETE(
  _req: Request,
  ctx: RouteContext<"/api/classes/[id]/members/[userId]">,
) {
  const { id, userId } = await ctx.params;
  return deleteMember(await classCtx(), id, userId);
}
