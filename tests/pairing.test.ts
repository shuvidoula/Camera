import assert from "node:assert/strict";
import test from "node:test";
import {
  buildPairingUrl,
  normalizeSignalUrl,
  parsePairingCode,
  parsePairingHash,
  serializePairingHash,
} from "../app/lib/pairing.ts";

const config = {
  room: "ROOM_123",
  secret: "secret-abcdefghijklmnopqrstuvwxyz",
  signal: "wss://signal.example.com/connect",
};

test("round-trips pairing fragments", () => {
  assert.deepEqual(parsePairingHash(serializePairingHash(config)), config);
});

test("parses compact desktop pairing codes", () => {
  assert.deepEqual(
    parsePairingCode(
      `${config.room}.${config.secret}`,
      `${config.signal}/`,
    ),
    config,
  );
});

test("rejects weak or malformed pairing material", () => {
  assert.equal(parsePairingHash("#room=123&secret=bad&signal=wss://x.test"), null);
  assert.equal(parsePairingCode("ROOM-WITHOUT-SECRET", config.signal), null);
  assert.throws(() => normalizeSignalUrl("https://signal.example.com"));
});

test("builds sender and receiver URLs without leaking tokens in query", () => {
  const sender = new URL(
    buildPairingUrl("https://owner.github.io/repo", "sender", config),
  );
  const receiver = new URL(
    buildPairingUrl("https://owner.github.io/repo/", "receiver", config),
  );

  assert.equal(sender.pathname, "/repo/send/");
  assert.equal(receiver.pathname, "/repo/receive/");
  assert.equal(sender.search, "");
  assert.match(sender.hash, /room=ROOM_123/);
});
