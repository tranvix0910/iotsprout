import { classCtx } from "@/features/classroom/context";
import { getResults, getResultsCsv } from "@/features/classroom/handlers";

/** JSON by default; ?format=csv downloads the class results as CSV. */
export async function GET(request: Request, ctx: RouteContext<"/api/classes/[id]/results">) {
  const id = (await ctx.params).id;
  const c = await classCtx();
  return new URL(request.url).searchParams.get("format") === "csv"
    ? getResultsCsv(c, id)
    : getResults(c, id);
}
