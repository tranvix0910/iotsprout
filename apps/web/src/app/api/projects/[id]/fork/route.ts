import { requestCtx } from "@/features/projects/context";
import { fork } from "@/features/projects/handlers";

export async function POST(request: Request, ctx: RouteContext<"/api/projects/[id]/fork">) {
  return fork(await requestCtx(), (await ctx.params).id, request);
}
