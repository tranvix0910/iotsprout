import { classCtx, joins } from "@/features/classroom/context";
import { postJoin } from "@/features/classroom/handlers";

export async function POST(request: Request) {
  return postJoin({ ...(await classCtx()), joins }, request);
}
