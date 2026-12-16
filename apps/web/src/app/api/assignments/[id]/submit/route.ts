import { classCtx } from "@/features/classroom/context";
import { postSubmit } from "@/features/classroom/handlers";

export async function POST(request: Request, ctx: RouteContext<"/api/assignments/[id]/submit">) {
  return postSubmit(await classCtx(), (await ctx.params).id, request);
}
