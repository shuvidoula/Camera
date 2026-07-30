import {
  type ClientMessage,
  type ErrorCode,
  type ErrorMessage,
  type HelloMessage,
  type PeerDescriptor,
  type Role,
  type ServerMessage,
  ProtocolValidationError,
  parseClientMessage,
} from "./protocol.js";
import { constantTimeHashEqual, hashRoomSecret } from "./crypto.js";

export const DEFAULT_MAX_PEERS_PER_ROOM = 16;

export interface PeerTransport {
  send(message: ServerMessage): void;
  close(code: number, reason: string): void;
}

export interface SignalingRoomOptions {
  initialSecretHash?: string;
  maxPeers?: number;
  persistSecretHash?: (secretHash: string) => Promise<void> | void;
  onEmpty?: (room: SignalingRoom) => void;
}

export interface LocalRoomBrokerOptions {
  maxPeersPerRoom?: number;
}

export type RoomResolver = (
  hello: HelloMessage,
  secretHash: string,
) => Promise<SignalingRoom> | SignalingRoom;

export type SessionState = "awaiting-hello" | "ready" | "closed";

export class BrokerFault extends Error {
  readonly code: ErrorCode;
  readonly fatal: boolean;
  readonly closeCode: number;

  constructor(
    code: ErrorCode,
    message: string,
    options: { fatal?: boolean; closeCode?: number } = {},
  ) {
    super(message);
    this.name = "BrokerFault";
    this.code = code;
    this.fatal = options.fatal ?? true;
    this.closeCode = options.closeCode ?? 4400;
  }
}

interface ConnectedPeer {
  peerId: string;
  role: Role;
  transport: PeerTransport;
  lastSeenAt: number;
}

function peerDescriptor(peer: ConnectedPeer): PeerDescriptor {
  return { peerId: peer.peerId, role: peer.role };
}

function createPeerId(): string {
  return crypto.randomUUID();
}

export class SignalingRoom {
  readonly name: string;

  private readonly peers = new Map<string, ConnectedPeer>();
  private readonly maxPeers: number;
  private readonly persistSecretHash?: (
    secretHash: string,
  ) => Promise<void> | void;
  private readonly onEmpty?: (room: SignalingRoom) => void;
  private secretHash?: string;
  private authenticationInFlight?: Promise<void>;

  constructor(name: string, options: SignalingRoomOptions = {}) {
    this.name = name;
    this.secretHash = options.initialSecretHash;
    this.maxPeers = options.maxPeers ?? DEFAULT_MAX_PEERS_PER_ROOM;
    this.persistSecretHash = options.persistSecretHash;
    this.onEmpty = options.onEmpty;
  }

  get peerCount(): number {
    return this.peers.size;
  }

  descriptors(): PeerDescriptor[] {
    return [...this.peers.values()].map(peerDescriptor);
  }

  private async authenticate(candidateHash: string): Promise<void> {
    if (this.authenticationInFlight) {
      await this.authenticationInFlight;
    }

    if (this.secretHash !== undefined) {
      if (!constantTimeHashEqual(this.secretHash, candidateHash)) {
        throw new BrokerFault("AUTH_FAILED", "room secret is incorrect", {
          closeCode: 4403,
        });
      }
      return;
    }

    this.secretHash = candidateHash;
    this.authenticationInFlight = Promise.resolve(
      this.persistSecretHash?.(candidateHash),
    )
      .catch(() => {
        if (this.secretHash === candidateHash) {
          this.secretHash = undefined;
        }
        throw new BrokerFault(
          "INTERNAL_ERROR",
          "could not initialize room authentication",
          { closeCode: 1011 },
        );
      })
      .finally(() => {
        this.authenticationInFlight = undefined;
      });

    await this.authenticationInFlight;
  }

