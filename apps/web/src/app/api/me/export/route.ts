import { getExport } from "@/features/account/handlers";
import { accountCtx } from "@/features/account/context";

export async function GET() {
  return getExport(await accountCtx());
}
