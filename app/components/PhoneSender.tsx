"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  CAPTURE_PROFILES,
  describeMediaError,
  getActualVideoSettings,
  listVideoInputs,
  openCamera,
  requestScreenWakeLock,
  setTorch,
  supportsTorch,
  type ActualVideoSettings,
  type CaptureProfileId,
} from "../lib/media";
import { useBrowserHash } from "../lib/location";
import { parsePairingHash, type PairingConfig } from "../lib/pairing";
import {
  SenderSession,
  type LinkState,
  type SenderStats,
} from "../lib/rtc";

const EMPTY_STATS: SenderStats = {
  bitrateMbps: 0,
  framesPerSecond: 0,
  roundTripMs: 0,
  packetsLost: 0,
};

const EMPTY_VIDEO: ActualVideoSettings = {
  width: 0,
  height: 0,
  frameRate: 0,
  deviceId: "",
  facingMode: "",
};

export function PhoneSender() {
  const videoRef = useRef<HTMLVideoElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const sessionRef = useRef<SenderSession | null>(null);
  const wakeLockRef = useRef<WakeLockSentinel | null>(null);
  const statsTimerRef = useRef<number | null>(null);
  const browserHash = useBrowserHash();
  const config: PairingConfig | null | undefined = useMemo(
    () => (browserHash === null ? undefined : parsePairingHash(browserHash)),
    [browserHash],
  );
  const [profileId, setProfileId] = useState<CaptureProfileId>("smooth");
  const [state, setState] = useState<LinkState>("disconnected");
  const [error, setError] = useState("");
  const [videoSettings, setVideoSettings] =
    useState<ActualVideoSettings>(EMPTY_VIDEO);
  const [stats, setStats] = useState<SenderStats>(EMPTY_STATS);
  const [cameras, setCameras] = useState<MediaDeviceInfo[]>([]);
  const [selectedCamera, setSelectedCamera] = useState("");
  const [torchAvailable, setTorchAvailable] = useState(false);
  const [torchEnabled, setTorchEnabled] = useState(false);
  const [started, setStarted] = useState(false);

  const stop = useCallback(() => {
    if (statsTimerRef.current !== null) {
      window.clearInterval(statsTimerRef.current);
      statsTimerRef.current = null;
    }
    sessionRef.current?.close();
    sessionRef.current = null;
    streamRef.current?.getTracks().forEach((track) => track.stop());
    streamRef.current = null;
    wakeLockRef.current?.release().catch(() => undefined);
    wakeLockRef.current = null;
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
    setStarted(false);
    setTorchEnabled(false);
    setStats(EMPTY_STATS);
    setState("disconnected");
  }, []);

  useEffect(() => {
    return stop;
  }, [stop]);

  useEffect(() => {
    const onVisibility = () => {
      if (document.visibilityState === "visible" && started && !wakeLockRef.current) {
        void requestScreenWakeLock().then((lock) => {
          wakeLockRef.current = lock;
        });
      }
    };
    document.addEventListener("visibilitychange", onVisibility);
    return () => document.removeEventListener("visibilitychange", onVisibility);
  }, [started]);

  async function attachStream(stream: MediaStream, replacing: boolean) {
    const track = stream.getVideoTracks()[0];
    const settings = getActualVideoSettings(track);

    if (replacing && sessionRef.current) {
      await sessionRef.current.replaceTrack(track, stream);
      streamRef.current?.getTracks().forEach((item) => {
        if (item !== track) {
          item.stop();
        }
      });
    }

    streamRef.current = stream;
    if (videoRef.current) {
      videoRef.current.srcObject = stream;
      await videoRef.current.play().catch(() => undefined);
    }
    setVideoSettings(settings);
    setSelectedCamera(settings.deviceId);
    setTorchAvailable(supportsTorch(track));
    setTorchEnabled(false);
    setCameras(await listVideoInputs());
  }

  async function start() {
    if (!config) {
      return;
    }

    setError("");
    setState("connecting");
    try {
      const stream = await openCamera(profileId, { facingMode: "environment" });
      await attachStream(stream, false);
      const track = stream.getVideoTracks()[0];
      const session = new SenderSession(config, track, stream, profileId, {
        onState: setState,
        onError: setError,
      });
      sessionRef.current = session;
      await session.connect();
      setStarted(true);
      wakeLockRef.current = await requestScreenWakeLock();
      statsTimerRef.current = window.setInterval(() => {
        void session.getStats().then(setStats).catch(() => undefined);
      }, 1000);
    } catch (cause) {
      stop();
      setError(describeMediaError(cause));
      setState("failed");
    }
  }

  async function changeCamera(deviceId: string) {
    if (!started || !deviceId || deviceId === selectedCamera) {
      setSelectedCamera(deviceId);
      return;
    }
    setError("");
    try {
      const stream = await openCamera(profileId, { deviceId });
      await attachStream(stream, true);
    } catch (cause) {
      setError(describeMediaError(cause));
    }
  }

  async function toggleTorch() {
    const track = streamRef.current?.getVideoTracks()[0];
    if (!track) {
      return;
    }
    try {
      await setTorch(track, !torchEnabled);
      setTorchEnabled((value) => !value);
    } catch {
      setError("Фонарик недоступен в текущем режиме камеры.");
    }
  }

  if (config === undefined) {
    return <div className="capture-page" />;
  }

  if (config === null) {
    return (
      <main className="capture-page">
        <div className="invalid-card">
          <div>
            <div className="permission-lens" aria-hidden="true" />
            <h1>Нет кода подключения</h1>
            <p>
              Вернитесь в ShuviDoulaCamera, создайте новое подключение и
              отсканируйте QR ещё раз.
            </p>
            <a className="primary-button" href="../">
              На главную
            </a>
          </div>
        </div>
      </main>
    );
  }

  const isLive = state === "live";
  const stateLabel: Record<LinkState, string> = {
    connecting: "СОЕДИНЕНИЕ",
    waiting: "ЖДЁМ OBS",
    live: "LIVE",
    disconnected: "ГОТОВО",
    failed: "ОШИБКА",
  };

  return (
    <main className="capture-page">
      <video
        aria-label="Предпросмотр камеры"
        autoPlay
        className={`camera-preview ${videoSettings.facingMode === "user" ? "mirror" : ""}`}
        muted
        playsInline
        ref={videoRef}
      />

      {!started ? (
        <div className="permission-card">
          <div>
            <div className="permission-lens" aria-hidden="true" />
            <h1>Готовы к эфиру?</h1>
            <p>
              Камера запустится только после нажатия. Звук не записывается.
              Держите эту страницу открытой во время трансляции.
            </p>
            <div className="prestart-options">
              <label htmlFor="capture-profile">Качество видео</label>
              <select
                className="select"
                id="capture-profile"
                onChange={(event) =>
                  setProfileId(event.target.value as CaptureProfileId)
                }
                value={profileId}
              >
                {CAPTURE_PROFILES.map((profile) => (
                  <option key={profile.id} value={profile.id}>
                    {profile.label}
                  </option>
                ))}
              </select>
            </div>
            <button className="primary-button" onClick={start} type="button">
              Включить камеру
            </button>
            {error ? (
              <p className="capture-error" role="alert">
                {error}
              </p>
            ) : null}
          </div>
        </div>
      ) : (
        <>
          <div className="capture-vignette" />
          <div className="capture-top">
            <span className="live-pill" data-live={isLive}>
              <span className="status-dot" aria-hidden="true" />
              {stateLabel[state]}
            </span>
            {torchAvailable ? (
              <button
                aria-label={torchEnabled ? "Выключить фонарик" : "Включить фонарик"}
                className="icon-button"
                onClick={toggleTorch}
                type="button"
              >
                {torchEnabled ? "●" : "◉"}
              </button>
            ) : null}
          </div>

          <div className="capture-controls">
            {error ? (
              <div className="capture-error" role="alert">
                {error}
              </div>
            ) : null}

            <section className="capture-panel" aria-label="Параметры трансляции">
              <div className="capture-stats">
                <div className="stat">
                  <span className="stat-label">Камера</span>
                  <span className="stat-value">
                    {videoSettings.width}×{videoSettings.height}
                  </span>
                </div>
                <div className="stat">
                  <span className="stat-label">FPS</span>
                  <span className="stat-value">
                    {Math.round(stats.framesPerSecond || videoSettings.frameRate)}
                  </span>
                </div>
                <div className="stat">
                  <span className="stat-label">Поток</span>
                  <span className="stat-value">
                    {stats.bitrateMbps.toFixed(1)} Mb/s
                  </span>
                </div>
                <div className="stat">
                  <span className="stat-label">Пинг</span>
                  <span className="stat-value">
                    {stats.roundTripMs ? `${Math.round(stats.roundTripMs)} ms` : "LAN"}
                  </span>
                </div>
              </div>

              <div className="capture-actions">
                <div className="capture-selects">
                  <select
                    aria-label="Режим качества"
                    className="select"
                    disabled={started}
                    onChange={(event) =>
                      setProfileId(event.target.value as CaptureProfileId)
                    }
                    value={profileId}
                  >
                    {CAPTURE_PROFILES.map((profile) => (
                      <option key={profile.id} value={profile.id}>
                        {profile.label}
                      </option>
                    ))}
                  </select>

                  <select
                    aria-label="Камера"
                    className="select"
                    onChange={(event) => void changeCamera(event.target.value)}
                    value={selectedCamera}
                  >
                    {cameras.map((camera, index) => (
                      <option key={camera.deviceId} value={camera.deviceId}>
                        {camera.label || `Камера ${index + 1}`}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="capture-buttons">
                  <button
                    className="secondary-button"
                    onClick={stop}
                    type="button"
                  >
                    Остановить
                  </button>
                </div>
              </div>
            </section>
          </div>
        </>
      )}
    </main>
  );
}
