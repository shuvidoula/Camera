import {
  BrokerFault,
  SignalingRoom,
  SignalingSession,
  type PeerTransport,
} from "./broker.js";
import {
  MAX_MESSAGE_BYTES,
  ProtocolValidationError,
  encodeServerMessage,
  isValidRoomName,
  messageByteLength,
  parseClientMessage,
  type ErrorCode,
  type HelloMessage,
  type ServerMessage,
} from "./protocol.js";

export interface Env {
  SIGNALING_ROOMS: DurableObjectNamespace;
  ALLOWED_ORIGINS?: string;
}

const INTERNAL_ROOM_HEADER = "X-ShuviDoulaCamera-Room";
const HANDSHAKE_TIMEOUT_MS = 10_000;
const MAX_PENDING_CLIENT_MESSAGES = 32;
const MAX_PENDING_CLIENT_BYTES = MAX_MESSAGE_BYTES * 4;

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": "no-store",
    },
  });
}

function originIsAllowed(request: Request, env: Env): boolean {
  if (!env.ALLOWED_ORIGINS) {
    return true;
  }

  const allowedOrigins = env.ALLOWED_ORIGINS.split(",")
    .map((origin) => origin.trim())
    .filter(Boolean);
  if (allowedOrigins.length === 0) {
    return true;
  }

  const origin = request.headers.get("Origin");
  return origin !== null && allowedOrigins.includes(origin);
}

function safeCloseCode(code: number): number {
  return code === 1000 || (code >= 3000 && code <= 4999) ? code : 1011;
}

function tryClose(
  socket: WebSocket | null | undefined,
  code: number,
  reason: string,
): void {
  if (!socket || socket.readyState > WebSocket.OPEN) {
    return;
  }

  try {
    socket.close(safeCloseCode(code), reason.slice(0, 100));
  } catch {
    // The peer already closed while this event was being handled.
  }
}

function trySend(socket: WebSocket, data: string): boolean {
  if (socket.readyState !== WebSocket.OPEN) {
    return false;
  }

  try {
    socket.send(data);
    return true;
  } catch {
    return false;
  }
}

function sendGatewayError(
  socket: WebSocket,
  code: ErrorCode,
  message: string,
  closeCode: number,
): void {
  trySend(
    socket,
    encodeServerMessage({ type: "error", code, message, fatal: true }),
  );
  tryClose(socket, closeCode, code);
}

