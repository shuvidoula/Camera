import { getCaptureProfile, type CaptureProfileId } from "./media";
import type { PairingConfig } from "./pairing";
import {
  SignalingClient,
  type PeerSummary,
  type SignalPayload,
  type SignalingMessage,
} from "./signaling";

export type LinkState =
  | "connecting"
  | "waiting"
  | "live"
  | "disconnected"
  | "failed";

export interface SenderStats {
  bitrateMbps: number;
  framesPerSecond: number;
  roundTripMs: number;
  packetsLost: number;
}

interface SessionCallbacks {
  onState?: (state: LinkState) => void;
  onError?: (message: string) => void;
}

interface PeerEntry {
  pc: RTCPeerConnection;
  candidates: RTCIceCandidateInit[];
}

const RTC_CONFIGURATION: RTCConfiguration = {
  iceServers: [],
  bundlePolicy: "max-bundle",
};

export class SenderSession {
  private readonly signaling: SignalingClient;
  private readonly peers = new Map<string, PeerEntry>();
  private readonly senders = new Map<string, RTCRtpSender>();
  private unsubscribe: (() => void) | null = null;
  private closed = false;
  private lastStats: { bytes: number; timestamp: number } | null = null;

  constructor(
    config: PairingConfig,
    private track: MediaStreamTrack,
    private stream: MediaStream,
    private readonly profileId: CaptureProfileId,
    private readonly callbacks: SessionCallbacks = {},
  ) {
    this.signaling = new SignalingClient(config, "sender");
  }

  async connect(): Promise<void> {
    this.callbacks.onState?.("connecting");
    this.unsubscribe = this.signaling.onMessage((message) => {
      void this.handleMessage(message);
    });

    try {
      const ready = await this.signaling.connect();
      this.callbacks.onState?.("waiting");
      for (const peer of ready.peers) {
        if (peer.role === "receiver") {
          void this.ensureReceiver(peer);
        }
      }
    } catch (error) {
      this.callbacks.onState?.("failed");
      this.callbacks.onError?.(toMessage(error));
      throw error;
    }
  }

  async replaceTrack(track: MediaStreamTrack, stream: MediaStream): Promise<void> {
    const previous = this.track;
    this.track = track;
    this.stream = stream;
    await Promise.all(
      [...this.senders.values()].map((sender) => sender.replaceTrack(track)),
    );
    previous.stop();
  }

  async getStats(): Promise<SenderStats> {
    const connected = [...this.peers.values()].find(
      ({ pc }) => pc.connectionState === "connected",
    );
    if (!connected) {
      return {
        bitrateMbps: 0,
        framesPerSecond: 0,
        roundTripMs: 0,
        packetsLost: 0,
      };
    }

    const reports = await connected.pc.getStats();
    let bytes = 0;
    let timestamp = performance.now();
    let framesPerSecond = 0;
    let roundTripMs = 0;
    let packetsLost = 0;

    reports.forEach((report) => {
      if (report.type === "outbound-rtp" && report.kind === "video") {
        bytes = Number(report.bytesSent ?? 0);
        timestamp = Number(report.timestamp ?? timestamp);
        framesPerSecond = Number(report.framesPerSecond ?? 0);
      }
      if (report.type === "remote-inbound-rtp" && report.kind === "video") {
        packetsLost = Number(report.packetsLost ?? 0);
        if (typeof report.roundTripTime === "number") {
          roundTripMs = report.roundTripTime * 1000;
        }
      }
      if (
        report.type === "candidate-pair" &&
        report.state === "succeeded" &&
        report.nominated &&
        typeof report.currentRoundTripTime === "number"
      ) {
        roundTripMs = report.currentRoundTripTime * 1000;
      }
    });

    let bitrateMbps = 0;
    if (this.lastStats && timestamp > this.lastStats.timestamp) {
      bitrateMbps =
        ((bytes - this.lastStats.bytes) * 8) /
        (timestamp - this.lastStats.timestamp) /
        1000;
    }
    this.lastStats = { bytes, timestamp };

    return { bitrateMbps, framesPerSecond, roundTripMs, packetsLost };
  }

  close(): void {
    if (this.closed) {
      return;
    }
    this.closed = true;
    this.unsubscribe?.();
    for (const [peerId, { pc }] of this.peers) {
      try {
        this.signaling.sendSignal(peerId, { kind: "bye" });
      } catch {
        // The socket may already be closed.
      }
      pc.close();
    }
    this.peers.clear();
    this.senders.clear();
    this.signaling.close();
    this.callbacks.onState?.("disconnected");
  }

