import { createServer as createHttpServer, type Server as HttpServer } from "node:http";
import { createServer as createNetServer, type Server as NetServer } from "node:net";
import { createServer as createTlsServer, type Server as TlsServer } from "node:tls";
import type { IncomingMessage } from "node:http";
import type { Duplex } from "node:stream";
import type { Aedes } from "aedes";
import { WebSocketServer, createWebSocketStream } from "ws";

export interface ListenOptions {
  host?: string;
  /** Plain MQTT over TCP. Leave unset in production; use TLS. */
  tcpPort?: number;
  /** MQTT over TLS; needs cert and key. */
  tlsPort?: number;
  /** MQTT over WebSocket at path /mqtt (put a TLS proxy in front in production). */
  wsPort?: number;
  cert?: string;
  key?: string;
}

export type Listener = NetServer | TlsServer | HttpServer;

/**
 * Aedes calls `read()` once per 'readable' event and expects every buffered byte back.
 * Node 26 returns only the first buffered chunk, which stalls the client; asking for the
 * exact length works on every Node version.
 */
export function readAll<T extends Duplex>(stream: T): T {
  const read = stream.read.bind(stream);
  stream.read = (size?: number) => read(size ?? (stream.readableLength || undefined));
  return stream;
}

function listen<T extends Listener>(server: T, port: number, host: string): Promise<T> {
  return new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(port, host, () => {
      server.off("error", reject);
      resolve(server);
    });
  });
}

/** Opens the requested listeners. Returns them so the caller can close them. */
export async function listenAll(broker: Aedes, opts: ListenOptions): Promise<Listener[]> {
  const host = opts.host ?? "0.0.0.0";
  const handle = (stream: Duplex, req?: IncomingMessage) => broker.handle(readAll(stream), req);
  const servers: Promise<Listener>[] = [];
  if (opts.tcpPort !== undefined) {
    servers.push(listen(createNetServer(handle), opts.tcpPort, host));
  }
  if (opts.tlsPort !== undefined) {
    if (!opts.cert || !opts.key) throw new Error("TLS needs MQTT_TLS_CERT and MQTT_TLS_KEY");
    const tls = createTlsServer({ cert: opts.cert, key: opts.key, minVersion: "TLSv1.2" }, handle);
    servers.push(listen(tls, opts.tlsPort, host));
  }
  if (opts.wsPort !== undefined) {
    const http = createHttpServer((_req, res) => {
      res.writeHead(_req.url === "/health" ? 200 : 404).end();
    });
    const wss = new WebSocketServer({ server: http, path: "/mqtt", maxPayload: 256 * 1024 });
    wss.on("connection", (socket, req) => handle(createWebSocketStream(socket), req));
    http.on("close", () => wss.close());
    servers.push(listen(http, opts.wsPort, host));
  }
  return Promise.all(servers);
}

export function closeAll(servers: Listener[]): Promise<void> {
  return Promise.all(
    servers.map(
      (s) =>
        new Promise<void>((resolve) => {
          s.close(() => resolve());
          if ("closeAllConnections" in s) s.closeAllConnections();
        }),
    ),
  ).then(() => undefined);
}
