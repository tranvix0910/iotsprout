import { getAudit } from "@/features/admin/handlers";
import { requestCtx } from "@/features/platform/context";

export async function GET() {
  return getAudit(await requestCtx());
}
