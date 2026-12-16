import { classCtx } from "@/features/classroom/context";
import { listClasses, postClass } from "@/features/classroom/handlers";

export async function GET() {
  return listClasses(await classCtx());
}

export async function POST(request: Request) {
  return postClass(await classCtx(), request);
}