  private async handleMessage(message: SignalingMessage): Promise<void> {
    if (this.closed) {
      return;
    }

    if (message.type === "peer-joined" && message.peer.role === "receiver") {
      await this.ensureReceiver(message.peer);
      return;
    }

    if (message.type === "peer-left") {
      this.removePeer(message.peerId);
      return;
    }

    if (message.type === "signal") {
      await this.handleSignal(message.from, message.payload);
    }
  }

  private async ensureReceiver(peer: PeerSummary): Promise<void> {
    if (this.peers.has(peer.peerId) || this.closed) {
      return;
    }

    const pc = new RTCPeerConnection(RTC_CONFIGURATION);
    const entry: PeerEntry = { pc, candidates: [] };
    this.peers.set(peer.peerId, entry);

    const transceiver = pc.addTransceiver(this.track, {
      direction: "sendonly",
      streams: [this.stream],
    });
    preferH264(transceiver);
    this.senders.set(peer.peerId, transceiver.sender);
    await tuneSender(transceiver.sender, this.profileId);

    pc.addEventListener("icecandidate", (event) => {
      if (event.candidate) {
        this.signaling.sendSignal(peer.peerId, {
          kind: "candidate",
          candidate: event.candidate.toJSON(),
        });
      }
    });

    pc.addEventListener("connectionstatechange", () => {
      if (pc.connectionState === "connected") {
        this.callbacks.onState?.("live");
      } else if (
        pc.connectionState === "failed" ||
        pc.connectionState === "closed"
      ) {
        this.removePeer(peer.peerId);
      } else if (
        pc.connectionState === "disconnected" &&
        ![...this.peers.values()].some(
          (item) => item.pc.connectionState === "connected",
        )
      ) {
        this.callbacks.onState?.("waiting");
      }
    });

    try {
      const offer = await pc.createOffer();
      await pc.setLocalDescription(offer);
      this.signaling.sendSignal(peer.peerId, {
        kind: "description",
        description: pc.localDescription?.toJSON() ?? offer,
      });
    } catch (error) {
      this.removePeer(peer.peerId);
      this.callbacks.onError?.(toMessage(error));
    }
  }

  private async handleSignal(
    peerId: string,
    payload: SignalPayload,
  ): Promise<void> {
    const entry = this.peers.get(peerId);
    if (!entry) {
      return;
    }

    if (payload.kind === "bye") {
      this.removePeer(peerId);
      return;
    }

    try {
      if (payload.kind === "description") {
        await entry.pc.setRemoteDescription(payload.description);
        await flushCandidates(entry);
      } else if (entry.pc.remoteDescription) {
        await entry.pc.addIceCandidate(payload.candidate);
      } else {
        entry.candidates.push(payload.candidate);
      }
    } catch (error) {
      this.callbacks.onError?.(toMessage(error));
    }
  }

  private removePeer(peerId: string): void {
    const entry = this.peers.get(peerId);
    entry?.pc.close();
    this.peers.delete(peerId);
    this.senders.delete(peerId);
    if (
      ![...this.peers.values()].some(
        (item) => item.pc.connectionState === "connected",
      )
    ) {
      this.callbacks.onState?.("waiting");
    }
  }
}

export class ReceiverSession {
  private readonly signaling: SignalingClient;
  private readonly peers = new Map<string, PeerEntry>();
  private unsubscribe: (() => void) | null = null;
  private closed = false;

  constructor(
    config: PairingConfig,
    private readonly onStream: (stream: MediaStream) => void,
    private readonly callbacks: SessionCallbacks = {},
  ) {
    this.signaling = new SignalingClient(config, "receiver");
  }

  async connect(): Promise<void> {
    this.callbacks.onState?.("connecting");
    this.unsubscribe = this.signaling.onMessage((message) => {
      void this.handleMessage(message);
    });

    try {
      await this.signaling.connect();
      this.callbacks.onState?.("waiting");
    } catch (error) {
      this.callbacks.onState?.("failed");
      this.callbacks.onError?.(toMessage(error));
      throw error;
    }
  }

