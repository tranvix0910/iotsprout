import { deleteMe } from "@/features/account/handlers";
import { accountCtx } from "@/features/account/context";

export async function DELETE(request: Request) {
  return deleteMe(await accountCtx(), request);
}
