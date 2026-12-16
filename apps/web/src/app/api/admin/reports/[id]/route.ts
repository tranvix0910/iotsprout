import { decideReport } from "@/features/admin/handlers";
import { requestCtx } from "@/features/platform/context";

export async function POST(request: Request, ctx: RouteContext<"/api/admin/reports/[id]">) {
  return decideReport(await requestCtx(), (await ctx.params).id, request);
}
