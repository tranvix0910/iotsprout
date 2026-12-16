import { classCtx } from "@/features/classroom/context";
import { postAssignment } from "@/features/classroom/handlers";

export async function POST(request: Request, ctx: RouteContext<"/api/classes/[id]/assignments">) {
  return postAssignment(await classCtx(), (await ctx.params).id, request);
}
