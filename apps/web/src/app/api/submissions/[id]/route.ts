import { classCtx } from "@/features/classroom/context";
import { getSubmission } from "@/features/classroom/handlers";

export async function GET(_req: Request, ctx: RouteContext<"/api/submissions/[id]">) {
  return getSubmission(await classCtx(), (await ctx.params).id);
}