function upgradeGateway(request: Request, env: Env): Response {
  const pair = new WebSocketPair();
  const client = pair[0];
  const gateway = pair[1];
  gateway.accept();

  let roomSocket: WebSocket | undefined;
  let closed = false;
  let phase: "awaiting-hello" | "connecting" | "relaying" =
    "awaiting-hello";
  let pendingMessages = 0;
  let pendingBytes = 0;
  let processing = Promise.resolve();

  const handshakeTimer = setTimeout(() => {
    if (!closed && phase !== "relaying") {
      sendGatewayError(
        gateway,
        "HELLO_TIMEOUT",
        "hello was not received before the handshake deadline",
        4408,
      );
      closed = true;
      tryClose(roomSocket, 4408, "HELLO_TIMEOUT");
    }
  }, HANDSHAKE_TIMEOUT_MS);

  const attachRoomSocket = (socket: WebSocket): void => {
    roomSocket = socket;
    socket.accept();

    socket.addEventListener("message", (event) => {
      if (closed || typeof event.data !== "string") {
        sendGatewayError(
          gateway,
          "BINARY_NOT_SUPPORTED",
          "room returned a non-text message",
          1011,
        );
        closed = true;
        tryClose(socket, 1011, "invalid room message");
        return;
      }

      if (
        messageByteLength(event.data) > MAX_MESSAGE_BYTES ||
        !trySend(gateway, event.data)
      ) {
        closed = true;
        tryClose(gateway, 1011, "room relay failure");
        tryClose(socket, 1011, "client relay failure");
      }
    });

    socket.addEventListener("close", (event) => {
      if (closed) {
        return;
      }
      closed = true;
      clearTimeout(handshakeTimer);
      tryClose(gateway, event.code, event.reason || "room closed");
    });

    socket.addEventListener("error", () => {
      if (closed) {
        return;
      }
      closed = true;
      clearTimeout(handshakeTimer);
      tryClose(gateway, 1011, "room connection error");
    });
  };

  const connectToRoom = async (
    hello: HelloMessage,
    rawHello: string,
  ): Promise<void> => {
    phase = "connecting";
    const roomId = env.SIGNALING_ROOMS.idFromName(hello.room);
    const roomStub = env.SIGNALING_ROOMS.get(roomId);
    const roomResponse = await roomStub.fetch(
      "https://shuvidoulacamera.internal/connect",
      {
        headers: {
          Upgrade: "websocket",
          [INTERNAL_ROOM_HEADER]: hello.room,
        },
      },
    );

    if (closed) {
      tryClose(roomResponse.webSocket, 1000, "client closed");
      return;
    }

    if (roomResponse.status !== 101 || !roomResponse.webSocket) {
      sendGatewayError(
        gateway,
        "INTERNAL_ERROR",
        "could not attach to signaling room",
        1011,
      );
      closed = true;
      return;
    }

    attachRoomSocket(roomResponse.webSocket);
    if (!trySend(roomResponse.webSocket, rawHello)) {
      sendGatewayError(
        gateway,
        "INTERNAL_ERROR",
        "could not initialize signaling room",
        1011,
      );
      closed = true;
      tryClose(roomResponse.webSocket, 1011, "hello relay failure");
      return;
    }

    phase = "relaying";
    clearTimeout(handshakeTimer);
  };

  const handleClientMessage = async (raw: unknown): Promise<void> => {
    if (closed) {
      return;
    }

    if (phase === "awaiting-hello") {
      let message;
      try {
        message = parseClientMessage(raw);
      } catch (error) {
        if (error instanceof ProtocolValidationError) {
          sendGatewayError(gateway, error.code, error.message, 4400);
          closed = true;
          return;
        }
        throw error;
      }

      if (message.type !== "hello") {
        sendGatewayError(
          gateway,
          "EXPECTED_HELLO",
          "the first message must be hello",
          4400,
        );
        closed = true;
        return;
      }

      await connectToRoom(message, raw as string);
      return;
    }

    if (phase !== "relaying" || !roomSocket) {
      sendGatewayError(
        gateway,
        "INVALID_MESSAGE",
        "signaling room is not ready",
        4400,
      );
      closed = true;
      return;
    }

    if (typeof raw !== "string") {
      sendGatewayError(
        gateway,
        "BINARY_NOT_SUPPORTED",
        "WebSocket messages must be JSON text",
        4400,
      );
      closed = true;
      tryClose(roomSocket, 4400, "BINARY_NOT_SUPPORTED");
      return;
    }

    if (!trySend(roomSocket, raw)) {
      sendGatewayError(
        gateway,
        "INTERNAL_ERROR",
        "could not relay message to signaling room",
        1011,
      );
      closed = true;
      tryClose(roomSocket, 1011, "relay failure");
    }
  };

  gateway.addEventListener("message", async (event) => {
    const raw = event.data;
    const bytes =
      typeof raw === "string"
        ? messageByteLength(raw)
        : raw instanceof ArrayBuffer
          ? raw.byteLength
          : MAX_MESSAGE_BYTES + 1;

    if (
      bytes > MAX_MESSAGE_BYTES ||
      pendingMessages >= MAX_PENDING_CLIENT_MESSAGES ||
      pendingBytes + bytes > MAX_PENDING_CLIENT_BYTES
    ) {
      sendGatewayError(
        gateway,
        "MESSAGE_TOO_LARGE",
        "message or pending message queue exceeds the configured limit",
        4400,
      );
      closed = true;
      tryClose(roomSocket, 4400, "MESSAGE_TOO_LARGE");
      return;
    }

    pendingMessages += 1;
    pendingBytes += bytes;
    const currentOperation = processing
      .then(() => handleClientMessage(raw))
      .catch(() => {
        if (!closed) {
          sendGatewayError(
            gateway,
            "INTERNAL_ERROR",
            "unexpected signaling gateway error",
            1011,
          );
          closed = true;
          tryClose(roomSocket, 1011, "gateway failure");
        }
      })
      .finally(() => {
        pendingMessages -= 1;
        pendingBytes -= bytes;
      });
    processing = currentOperation;
    await currentOperation;
  });

  gateway.addEventListener("close", (event) => {
    closed = true;
    clearTimeout(handshakeTimer);
    tryClose(roomSocket, event.code, event.reason || "client closed");
  });

  gateway.addEventListener("error", () => {
    closed = true;
    clearTimeout(handshakeTimer);
    tryClose(roomSocket, 1011, "client connection error");
  });

  return new Response(null, { status: 101, webSocket: client });
}

