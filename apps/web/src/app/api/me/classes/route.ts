import { classCtx } from "@/features/classroom/context";
import { getMine } from "@/features/classroom/handlers";

export async function GET() {
  return getMine(await classCtx());
}
