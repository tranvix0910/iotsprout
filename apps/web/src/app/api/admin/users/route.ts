import { getUsers } from "@/features/admin/handlers";
import { requestCtx } from "@/features/platform/context";

export async function GET(request: Request) {
  return getUsers(await requestCtx(), new URL(request.url));
}
