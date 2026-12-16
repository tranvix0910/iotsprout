import { connection } from "next/server";
import { esp32Session } from "@/features/editor/esp32";

/** Where the browser opens an ESP32 simulation session, or { url: null } when it is off. */
export async function GET() {
  await connection();
  return Response.json(esp32Session(process.env));
}