  async join(
    hello: HelloMessage,
    candidateHash: string,
    transport: PeerTransport,
  ): Promise<string> {
    if (hello.room !== this.name) {
      throw new BrokerFault(
        "ROOM_MISMATCH",
        "hello room does not match the selected room",
        { closeCode: 4400 },
      );
    }

    await this.authenticate(candidateHash);

    if (this.peers.size >= this.maxPeers) {
      throw new BrokerFault("ROOM_FULL", "room has reached its peer limit", {
        closeCode: 4429,
      });
    }

    const peerId = createPeerId();
    const existingPeers = [...this.peers.values()];
    const peer: ConnectedPeer = {
      peerId,
      role: hello.role,
      transport,
      lastSeenAt: Date.now(),
    };

    this.peers.set(peerId, peer);

    if (
      !this.trySend(peer, {
        type: "ready",
        peerId,
        peers: existingPeers.map(peerDescriptor),
      })
    ) {
      this.peers.delete(peerId);
      this.notifyIfEmpty();
      throw new BrokerFault(
        "INTERNAL_ERROR",
        "could not deliver ready message",
        { closeCode: 1011 },
      );
    }

    const failedPeerIds: string[] = [];
    for (const existingPeer of existingPeers) {
      if (
        !this.trySend(existingPeer, {
          type: "peer-joined",
          peer: peerDescriptor(peer),
        })
      ) {
        failedPeerIds.push(existingPeer.peerId);
      }
    }
    this.removeBrokenPeers(failedPeerIds);

    return peerId;
  }

  handle(peerId: string, message: Exclude<ClientMessage, HelloMessage>): void {
    const peer = this.peers.get(peerId);
    if (!peer) {
      return;
    }

    peer.lastSeenAt = Date.now();

    switch (message.type) {
      case "signal": {
        if (message.target === peerId) {
          this.sendError(
            peer,
            "INVALID_TARGET",
            "a peer cannot signal itself",
            false,
          );
          return;
        }

        const target = this.peers.get(message.target);
        if (!target) {
          this.sendError(
            peer,
            "TARGET_NOT_FOUND",
            "target peer is not connected",
            false,
          );
          return;
        }

        if (
          !this.trySend(target, {
            type: "signal",
            from: peerId,
            target: target.peerId,
            payload: message.payload,
          })
        ) {
          this.removeBrokenPeers([target.peerId]);
          this.sendError(
            peer,
            "TARGET_NOT_FOUND",
            "target peer disconnected",
            false,
          );
        }
        return;
      }

      case "ping":
        if (
          !this.trySend(peer, {
            type: "pong",
            ...(message.nonce === undefined ? {} : { nonce: message.nonce }),
          })
        ) {
          this.removeBrokenPeers([peer.peerId]);
        }
        return;

      case "pong":
        return;
    }
  }

  leave(peerId: string): void {
    const peer = this.peers.get(peerId);
    if (!peer) {
      return;
    }

    this.peers.delete(peerId);

    const failedPeerIds: string[] = [];
    for (const remainingPeer of this.peers.values()) {
      if (
        !this.trySend(remainingPeer, {
          type: "peer-left",
          peerId,
          role: peer.role,
        })
      ) {
        failedPeerIds.push(remainingPeer.peerId);
      }
    }
    this.removeBrokenPeers(failedPeerIds);
    this.notifyIfEmpty();
  }

  private sendError(
    peer: ConnectedPeer,
    code: ErrorCode,
    message: string,
    fatal: boolean,
  ): void {
    if (!this.trySend(peer, { type: "error", code, message, fatal })) {
      this.removeBrokenPeers([peer.peerId]);
    }
  }

  private trySend(peer: ConnectedPeer, message: ServerMessage): boolean {
    try {
      peer.transport.send(message);
      return true;
    } catch {
      return false;
    }
  }

  private removeBrokenPeers(peerIds: string[]): void {
    for (const peerId of peerIds) {
      const peer = this.peers.get(peerId);
      if (!peer) {
        continue;
      }

      try {
        peer.transport.close(1011, "transport failure");
      } catch {
        // The socket is already unusable.
      }
      this.leave(peerId);
    }
  }

  private notifyIfEmpty(): void {
    if (this.peers.size === 0) {
      this.onEmpty?.(this);
    }
  }
}

export class SignalingSession {
  private currentState: SessionState = "awaiting-hello";
  private processing: Promise<void> = Promise.resolve();
  private room?: SignalingRoom;
  private peerId?: string;

  constructor(
    private readonly transport: PeerTransport,
    private readonly resolveRoom: RoomResolver,
  ) {}

  get state(): SessionState {
    return this.currentState;
  }

