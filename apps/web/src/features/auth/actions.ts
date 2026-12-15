"use server";
import { AuthError } from "next-auth";
import { redirect } from "next/navigation";
import { emailLimiter, signIn, signOut } from "@/auth";
import { safeCallback } from "./callback";

export async function signInWith(provider: string, formData: FormData) {
  const redirectTo = safeCallback(formData.get("callbackUrl"));
  const email = String(formData.get("email") ?? "");
  // Same key as Auth.js uses (NFKC, lowercased, trimmed), so the check matches the real limit.
  if (provider === "email" && emailLimiter.blocked(email.normalize("NFKC").toLowerCase().trim()))
    redirect(`/signin?${new URLSearchParams({ error: "TooManyLinks", callbackUrl: redirectTo })}`);
  let failed: string | undefined;
  try {
    await signIn(provider, {
      redirectTo,
      ...(provider === "email" ? { email } : {}),
    });
  } catch (e) {
    // A successful sign-in throws Next's redirect; only Auth.js errors are handled here.
    if (!(e instanceof AuthError)) throw e;
    failed = e.type;
  }
  if (failed)
    redirect(`/signin?${new URLSearchParams({ error: failed, callbackUrl: redirectTo })}`);
}

export async function signOutAction() {
  await signOut({ redirectTo: "/" });
}
