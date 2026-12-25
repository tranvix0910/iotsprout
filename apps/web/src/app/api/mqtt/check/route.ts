import { connection } from "next/server";
import { getDb } from "@/db";
import { mqttConfig } from "@/features/iot/config";
import { checkToken } from "@/features/iot/token";

export async function POST(request: Request) {
  await connection();
  return checkToken({ db: getDb(), config: mqttConfig() }, request);
}
