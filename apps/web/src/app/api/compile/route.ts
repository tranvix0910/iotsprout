import { proxyCompile } from "@/features/editor/compileProxy";

/** Compiles a sketch through the compiler service. The browser never calls the compiler itself. */
export async function POST(request: Request) {
  return proxyCompile(request, {
    avr: process.env.COMPILER_URL,
    esp32: process.env.ESP32_COMPILER_URL,
  });
}
