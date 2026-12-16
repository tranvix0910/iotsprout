import type { Metadata } from "next";
import { forbidden } from "next/navigation";

export const metadata: Metadata = { title: "No access", robots: { index: false } };

/**
 * The proxy rewrites gated pages here. forbidden() runs while prerendering, before anything
 * streams, so the response keeps its 403 and shows app/forbidden.tsx.
 */
// It always interrupts, so there is nothing to validate for instant navigation.
export const instant = false;

export default function ForbiddenPage() {
  forbidden();
}
