import type { ServerMessage } from "../src/protocol.js";
import type { PeerTransport } from "../src/broker.js";

export class FakeTransport implements PeerTransport {
  readonly messages: ServerMessage[] = [];
  closeCode?: number;
  closeReason?: string;
  throwOnSend = false;

  send(message: ServerMessage): void {
    if (this.throwOnSend) {
      throw new Error("simulated send failure");
    }
    this.messages.push(structuredClone(message));
  }

  close(code: number, reason: string): void {
    this.closeCode = code;
    this.closeReason = reason;
  }

  ofType<T extends ServerMessage["type"]>(
    type: T,
  ): Extract<ServerMessage, { type: T }>[] {
    return this.messages.filter(
      (message): message is Extract<ServerMessage, { type: T }> =>
        message.type === type,
    );
  }
}

