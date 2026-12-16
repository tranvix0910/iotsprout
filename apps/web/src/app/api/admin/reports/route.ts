import { getReports } from "@/features/admin/handlers";
import { requestCtx } from "@/features/platform/context";

export async function GET(request: Request) {
  return getReports(await requestCtx(), new URL(request.url));
}
