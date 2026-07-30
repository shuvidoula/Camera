export const PROTOCOL_VERSION = 1 as const;
export const MAX_MESSAGE_BYTES = 64 * 1024;
export const MAX_SIGNAL_PAYLOAD_BYTES = 48 * 1024;
export const MAX_ROOM_LENGTH = 64;
export const MIN_SECRET_BYTES = 8;
export const MAX_SECRET_BYTES = 256;
export const MAX_PEER_ID_LENGTH = 64;
export const MAX_JSON_DEPTH = 16;
export const MAX_JSON_NODES = 4096;

export const ROLES = ["sender", "receiver", "controller"] as const;

export type Role = (typeof ROLES)[number];
export type JsonPrimitive = string | number | boolean | null;
export type JsonValue =
  | JsonPrimitive
  | JsonValue[]
  | { [key: string]: JsonValue };

export interface PeerDescriptor {
  peerId: string;
  role: Role;
}

export interface HelloMessage {
  type: "hello";
  room: string;
  secret: string;
  role: Role;
  version?: typeof PROTOCOL_VERSION;
}

export interface ClientSignalMessage {
  type: "signal";
  target: string;
  payload: JsonValue;
}

export interface ServerSignalMessage {
  type: "signal";
  from: string;
  target: string;
  payload: JsonValue;
}

export interface PingMessage {
  type: "ping";
  nonce?: string;
}

export interface PongMessage {
  type: "pong";
  nonce?: string;
}

export interface ReadyMessage {
  type: "ready";
  peerId: string;
  peers: PeerDescriptor[];
}

export interface PeerJoinedMessage {
  type: "peer-joined";
  peer: PeerDescriptor;
}

export interface PeerLeftMessage {
  type: "peer-left";
  peerId: string;
  role: Role;
}

export type ErrorCode =
  | "INVALID_JSON"
  | "INVALID_MESSAGE"
  | "MESSAGE_TOO_LARGE"
  | "PAYLOAD_TOO_LARGE"
  | "BINARY_NOT_SUPPORTED"
  | "EXPECTED_HELLO"
  | "ALREADY_READY"
  | "AUTH_FAILED"
  | "ROOM_MISMATCH"
  | "ROOM_FULL"
  | "TARGET_NOT_FOUND"
  | "INVALID_TARGET"
  | "HELLO_TIMEOUT"
  | "INTERNAL_ERROR";

export interface ErrorMessage {
  type: "error";
  code: ErrorCode;
  message: string;
  fatal: boolean;
}

export type ClientMessage =
  | HelloMessage
  | ClientSignalMessage
  | PingMessage
  | PongMessage;

export type ServerMessage =
  | ReadyMessage
  | PeerJoinedMessage
  | PeerLeftMessage
  | ServerSignalMessage
  | ErrorMessage
  | PingMessage
  | PongMessage;

const ROOM_PATTERN = /^[A-Za-z0-9][A-Za-z0-9_-]{0,63}$/;
const PEER_ID_PATTERN = /^[A-Za-z0-9][A-Za-z0-9_-]{0,63}$/;
const NONCE_PATTERN = /^[\x21-\x7E]{1,64}$/;
const textEncoder = new TextEncoder();

export class ProtocolValidationError extends Error {
  readonly code: ErrorCode;
  readonly fatal: boolean;

  constructor(code: ErrorCode, message: string, fatal = true) {
    super(message);
    this.name = "ProtocolValidationError";
    this.code = code;
    this.fatal = fatal;
  }
}

export function messageByteLength(value: string): number {
  return textEncoder.encode(value).byteLength;
}

export function isValidRoomName(room: string): boolean {
  return ROOM_PATTERN.test(room);
}

export function isValidPeerId(peerId: string): boolean {
  return PEER_ID_PATTERN.test(peerId);
}

