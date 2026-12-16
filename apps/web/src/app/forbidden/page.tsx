import type { Metadata } from "next";
import Forbidden from "../forbidden";

export const metadata: Metadata = { title: "No access", robots: { index: false } };

/** The proxy rewrites gated pages here with status 403. */
export default Forbidden;
