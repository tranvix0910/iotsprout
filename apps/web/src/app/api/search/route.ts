import { getDb } from "@/db";
import { search } from "@/features/search/handlers";

export async function GET(request: Request) {
  const q = new URL(request.url).searchParams.get("q") ?? "";
  return Response.json({ results: await search(getDb(), q, 12) });
}
