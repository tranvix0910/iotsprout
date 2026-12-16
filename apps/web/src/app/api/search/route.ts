import { getDb } from "@/db";
import { createRateLimiter } from "@/features/auth/rateLimit";
import { searchRequest } from "@/features/search/handlers";

/** Project lookups (database queries) per visitor address per minute. */
const lookups = createRateLimiter({ limit: 60, windowMs: 60_000 });

export async function GET(request: Request) {
  return searchRequest(request, getDb(), lookups);
}
