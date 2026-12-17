import { notFound } from "next/navigation";

/**
 * The proxy rewrites links to things that do not exist here (a certificate ID that was never
 * issued). Pages that look things up stream, so a notFound() inside them comes after the 200
 * status is sent; this one calls notFound() while prerendering, so the response keeps its 404.
 */
// It always interrupts, so there is nothing to validate for instant navigation.
export const instant = false;

export default function Missing() {
  notFound();
}
