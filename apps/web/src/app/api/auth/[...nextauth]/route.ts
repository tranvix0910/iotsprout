import type { NextRequest } from "next/server";
import { currentAuthStatus, handlers } from "@/auth";
import { withHostOrigin } from "@/features/auth/origin";

const off = () => Response.json({ error: "Sign-in is not configured." }, { status: 404 });

/**
 * Auth.js builds links from the Host header (server actions) but checks callbacks against the
 * request URL, which NextRequest normalizes (127.0.0.1 becomes localhost). A plain Request on
 * the visitor's origin keeps both the same. With AUTH_URL set, Auth.js uses that instead.
 */
const onHostOrigin = (req: NextRequest) =>
  process.env.AUTH_URL
    ? req
    : (new Request(withHostOrigin(req.url, req.headers), {
        method: req.method,
        headers: req.headers,
        body: req.body,
        duplex: "half",
      } as RequestInit) as NextRequest);

export const GET = (req: NextRequest) =>
  currentAuthStatus().enabled ? handlers.GET(onHostOrigin(req)) : off();
export const POST = (req: NextRequest) =>
  currentAuthStatus().enabled ? handlers.POST(onHostOrigin(req)) : off();
