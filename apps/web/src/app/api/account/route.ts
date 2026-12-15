import { connection } from "next/server";
import { currentAuthStatus, getSessionUser } from "@/auth";

/** Whether accounts are on and who is signed in, for the playground's Save controls. */
export async function GET() {
  await connection();
  if (!currentAuthStatus().enabled) return Response.json({ status: "off" });
  const user = await getSessionUser();
  return Response.json(
    user
      ? { status: "signed-in", user: { name: user.name, email: user.email } }
      : { status: "signed-out" },
  );
}
