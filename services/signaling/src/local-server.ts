import { createServer, type IncomingMessage, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import type { Duplex } from "node:stream";
import WebSocket, {
  WebSocketServer,
  type RawData,
} from "ws";
import {
  LocalRoomBroker,
  type LocalRoomBrokerOptions,
  type PeerTransport,
} from "./broker.js";
import {
  MAX_MESSAGE_BYTES,
  encodeServerMessage,
  type ServerMessage,
} from "./protocol.js";

export interface LocalSignalingServerOptions extends LocalRoomBrokerOptions {
  host?: string;
  port?: number;
  handshakeTimeoutMs?: number;
  allowedOrigins?: readonly string[];
}

export interface RunningLocalSignalingServer {
  readonly broker: LocalRoomBroker;
  readonly httpServer: Server;
  readonly webSocketServer: WebSocketServer;
  readonly host: string;
  readonly port: number;
  readonly websocketUrl: string;
  close(): Promise<void>;
}

const DEFAULT_HOST = "0.0.0.0";
const DEFAULT_PORT = 8787;
const DEFAULT_HANDSHAKE_TIMEOUT_MS = 10_000;

function writeUpgradeError(
  socket: Duplex,
  status: number,
  message: string,
): void {
  if (!socket.writable) {
    socket.destroy();
    return;
  }

  const body = `${message}\n`;
  socket.end(
    `HTTP/1.1 ${status} ${message}\r\n` +
      "Connection: close\r\n" +
      "Content-Type: text/plain; charset=utf-8\r\n" +
      `Content-Length: ${Buffer.byteLength(body)}\r\n\r\n` +
      body,
  );
}

function requestPath(request: IncomingMessage): string {
  return new URL(request.url ?? "/", "http://localhost").pathname;
}

function rawDataByteLength(data: RawData): number {
  if (Array.isArray(data)) {
    return data.reduce((total, entry) => total + entry.byteLength, 0);
  }
  return data.byteLength;
}

function rawDataToText(data: RawData): string {
  if (Array.isArray(data)) {
    return Buffer.concat(data).toString("utf8");
  }
  if (data instanceof ArrayBuffer) {
    return new TextDecoder().decode(data);
  }
  return data.toString("utf8");
}

function originIsAllowed(
  request: IncomingMessage,
  allowedOrigins: readonly string[] | undefined,
): boolean {
  if (!allowedOrigins || allowedOrigins.length === 0) {
    return true;
  }

  const origin = request.headers.origin;
  return typeof origin === "string" && allowedOrigins.includes(origin);
}

export async function startLocalSignalingServer(
  options: LocalSignalingServerOptions = {},
): Promise<RunningLocalSignalingServer> {
  const host = options.host ?? DEFAULT_HOST;
  const requestedPort = options.port ?? DEFAULT_PORT;
  const handshakeTimeoutMs =
    options.handshakeTimeoutMs ?? DEFAULT_HANDSHAKE_TIMEOUT_MS;
  const broker = new LocalRoomBroker({
    maxPeersPerRoom: options.maxPeersPerRoom,
  });

  const httpServer = createServer((request, response) => {
    if (request.method === "GET" && requestPath(request) === "/health") {
      response.writeHead(200, {
        "Content-Type": "application/json; charset=utf-8",
        "Cache-Control": "no-store",
      });
      response.end(
        JSON.stringify({
          ok: true,
          service: "shuvidoulacamera-signaling",
          rooms: broker.roomCount,
        }),
      );
      return;
    }

    response.writeHead(404, {
      "Content-Type": "application/json; charset=utf-8",
    });
    response.end(JSON.stringify({ error: "not_found" }));
  });

  const webSocketServer = new WebSocketServer({
    noServer: true,
    maxPayload: MAX_MESSAGE_BYTES,
    perMessageDeflate: false,
  });

  httpServer.on("upgrade", (request, socket, head) => {
    if (requestPath(request) !== "/connect") {
      writeUpgradeError(socket, 404, "Not Found");
      return;
    }

    if (!originIsAllowed(request, options.allowedOrigins)) {
      writeUpgradeError(socket, 403, "Forbidden");
      return;
    }

    webSocketServer.handleUpgrade(request, socket, head, (webSocket) => {
      webSocketServer.emit("connection", webSocket, request);
    });
  });

  webSocketServer.on("connection", (webSocket) => {
    const transport: PeerTransport = {
      send(message: ServerMessage): void {
        if (webSocket.readyState !== WebSocket.OPEN) {
          throw new Error("WebSocket is not open");
        }
        webSocket.send(encodeServerMessage(message));
      },
      close(code: number, reason: string): void {
        if (
          webSocket.readyState === WebSocket.OPEN ||
          webSocket.readyState === WebSocket.CONNECTING
        ) {
          webSocket.close(code, reason);
        }
      },
    };

    const session = broker.createSession(transport);
    const handshakeTimer = setTimeout(() => {
      if (session.state === "awaiting-hello") {
        session.fail(
          "HELLO_TIMEOUT",
          "hello was not received before the handshake deadline",
          4408,
        );
      }
    }, handshakeTimeoutMs);
    handshakeTimer.unref();

    webSocket.on("message", (data, isBinary) => {
      if (isBinary) {
        void session.receive(data);
        return;
      }

      if (rawDataByteLength(data) > MAX_MESSAGE_BYTES) {
        session.fail(
          "MESSAGE_TOO_LARGE",
          `message exceeds ${MAX_MESSAGE_BYTES} bytes`,
          4400,
        );
        return;
      }

      void session.receive(rawDataToText(data)).finally(() => {
        if (session.state !== "awaiting-hello") {
          clearTimeout(handshakeTimer);
        }
      });
    });

    webSocket.once("close", () => {
      clearTimeout(handshakeTimer);
      session.close();
    });

    webSocket.once("error", () => {
      clearTimeout(handshakeTimer);
      session.close();
    });
  });

  await new Promise<void>((resolve, reject) => {
    const onError = (error: Error): void => {
      httpServer.off("listening", onListening);
      reject(error);
    };
    const onListening = (): void => {
      httpServer.off("error", onError);
      resolve();
    };

    httpServer.once("error", onError);
    httpServer.once("listening", onListening);
    httpServer.listen(requestedPort, host);
  });

  const address = httpServer.address() as AddressInfo;
  const advertisedHost =
    host === "0.0.0.0" || host === "::" ? "127.0.0.1" : host;

  return {
    broker,
    httpServer,
    webSocketServer,
    host,
    port: address.port,
    websocketUrl: `ws://${advertisedHost}:${address.port}/connect`,
    async close(): Promise<void> {
      for (const client of webSocketServer.clients) {
        client.terminate();
      }

      await new Promise<void>((resolve) => {
        webSocketServer.close(() => resolve());
      });

      if (httpServer.listening) {
        await new Promise<void>((resolve, reject) => {
          httpServer.close((error) => {
            if (error) {
              reject(error);
            } else {
              resolve();
            }
          });
        });
      }
    },
  };
}
