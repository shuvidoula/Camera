import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { hashRoomSecret } from "../src/crypto.js";
import {
  MAX_MESSAGE_BYTES,
  MAX_SIGNAL_PAYLOAD_BYTES,
  ProtocolValidationError,
  parseClientMessage,
} from "../src/protocol.js";

describe("protocol validation", () => {
  it("accepts the public hello contract", () => {
    assert.deepEqual(
      parseClientMessage(
        JSON.stringify({
          type: "hello",
          room: "studio_01",
          secret: "a-strong-secret",
          role: "sender",
        }),
      ),
      {
        type: "hello",
        room: "studio_01",
        secret: "a-strong-secret",
        role: "sender",
      },
    );
  });

  it("rejects malformed roles and extra fields", () => {
    assert.throws(
      () =>
        parseClientMessage(
          JSON.stringify({
            type: "hello",
            room: "studio",
            secret: "a-strong-secret",
            role: "admin",
          }),
        ),
      (error: unknown) =>
        error instanceof ProtocolValidationError &&
        error.code === "INVALID_MESSAGE",
    );

    assert.throws(
      () =>
        parseClientMessage(
          JSON.stringify({
            type: "signal",
            target: "peer-1",
            payload: {},
            from: "spoofed-peer",
          }),
        ),
      (error: unknown) =>
        error instanceof ProtocolValidationError &&
        error.code === "INVALID_MESSAGE",
    );
  });

  it("enforces total message and signal payload limits", () => {
    assert.throws(
      () => parseClientMessage("x".repeat(MAX_MESSAGE_BYTES + 1)),
      (error: unknown) =>
        error instanceof ProtocolValidationError &&
        error.code === "MESSAGE_TOO_LARGE",
    );

    const oversizedPayload = "x".repeat(MAX_SIGNAL_PAYLOAD_BYTES + 1);
    assert.throws(
      () =>
        parseClientMessage(
          JSON.stringify({
            type: "signal",
            target: "peer-1",
            payload: oversizedPayload,
          }),
        ),
      (error: unknown) =>
        error instanceof ProtocolValidationError &&
        error.code === "PAYLOAD_TOO_LARGE",
    );
  });

  it("preserves every PWA WebRTC payload envelope without transformation", () => {
    const payloads = [
      {
        kind: "description",
        description: { type: "offer", sdp: "v=0\r\n" },
      },
      {
        kind: "candidate",
        candidate: {
          candidate: "candidate:1 1 UDP 1 192.0.2.1 5000 typ host",
          sdpMid: "0",
          sdpMLineIndex: 0,
        },
      },
      { kind: "bye" },
    ];

    for (const payload of payloads) {
      assert.deepEqual(
        parseClientMessage(
          JSON.stringify({
            type: "signal",
            target: "peer-1",
            payload,
          }),
        ),
        {
          type: "signal",
          target: "peer-1",
          payload,
        },
      );
    }
  });

  it("hashes a room-scoped secret without retaining plaintext", async () => {
    const first = await hashRoomSecret("room-a", "a-strong-secret");
    const second = await hashRoomSecret("room-a", "a-strong-secret");
    const otherRoom = await hashRoomSecret("room-b", "a-strong-secret");

    assert.equal(first, second);
    assert.notEqual(first, otherRoom);
    assert.match(first, /^[a-f0-9]{64}$/);
    assert.equal(first.includes("a-strong-secret"), false);
  });
});
