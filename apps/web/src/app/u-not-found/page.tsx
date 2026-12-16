import { notFound } from "next/navigation";

/**
 * The proxy rewrites /u/<handle> here when the profile is not public. notFound() runs while
 * prerendering, before anything streams, so the response keeps its 404.
 */
// It always interrupts, so there is nothing to validate for instant navigation.
export const instant = false;

export default function ProfileNotFound() {
  notFound();
}
