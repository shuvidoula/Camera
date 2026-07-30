export type PairingRole = "sender" | "receiver" | "controller";

export interface PairingConfig {
  room: string;
  secret: string;
  signal: string;
}

const TOKEN_PATTERN = /^[A-Za-z0-9_-]{6,128}$/;

export function isValidPairingToken(value: string): boolean {
  return TOKEN_PATTERN.test(value);
}

export function normalizeSignalUrl(value: string): string {
  const trimmed = value.trim();
  if (!trimmed) {
    throw new Error("Укажите адрес сервера сопряжения.");
  }

  const url = new URL(trimmed);
  if (url.protocol !== "wss:" && url.protocol !== "ws:") {
    throw new Error("Адрес сервера должен начинаться с wss:// или ws://.");
  }

  url.hash = "";
  url.search = "";
  return url.toString().replace(/\/$/, "");
}

export function parsePairingHash(hash: string): PairingConfig | null {
  const raw = hash.startsWith("#") ? hash.slice(1) : hash;
  const params = new URLSearchParams(raw.startsWith("?") ? raw.slice(1) : raw);
  const room = params.get("room")?.trim() ?? "";
  const secret = params.get("secret")?.trim() ?? "";
  const signalRaw = params.get("signal")?.trim() ?? "";

  if (!isValidPairingToken(room) || !isValidPairingToken(secret) || !signalRaw) {
    return null;
  }

  try {
    return {
      room,
      secret,
      signal: normalizeSignalUrl(signalRaw),
    };
  } catch {
    return null;
  }
}

export function parsePairingCode(
  value: string,
  signal: string,
): PairingConfig | null {
  const trimmed = value.trim();

  if (/^https?:\/\//i.test(trimmed)) {
    try {
      const url = new URL(trimmed);
      return parsePairingHash(url.hash);
    } catch {
      return null;
    }
  }

  const separator = trimmed.indexOf(".");
  if (separator <= 0) {
    return null;
  }

  const room = trimmed.slice(0, separator);
  const secret = trimmed.slice(separator + 1);
  if (!isValidPairingToken(room) || !isValidPairingToken(secret)) {
    return null;
  }

  try {
    return { room, secret, signal: normalizeSignalUrl(signal) };
  } catch {
    return null;
  }
}

export function serializePairingHash(config: PairingConfig): string {
  const params = new URLSearchParams({
    room: config.room,
    secret: config.secret,
    signal: normalizeSignalUrl(config.signal),
  });
  return `#${params.toString()}`;
}

export function buildPairingUrl(
  publicPwaUrl: string,
  role: Extract<PairingRole, "sender" | "receiver">,
  config: PairingConfig,
): string {
  const base = publicPwaUrl.endsWith("/") ? publicPwaUrl : `${publicPwaUrl}/`;
  const url = new URL(`${role === "sender" ? "send" : "receive"}/`, base);
  url.hash = serializePairingHash(config).slice(1);
  return url.toString();
}
