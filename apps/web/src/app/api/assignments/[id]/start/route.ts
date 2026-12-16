import { classCtx } from "@/features/classroom/context";
import { postStart } from "@/features/classroom/handlers";

export async function POST(_req: Request, ctx: RouteContext<"/api/assignments/[id]/start">) {
  return postStart(await classCtx(), (await ctx.params).id);
}