export class SignalingRoomObject implements DurableObject {
  private roomName?: string;
  private roomPromise?: Promise<SignalingRoom>;

  constructor(
    private readonly state: DurableObjectState,
    _env: Env,
  ) {}

  private getRoom(roomName: string): Promise<SignalingRoom> {
    if (this.roomName !== undefined && this.roomName !== roomName) {
      return Promise.reject(
        new BrokerFault(
          "ROOM_MISMATCH",
          "Durable Object is already assigned to another room",
          { closeCode: 4400 },
        ),
      );
    }

    if (!this.roomPromise) {
      this.roomName = roomName;
      this.roomPromise = this.state.storage
        .get<string>("secretHash")
        .then(
          (secretHash) =>
            new SignalingRoom(roomName, {
              initialSecretHash: secretHash,
              persistSecretHash: (hash) =>
                this.state.storage.put("secretHash", hash),
            }),
        );
    }

    return this.roomPromise;
  }

  async fetch(request: Request): Promise<Response> {
    if (request.headers.get("Upgrade")?.toLowerCase() !== "websocket") {
      return jsonResponse({ error: "websocket_upgrade_required" }, 426);
    }

    const roomName = request.headers.get(INTERNAL_ROOM_HEADER);
    if (!roomName || !isValidRoomName(roomName)) {
      return jsonResponse({ error: "invalid_room" }, 400);
    }

    let room: SignalingRoom;
    try {
      room = await this.getRoom(roomName);
    } catch {
      return jsonResponse({ error: "room_initialization_failed" }, 500);
    }

    const pair = new WebSocketPair();
    const client = pair[0];
    const roomWebSocket = pair[1];
    roomWebSocket.accept();

    const transport: PeerTransport = {
      send(message: ServerMessage): void {
        if (roomWebSocket.readyState !== WebSocket.OPEN) {
          throw new Error("room WebSocket is not open");
        }
        roomWebSocket.send(encodeServerMessage(message));
      },
      close(code: number, reason: string): void {
        tryClose(roomWebSocket, code, reason);
      },
    };

    const session = new SignalingSession(
      transport,
      (hello: HelloMessage) => {
        if (hello.room !== roomName) {
          throw new BrokerFault(
            "ROOM_MISMATCH",
            "hello room does not match the routed room",
            { closeCode: 4400 },
          );
        }
        return room;
      },
    );

    const handshakeTimer = setTimeout(() => {
      if (session.state === "awaiting-hello") {
        session.fail(
          "HELLO_TIMEOUT",
          "hello was not received before the handshake deadline",
          4408,
        );
      }
    }, HANDSHAKE_TIMEOUT_MS);

    roomWebSocket.addEventListener("message", (event) => {
      const operation = session.receive(event.data).finally(() => {
        if (session.state !== "awaiting-hello") {
          clearTimeout(handshakeTimer);
        }
      });
      this.state.waitUntil(operation);
    });

    roomWebSocket.addEventListener("close", () => {
      clearTimeout(handshakeTimer);
      session.close();
    });

    roomWebSocket.addEventListener("error", () => {
      clearTimeout(handshakeTimer);
      session.close();
    });

    return new Response(null, { status: 101, webSocket: client });
  }
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url);

    if (request.method === "GET" && url.pathname === "/health") {
      return jsonResponse({ ok: true, service: "shuvidoulacamera-signaling" });
    }

    if (
      request.method !== "GET" ||
      (url.pathname !== "/connect" && url.pathname !== "/connect/")
    ) {
      return jsonResponse({ error: "not_found" }, 404);
    }

    if (request.headers.get("Upgrade")?.toLowerCase() !== "websocket") {
      return jsonResponse({ error: "websocket_upgrade_required" }, 426);
    }

    if (!originIsAllowed(request, env)) {
      return jsonResponse({ error: "origin_not_allowed" }, 403);
    }

    return upgradeGateway(request, env);
  },
} satisfies ExportedHandler<Env>;
