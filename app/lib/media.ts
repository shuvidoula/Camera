export const CAPTURE_PROFILES = [
  {
    id: "smooth",
    label: "Плавно · 720p60",
    width: 1280,
    height: 720,
    frameRate: 60,
    maxBitrate: 9_000_000,
  },
  {
    id: "quality",
    label: "Максимум · 1080p60",
    width: 1920,
    height: 1080,
    frameRate: 60,
    maxBitrate: 16_000_000,
  },
  {
    id: "stable",
    label: "Чётко · 1080p30",
    width: 1920,
    height: 1080,
    frameRate: 30,
    maxBitrate: 10_000_000,
  },
  {
    id: "economy",
    label: "Экономно · 720p30",
    width: 1280,
    height: 720,
    frameRate: 30,
    maxBitrate: 5_000_000,
  },
] as const;

export type CaptureProfileId = (typeof CAPTURE_PROFILES)[number]["id"];
export type CaptureProfile = (typeof CAPTURE_PROFILES)[number];

export interface ActualVideoSettings {
  width: number;
  height: number;
  frameRate: number;
  deviceId: string;
  facingMode: string;
}

export function getCaptureProfile(id: CaptureProfileId): CaptureProfile {
  return CAPTURE_PROFILES.find((profile) => profile.id === id) ?? CAPTURE_PROFILES[0];
}

export async function openCamera(
  profileId: CaptureProfileId,
  options: { deviceId?: string; facingMode?: "user" | "environment" } = {},
): Promise<MediaStream> {
  if (!navigator.mediaDevices?.getUserMedia) {
    throw new Error("Этот браузер не поддерживает доступ к камере.");
  }

  const profile = getCaptureProfile(profileId);
  const constraints: MediaTrackConstraints = {
    width: { ideal: profile.width },
    height: { ideal: profile.height },
    frameRate: { ideal: profile.frameRate, max: profile.frameRate },
  };

  if (options.deviceId) {
    constraints.deviceId = { exact: options.deviceId };
  } else {
    constraints.facingMode = { ideal: options.facingMode ?? "environment" };
  }

  const stream = await navigator.mediaDevices.getUserMedia({
    audio: false,
    video: constraints,
  });
  const track = stream.getVideoTracks()[0];
  if (!track) {
    stream.getTracks().forEach((item) => item.stop());
    throw new Error("Браузер не вернул видеодорожку.");
  }

  track.contentHint = "motion";
  return stream;
}

export async function listVideoInputs(): Promise<MediaDeviceInfo[]> {
  if (!navigator.mediaDevices?.enumerateDevices) {
    return [];
  }
  return (await navigator.mediaDevices.enumerateDevices()).filter(
    (device) => device.kind === "videoinput",
  );
}

export function getActualVideoSettings(track: MediaStreamTrack): ActualVideoSettings {
  const settings = track.getSettings();
  return {
    width: settings.width ?? 0,
    height: settings.height ?? 0,
    frameRate: settings.frameRate ?? 0,
    deviceId: settings.deviceId ?? "",
    facingMode: settings.facingMode ?? "",
  };
}

export function supportsTorch(track: MediaStreamTrack): boolean {
  const capabilities = track.getCapabilities() as MediaTrackCapabilities & {
    torch?: boolean;
  };
  return capabilities.torch === true;
}

export async function setTorch(
  track: MediaStreamTrack,
  enabled: boolean,
): Promise<void> {
  await track.applyConstraints({
    advanced: [{ torch: enabled } as MediaTrackConstraintSet],
  });
}

export async function requestScreenWakeLock(): Promise<WakeLockSentinel | null> {
  if (!("wakeLock" in navigator)) {
    return null;
  }

  try {
    return await navigator.wakeLock.request("screen");
  } catch {
    return null;
  }
}

export function describeMediaError(error: unknown): string {
  if (!(error instanceof DOMException)) {
    return error instanceof Error ? error.message : "Не удалось открыть камеру.";
  }

  switch (error.name) {
    case "NotAllowedError":
    case "SecurityError":
      return "Разрешите доступ к камере в настройках браузера и попробуйте ещё раз.";
    case "NotFoundError":
      return "Камера не найдена на этом устройстве.";
    case "NotReadableError":
      return "Камера занята другим приложением. Закройте его и повторите попытку.";
    case "OverconstrainedError":
      return "Телефон не поддерживает выбранный режим. Выберите более лёгкий профиль.";
    default:
      return error.message || "Не удалось открыть камеру.";
  }
}
