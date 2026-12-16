import { getMySettings, patchMySettings } from "@/features/account/handlers";
import { accountCtx } from "@/features/account/context";

export async function GET() {
  return getMySettings(await accountCtx());
}

export async function PATCH(request: Request) {
  return patchMySettings(await accountCtx(), request);
}