  private isClosed(): boolean {
    return this.currentState === "closed";
  }

  receive(raw: unknown): Promise<void> {
    const next = this.processing
      .then(() => this.process(raw))
      .catch((error: unknown) => this.handleUnexpectedError(error));
    this.processing = next;
    return next;
  }

  close(): void {
    if (this.currentState === "closed") {
      return;
    }

    this.currentState = "closed";
    if (this.room && this.peerId) {
      this.room.leave(this.peerId);
    }
  }

  fail(
    code: ErrorCode,
    message: string,
    closeCode = 4400,
  ): void {
    this.terminateWithError({ type: "error", code, message, fatal: true }, closeCode);
  }

  private async process(raw: unknown): Promise<void> {
    if (this.currentState === "closed") {
      return;
    }

    let message: ClientMessage;
    try {
      message = parseClientMessage(raw);
    } catch (error) {
      if (error instanceof ProtocolValidationError) {
        this.terminateWithError(
          {
            type: "error",
            code: error.code,
            message: error.message,
            fatal: error.fatal,
          },
          4400,
        );
        return;
      }
      throw error;
    }

    if (this.currentState === "awaiting-hello") {
      if (message.type !== "hello") {
        this.terminateWithError(
          {
            type: "error",
            code: "EXPECTED_HELLO",
            message: "the first message must be hello",
            fatal: true,
          },
          4400,
        );
        return;
      }

      await this.join(message);
      return;
    }

    if (message.type === "hello") {
      this.terminateWithError(
        {
          type: "error",
          code: "ALREADY_READY",
          message: "hello can only be sent once",
          fatal: true,
        },
        4400,
      );
      return;
    }

    this.room?.handle(this.peerId as string, message);
  }

  private async join(hello: HelloMessage): Promise<void> {
    try {
      const secretHash = await hashRoomSecret(hello.room, hello.secret);
      if (this.isClosed()) {
        return;
      }

      const room = await this.resolveRoom(hello, secretHash);
      if (this.isClosed()) {
        return;
      }

      const peerId = await room.join(hello, secretHash, this.transport);
      if (this.isClosed()) {
        room.leave(peerId);
        return;
      }

      this.room = room;
      this.peerId = peerId;
      this.currentState = "ready";
    } catch (error) {
      if (error instanceof BrokerFault) {
        this.terminateWithError(
          {
            type: "error",
            code: error.code,
            message: error.message,
            fatal: error.fatal,
          },
          error.closeCode,
        );
        return;
      }
      throw error;
    }
  }

  private handleUnexpectedError(_error: unknown): void {
    if (this.currentState !== "closed") {
      this.terminateWithError(
        {
          type: "error",
          code: "INTERNAL_ERROR",
          message: "unexpected signaling error",
          fatal: true,
        },
        1011,
      );
    }
  }

  private terminateWithError(error: ErrorMessage, closeCode: number): void {
    if (this.currentState === "closed") {
      return;
    }

    if (this.room && this.peerId) {
      this.room.leave(this.peerId);
    }
    this.currentState = "closed";

    try {
      this.transport.send(error);
    } catch {
      // The close below is still attempted.
    }

    try {
      this.transport.close(closeCode, error.code);
    } catch {
      // The transport may already be closed.
    }
  }
}

export class LocalRoomBroker {
  private readonly rooms = new Map<string, SignalingRoom>();
  private readonly maxPeersPerRoom: number;

  constructor(options: LocalRoomBrokerOptions = {}) {
    this.maxPeersPerRoom =
      options.maxPeersPerRoom ?? DEFAULT_MAX_PEERS_PER_ROOM;
  }

  get roomCount(): number {
    return this.rooms.size;
  }

  createSession(transport: PeerTransport): SignalingSession {
    return new SignalingSession(transport, (hello) => {
      let room = this.rooms.get(hello.room);
      if (room) {
        return room;
      }

      room = new SignalingRoom(hello.room, {
        maxPeers: this.maxPeersPerRoom,
        onEmpty: (emptyRoom) => {
          if (this.rooms.get(hello.room) === emptyRoom) {
            this.rooms.delete(hello.room);
          }
        },
      });
      this.rooms.set(hello.room, room);
      return room;
    });
  }
}
