import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { LocalRoomBroker } from "../src/broker.js";
import { FakeTransport } from "./helpers.js";

const hello = (
  room: string,
  secret: string,
  role: "sender" | "receiver" | "controller",
): string => JSON.stringify({ type: "hello", room, secret, role });

describe("local room broker", () => {
  it("joins peers, routes targeted signals, and broadcasts departure", async () => {
    const broker = new LocalRoomBroker();
    const senderTransport = new FakeTransport();
    const receiverTransport = new FakeTransport();
    const sender = broker.createSession(senderTransport);
    const receiver = broker.createSession(receiverTransport);

    await sender.receive(hello("studio", "correct-horse", "sender"));
    const senderReady = senderTransport.ofType("ready")[0];
    assert.ok(senderReady);
    assert.deepEqual(senderReady.peers, []);

    await receiver.receive(hello("studio", "correct-horse", "receiver"));
    const receiverReady = receiverTransport.ofType("ready")[0];
    assert.ok(receiverReady);
    assert.deepEqual(receiverReady.peers, [
      { peerId: senderReady.peerId, role: "sender" },
    ]);
    assert.deepEqual(senderTransport.ofType("peer-joined")[0], {
      type: "peer-joined",
      peer: { peerId: receiverReady.peerId, role: "receiver" },
    });

    await receiver.receive(
      JSON.stringify({
        type: "signal",
        target: senderReady.peerId,
        payload: { type: "offer", sdp: "v=0" },
      }),
    );

    assert.deepEqual(senderTransport.ofType("signal")[0], {
      type: "signal",
      from: receiverReady.peerId,
      target: senderReady.peerId,
      payload: { type: "offer", sdp: "v=0" },
    });
    assert.equal(receiverTransport.ofType("signal").length, 0);

    receiver.close();
    assert.deepEqual(senderTransport.ofType("peer-left")[0], {
      type: "peer-left",
      peerId: receiverReady.peerId,
      role: "receiver",
    });

    sender.close();
    assert.equal(broker.roomCount, 0);
  });

  it("compares the room secret by hash and rejects a mismatch", async () => {
    const broker = new LocalRoomBroker();
    const ownerTransport = new FakeTransport();
    const intruderTransport = new FakeTransport();
    const owner = broker.createSession(ownerTransport);
    const intruder = broker.createSession(intruderTransport);

    await owner.receive(hello("private-room", "correct-secret", "sender"));
    await intruder.receive(
      hello("private-room", "incorrect-secret", "controller"),
    );

    assert.equal(intruder.state, "closed");
    assert.equal(intruderTransport.closeCode, 4403);
    assert.deepEqual(intruderTransport.ofType("error")[0], {
      type: "error",
      code: "AUTH_FAILED",
      message: "room secret is incorrect",
      fatal: true,
    });
    assert.equal(ownerTransport.ofType("peer-joined").length, 0);

    owner.close();
  });

  it("returns a non-fatal error when a signal target is absent", async () => {
    const broker = new LocalRoomBroker();
    const transport = new FakeTransport();
    const session = broker.createSession(transport);

    await session.receive(hello("studio", "correct-secret", "controller"));
    await session.receive(
      JSON.stringify({
        type: "signal",
        target: "missing-peer",
        payload: { candidate: null },
      }),
    );

    assert.deepEqual(transport.ofType("error")[0], {
      type: "error",
      code: "TARGET_NOT_FOUND",
      message: "target peer is not connected",
      fatal: false,
    });
    assert.equal(session.state, "ready");
    assert.equal(transport.closeCode, undefined);

    session.close();
  });

  it("requires hello first and supports JSON ping/pong", async () => {
    const rejectedTransport = new FakeTransport();
    const rejected = new LocalRoomBroker().createSession(rejectedTransport);
    await rejected.receive(JSON.stringify({ type: "ping", nonce: "before" }));
    assert.equal(rejected.state, "closed");
    assert.equal(
      rejectedTransport.ofType("error")[0]?.code,
      "EXPECTED_HELLO",
    );

    const broker = new LocalRoomBroker();
    const transport = new FakeTransport();
    const session = broker.createSession(transport);
    await session.receive(hello("studio", "correct-secret", "controller"));
    await session.receive(JSON.stringify({ type: "ping", nonce: "health-1" }));
    assert.deepEqual(transport.ofType("pong")[0], {
      type: "pong",
      nonce: "health-1",
    });
    session.close();
  });
});