export function isRole(value: unknown): value is Role {
  return typeof value === "string" && (ROLES as readonly string[]).includes(value);
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function hasOnlyKeys(
  object: Record<string, unknown>,
  allowedKeys: readonly string[],
): boolean {
  const allowed = new Set(allowedKeys);
  return Object.keys(object).every((key) => allowed.has(key));
}

function hasOwn(object: Record<string, unknown>, key: string): boolean {
  return Object.prototype.hasOwnProperty.call(object, key);
}

function assertNonce(value: unknown): asserts value is string | undefined {
  if (value !== undefined && (typeof value !== "string" || !NONCE_PATTERN.test(value))) {
    throw new ProtocolValidationError(
      "INVALID_MESSAGE",
      "nonce must contain 1-64 printable ASCII characters",
    );
  }
}

function assertJsonValue(value: unknown): asserts value is JsonValue {
  const budget = { nodes: 0 };

  const visit = (entry: unknown, depth: number): boolean => {
    budget.nodes += 1;
    if (budget.nodes > MAX_JSON_NODES || depth > MAX_JSON_DEPTH) {
      return false;
    }

    if (
      entry === null ||
      typeof entry === "string" ||
      typeof entry === "boolean"
    ) {
      return true;
    }

    if (typeof entry === "number") {
      return Number.isFinite(entry);
    }

    if (Array.isArray(entry)) {
      return entry.every((item) => visit(item, depth + 1));
    }

    if (isRecord(entry)) {
      return Object.values(entry).every((item) => visit(item, depth + 1));
    }

    return false;
  };

  if (!visit(value, 0)) {
    throw new ProtocolValidationError(
      "INVALID_MESSAGE",
      "payload must be bounded JSON data",
    );
  }
}

function parseHello(object: Record<string, unknown>): HelloMessage {
  if (!hasOnlyKeys(object, ["type", "room", "secret", "role", "version"])) {
    throw new ProtocolValidationError(
      "INVALID_MESSAGE",
      "hello contains unsupported fields",
    );
  }

  if (typeof object.room !== "string" || !isValidRoomName(object.room)) {
    throw new ProtocolValidationError(
      "INVALID_MESSAGE",
      "room must match [A-Za-z0-9][A-Za-z0-9_-]{0,63}",
    );
  }

  if (typeof object.secret !== "string") {
    throw new ProtocolValidationError("INVALID_MESSAGE", "secret must be a string");
  }

  const secretBytes = messageByteLength(object.secret);
  if (secretBytes < MIN_SECRET_BYTES || secretBytes > MAX_SECRET_BYTES) {
    throw new ProtocolValidationError(
      "INVALID_MESSAGE",
      `secret must be ${MIN_SECRET_BYTES}-${MAX_SECRET_BYTES} UTF-8 bytes`,
    );
  }

  if (!isRole(object.role)) {
    throw new ProtocolValidationError(
      "INVALID_MESSAGE",
      "role must be sender, receiver, or controller",
    );
  }

  if (object.version !== undefined && object.version !== PROTOCOL_VERSION) {
    throw new ProtocolValidationError(
      "INVALID_MESSAGE",
      `unsupported protocol version; expected ${PROTOCOL_VERSION}`,
    );
  }

  return {
    type: "hello",
    room: object.room,
    secret: object.secret,
    role: object.role,
    ...(object.version === undefined ? {} : { version: PROTOCOL_VERSION }),
  };
}

function parseSignal(object: Record<string, unknown>): ClientSignalMessage {
  if (!hasOnlyKeys(object, ["type", "target", "payload"])) {
    throw new ProtocolValidationError(
      "INVALID_MESSAGE",
      "signal contains unsupported fields",
    );
  }

  if (typeof object.target !== "string" || !isValidPeerId(object.target)) {
    throw new ProtocolValidationError(
      "INVALID_MESSAGE",
      "target is not a valid peer id",
    );
  }

  if (!hasOwn(object, "payload")) {
    throw new ProtocolValidationError(
      "INVALID_MESSAGE",
      "signal payload is required",
    );
  }

  assertJsonValue(object.payload);
  const payloadBytes = messageByteLength(JSON.stringify(object.payload));
  if (payloadBytes > MAX_SIGNAL_PAYLOAD_BYTES) {
    throw new ProtocolValidationError(
      "PAYLOAD_TOO_LARGE",
      `signal payload exceeds ${MAX_SIGNAL_PAYLOAD_BYTES} bytes`,
    );
  }

  return {
    type: "signal",
    target: object.target,
    payload: object.payload,
  };
}

function parsePingOrPong(
  object: Record<string, unknown>,
): PingMessage | PongMessage {
  if (!hasOnlyKeys(object, ["type", "nonce"])) {
    throw new ProtocolValidationError(
      "INVALID_MESSAGE",
      `${String(object.type)} contains unsupported fields`,
    );
  }

  assertNonce(object.nonce);
  return {
    type: object.type as "ping" | "pong",
    ...(object.nonce === undefined ? {} : { nonce: object.nonce }),
  };
}

export function parseClientMessage(raw: unknown): ClientMessage {
  if (typeof raw !== "string") {
    throw new ProtocolValidationError(
      "BINARY_NOT_SUPPORTED",
      "WebSocket messages must be JSON text",
    );
  }

  if (messageByteLength(raw) > MAX_MESSAGE_BYTES) {
    throw new ProtocolValidationError(
      "MESSAGE_TOO_LARGE",
      `message exceeds ${MAX_MESSAGE_BYTES} bytes`,
    );
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    throw new ProtocolValidationError("INVALID_JSON", "message is not valid JSON");
  }

  if (!isRecord(parsed) || typeof parsed.type !== "string") {
    throw new ProtocolValidationError(
      "INVALID_MESSAGE",
      "message must be a JSON object with a type",
    );
  }

  switch (parsed.type) {
    case "hello":
      return parseHello(parsed);
    case "signal":
      return parseSignal(parsed);
    case "ping":
    case "pong":
      return parsePingOrPong(parsed);
    default:
      throw new ProtocolValidationError(
        "INVALID_MESSAGE",
        `unsupported message type: ${parsed.type}`,
      );
  }
}

export function encodeServerMessage(message: ServerMessage): string {
  return JSON.stringify(message);
}

