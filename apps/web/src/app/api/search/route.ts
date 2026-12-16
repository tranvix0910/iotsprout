import { getDb } from "@/db";
import { projectLookups, searchRequest } from "@/features/search/handlers";

export async function GET(request: Request) {
  return searchRequest(request, getDb(), projectLookups);
}
