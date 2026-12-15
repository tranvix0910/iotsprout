# Setup

How to run the services that need configuration. Each one reads env vars; `.env.example`
lists them all.

## Compiler

The playground's Run button sends the sketch to `apps/web`'s `/api/compile` route, which
forwards it to the compiler service at `COMPILER_URL`. Without it the editor and canvas
work, and Run reports that the compiler is not configured.

1. Build the image: `docker build -t iotsprout-compiler services/compiler`.
2. Run it in a sandbox with no outbound network, reached through a small gateway (the same
   setup as the `compiler-integration` CI job):

   ```sh
   docker network create --internal iotsprout-sandbox
   docker network create iotsprout-edge
   docker run -d --name iotsprout-compiler --network iotsprout-sandbox --network-alias compiler \
     --read-only --tmpfs /tmp:size=256m --cap-drop ALL --security-opt no-new-privileges:true \
     --pids-limit 128 --memory 1g --cpus 1 iotsprout-compiler
   docker run -d --name iotsprout-gateway --network iotsprout-edge -p 127.0.0.1:8010:8000 \
     --read-only --cap-drop ALL \
     alpine/socat:1.8.0.3 TCP-LISTEN:8000,fork,reuseaddr TCP:compiler:8000
   docker network connect iotsprout-sandbox iotsprout-gateway
   ```

3. Set `COMPILER_URL=http://127.0.0.1:8010` in `apps/web/.env.local` (or the environment
   of `pnpm dev`).

Tests that need the compiler skip themselves when `COMPILER_URL` is unset:

- `COMPILER_URL=http://127.0.0.1:8010 pnpm --filter @iotsprout/web test` compiles and runs
  the 8 starter examples.
- `COMPILER_URL=http://127.0.0.1:8010 pnpm --filter @iotsprout/web test:e2e` adds the
  playground run-loop browser tests.