  close(): void {
    if (this.closed) {
      return;
    }
    this.closed = true;
    this.unsubscribe?.();
    for (const [peerId, { pc }] of this.peers) {
      try {
        this.signaling.sendSignal(peerId, { kind: "bye" });
      } catch {
        // The socket may already be closed.
      }
      pc.close();
    }
    this.peers.clear();
    this.signaling.close();
    this.callbacks.onState?.("disconnected");
  }

  private async handleMessage(message: SignalingMessage): Promise<void> {
    if (this.closed) {
      return;
    }

    if (message.type === "peer-left") {
      this.removePeer(message.peerId);
      return;
    }

    if (message.type === "signal") {
      await this.handleSignal(message.from, message.payload);
    }
  }

  private createPeer(peerId: string): PeerEntry {
    const pc = new RTCPeerConnection(RTC_CONFIGURATION);
    const entry: PeerEntry = { pc, candidates: [] };
    this.peers.set(peerId, entry);

    pc.addEventListener("icecandidate", (event) => {
      if (event.candidate) {
        this.signaling.sendSignal(peerId, {
          kind: "candidate",
          candidate: event.candidate.toJSON(),
        });
      }
    });

    pc.addEventListener("track", (event) => {
      const stream = event.streams[0] ?? new MediaStream([event.track]);
      this.onStream(stream);
      this.callbacks.onState?.("live");
    });

    pc.addEventListener("connectionstatechange", () => {
      if (pc.connectionState === "connected") {
        this.callbacks.onState?.("live");
      } else if (
        pc.connectionState === "failed" ||
        pc.connectionState === "closed"
      ) {
        this.removePeer(peerId);
      } else if (pc.connectionState === "disconnected") {
        this.callbacks.onState?.("waiting");
      }
    });

    return entry;
  }

  private async handleSignal(
    peerId: string,
    payload: SignalPayload,
  ): Promise<void> {
    if (payload.kind === "bye") {
      this.removePeer(peerId);
      return;
    }

    const entry = this.peers.get(peerId) ?? this.createPeer(peerId);
    try {
      if (payload.kind === "description") {
        await entry.pc.setRemoteDescription(payload.description);
        await flushCandidates(entry);
        if (payload.description.type === "offer") {
          const answer = await entry.pc.createAnswer();
          await entry.pc.setLocalDescription(answer);
          this.signaling.sendSignal(peerId, {
            kind: "description",
            description: entry.pc.localDescription?.toJSON() ?? answer,
          });
        }
      } else if (entry.pc.remoteDescription) {
        await entry.pc.addIceCandidate(payload.candidate);
      } else {
        entry.candidates.push(payload.candidate);
      }
    } catch (error) {
      this.callbacks.onError?.(toMessage(error));
    }
  }

  private removePeer(peerId: string): void {
    this.peers.get(peerId)?.pc.close();
    this.peers.delete(peerId);
    this.callbacks.onState?.("waiting");
  }
}

async function tuneSender(
  sender: RTCRtpSender,
  profileId: CaptureProfileId,
): Promise<void> {
  const profile = getCaptureProfile(profileId);
  const parameters = sender.getParameters();
  if (!parameters.encodings?.length) {
    parameters.encodings = [{}];
  }
  parameters.encodings[0].maxBitrate = profile.maxBitrate;
  parameters.encodings[0].maxFramerate = profile.frameRate;
  parameters.degradationPreference = "maintain-framerate";
  try {
    await sender.setParameters(parameters);
  } catch {
    // Safari may reject optional encoding hints; negotiation still works.
  }
}

function preferH264(transceiver: RTCRtpTransceiver): void {
  if (!transceiver.setCodecPreferences || !RTCRtpSender.getCapabilities) {
    return;
  }
  const codecs = RTCRtpSender.getCapabilities("video")?.codecs;
  if (!codecs?.length) {
    return;
  }
  const preferred = [
    ...codecs.filter((codec) => codec.mimeType.toLowerCase() === "video/h264"),
    ...codecs.filter((codec) => codec.mimeType.toLowerCase() !== "video/h264"),
  ];
  try {
    transceiver.setCodecPreferences(preferred);
  } catch {
    // Codec preference is only an optimization.
  }
}

async function flushCandidates(entry: PeerEntry): Promise<void> {
  const candidates = entry.candidates.splice(0);
  for (const candidate of candidates) {
    await entry.pc.addIceCandidate(candidate);
  }
}

function toMessage(error: unknown): string {
  return error instanceof Error ? error.message : "Ошибка WebRTC-соединения.";
}
