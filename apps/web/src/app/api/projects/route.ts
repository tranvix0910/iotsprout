import { requestCtx } from "@/features/projects/context";
import { create, list } from "@/features/projects/handlers";

export async function GET() {
  return list(await requestCtx());
}

export async function POST(request: Request) {
  return create(await requestCtx(), request);
}
