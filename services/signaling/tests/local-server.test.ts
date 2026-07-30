import assert from "node:assert/strict";
import { afterEach, describe, it } from "node:test";
import WebSocket from "ws";
import {
  startLocalSignalingServer,
  type RunningLocalSignalingServer,
} from "../src/local-server.js";
import type { ServerMessage } from "../src/protocol.js";

class MessageInbox {
  private readonly queued: ServerMessage[] = [];
  private readonly waiters: Array<(message: ServerMessage) => void> = [];

  constructor(webSocket: WebSocket) {
    webSocket.on("message", (data) => {
      const message = JSON.parse(data.toString()) as ServerMessage;
      const waiter = this.waiters.shift();
      if (waiter) {
        waiter(message);
      } else {
        this.queued.push(message);
      }
    });
  }

  next(timeoutMs = 2_000): Promise<ServerMessage> {
    const queued = this.queued.shift();
    if (queued) {
      return Promise.resolve(queued);
    }

    return new Promise<ServerMessage>((resolve, reject) => {
      const timeout = setTimeout(() => {
        const index = this.waiters.indexOf(onMessage);
        if (index >= 0) {
          this.waiters.splice(index, 1);
        }
        reject(new Error("timed out waiting for WebSocket message"));
      }, timeoutMs);

      const onMessage = (message: ServerMessage): void => {
        clearTimeout(timeout);
        resolve(message);
      };
      this.waiters.push(onMessage);
    });
  }
}

async function connect(url: string): Promise<WebSocket> {
  const webSocket = new WebSocket(url);
  await new Promise<void>((resolve, reject) => {
    webSocket.once("open", () => resolve());
    webSocket.once("error", reject);
  });
  return webSocket;
}

describe("local WebSocket signaling server", () => {
  let server: RunningLocalSignalingServer | undefined;
  const sockets: WebSocket[] = [];

  afterEach(async () => {
    for (const socket of sockets.splice(0)) {
      socket.terminate();
    }
    await server?.close();
    server = undefined;
  });

  it("serves health and relays the public protocol over /connect", async () => {
    server = await startLocalSignalingServer({
      host: "127.0.0.1",
      port: 0,
      handshakeTimeoutMs: 1_000,
    });

    const health = await fetch(
      `http://127.0.0.1:${server.port}/health`,
    ).then((response) => response.json());
    assert.deepEqual(health, {
      ok: true,
      service: "shuvidoulacamera-signaling",
      rooms: 0,
    });

    const sender = await connect(server.websocketUrl);
    const receiver = await connect(server.websocketUrl);
    sockets.push(sender, receiver);
    const senderInbox = new MessageInbox(sender);
    const receiverInbox = new MessageInbox(receiver);

    sender.send(
      JSON.stringify({
        type: "hello",
        room: "integration",
        secret: "integration-secret",
        role: "sender",
      }),
    );
    const senderReady = await senderInbox.next();
    assert.equal(senderReady.type, "ready");
    if (senderReady.type !== "ready") {
      assert.fail("sender did not receive ready");
    }

    receiver.send(
      JSON.stringify({
        type: "hello",
        room: "integration",
        secret: "integration-secret",
        role: "receiver",
      }),
    );
    const receiverReady = await receiverInbox.next();
    assert.equal(receiverReady.type, "ready");
    if (receiverReady.type !== "ready") {
      assert.fail("receiver did not receive ready");
    }
    assert.deepEqual(receiverReady.peers, [
      { peerId: senderReady.peerId, role: "sender" },
    ]);

    const joined = await senderInbox.next();
    assert.deepEqual(joined, {
      type: "peer-joined",
      peer: { peerId: receiverReady.peerId, role: "receiver" },
    });

    receiver.send(
      JSON.stringify({
        type: "signal",
        target: senderReady.peerId,
        payload: {
          candidate: {
            candidate: "candidate:1 1 UDP 1 192.0.2.1 5000 typ host",
          },
        },
      }),
    );
    assert.deepEqual(await senderInbox.next(), {
      type: "signal",
      from: receiverReady.peerId,
      target: senderReady.peerId,
      payload: {
        candidate: {
          candidate: "candidate:1 1 UDP 1 192.0.2.1 5000 typ host",
        },
      },
    });

    receiver.close(1000, "done");
    assert.deepEqual(await senderInbox.next(), {
      type: "peer-left",
      peerId: receiverReady.peerId,
      role: "receiver",
    });
  });
});
