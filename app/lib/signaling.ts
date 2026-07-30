import type { PairingConfig, PairingRole } from "./pairing";

export interface PeerSummary {
  peerId: string;
  role: PairingRole;
}

export type SignalPayload =
  | { kind: "description"; description: RTCSessionDescriptionInit }
  | { kind: "candidate"; candidate: RTCIceCandidateInit }
  | { kind: "bye" };

export type SignalingMessage =
  | { type: "ready"; peerId: string; peers: PeerSummary[] }
  | { type: "peer-joined"; peer: PeerSummary }
  | { type: "peer-left"; peerId: string }
  | { type: "signal"; from: string; payload: SignalPayload }
  | { type: "error"; code?: string; message: string }
  | { type: "pong" };

type Listener = (message: SignalingMessage) => void;

export class SignalingClient {
  private socket: WebSocket | null = null;
  private readonly listeners = new Set<Listener>();
  private ready = false;

  constructor(
    private readonly config: PairingConfig,
    private readonly role: PairingRole,
  ) {}

  onMessage(listener: Listener): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  async connect(timeoutMs = 10_000): Promise<Extract<SignalingMessage, { type: "ready" }>> {
    if (this.socket) {
      throw new Error("Соединение с сервером уже создано.");
    }

    return new Promise((resolve, reject) => {
      const socket = new WebSocket(this.config.signal);
      this.socket = socket;
      let settled = false;

      const timeout = window.setTimeout(() => {
        if (!settled) {
          settled = true;
          socket.close();
          reject(new Error("Сервер сопряжения не ответил вовремя."));
        }
      }, timeoutMs);

      const fail = (message: string) => {
        if (!settled) {
          settled = true;
          window.clearTimeout(timeout);
          reject(new Error(message));
        }
      };

      socket.addEventListener("open", () => {
        socket.send(
          JSON.stringify({
            type: "hello",
            room: this.config.room,
            secret: this.config.secret,
            role: this.role,
          }),
        );
      });

      socket.addEventListener("message", (event) => {
        let parsed: unknown;
        try {
          parsed = JSON.parse(String(event.data));
        } catch {
          return;
        }

        const message = normalizeMessage(parsed);
        if (!message) {
          return;
        }

        if (message.type === "ready") {
          this.ready = true;
          if (!settled) {
            settled = true;
            window.clearTimeout(timeout);
            resolve(message);
          }
        } else if (message.type === "error") {
          fail(message.message || "Сервер отклонил подключение.");
        }

        for (const listener of this.listeners) {
          listener(message);
        }
      });

      socket.addEventListener("error", () => {
        fail("Не удалось открыть защищённое соединение с сервером.");
      });

      socket.addEventListener("close", () => {
        this.ready = false;
        fail("Соединение с сервером было закрыто.");
      });
    });
  }

  sendSignal(target: string, payload: SignalPayload): void {
    if (!this.socket || this.socket.readyState !== WebSocket.OPEN || !this.ready) {
      throw new Error("Сервер сопряжения ещё не готов.");
    }

    this.socket.send(JSON.stringify({ type: "signal", target, payload }));
  }

  close(): void {
    this.ready = false;
    this.socket?.close(1000, "client closed");
    this.socket = null;
    this.listeners.clear();
  }
}

function normalizeMessage(value: unknown): SignalingMessage | null {
  if (!isRecord(value) || typeof value.type !== "string") {
    return null;
  }

  if (
    value.type === "ready" &&
    typeof value.peerId === "string" &&
    Array.isArray(value.peers)
  ) {
    return {
      type: "ready",
      peerId: value.peerId,
      peers: value.peers.filter(isPeerSummary),
    };
  }

  if (value.type === "peer-joined") {
    const peer = isPeerSummary(value.peer)
      ? value.peer
      : isPeerSummary(value)
        ? { peerId: value.peerId, role: value.role }
        : null;
    return peer ? { type: "peer-joined", peer } : null;
  }

  if (value.type === "peer-left" && typeof value.peerId === "string") {
    return { type: "peer-left", peerId: value.peerId };
  }

  if (
    value.type === "signal" &&
    typeof value.from === "string" &&
    isSignalPayload(value.payload)
  ) {
    return { type: "signal", from: value.from, payload: value.payload };
  }

  if (value.type === "error" && typeof value.message === "string") {
    return {
      type: "error",
      code: typeof value.code === "string" ? value.code : undefined,
      message: value.message,
    };
  }

  if (value.type === "pong") {
    return { type: "pong" };
  }

  return null;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

function isPeerSummary(value: unknown): value is PeerSummary {
  return (
    isRecord(value) &&
    typeof value.peerId === "string" &&
    (value.role === "sender" ||
      value.role === "receiver" ||
      value.role === "controller")
  );
}

function isSignalPayload(value: unknown): value is SignalPayload {
  if (!isRecord(value) || typeof value.kind !== "string") {
    return false;
  }

  if (value.kind === "bye") {
    return true;
  }
  if (value.kind === "description") {
    return isRecord(value.description) && typeof value.description.type === "string";
  }
  if (value.kind === "candidate") {
    return isRecord(value.candidate);
  }
  return false;
}
