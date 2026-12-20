import { requestCtx } from "@/features/competitions/context";
import { getBoard, submit } from "@/features/competitions/handlers";

/** The leaderboard of a competition. */
export async function GET(_: Request, { params }: RouteContext<"/api/competitions/[id]">) {
  return getBoard(await requestCtx(), (await params).id);
}

/** Submits the sketch: the server re-runs it in the official arena and ranks the time. */
export async function POST(request: Request, { params }: RouteContext<"/api/competitions/[id]">) {
  return submit(await requestCtx(), (await params).id, request);
}
