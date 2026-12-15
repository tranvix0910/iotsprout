import { proxyCompile } from "@/features/editor/compileProxy";

/** Compiles a sketch through the compiler service. The browser never calls the compiler itself. */
export async function POST(request: Request) {
  return proxyCompile(request, process.env.COMPILER_URL);
}
