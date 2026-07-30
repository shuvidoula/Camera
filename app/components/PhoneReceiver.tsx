"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useBrowserHash, useBrowserSearch } from "../lib/location";
import { parsePairingHash } from "../lib/pairing";
import { ReceiverSession, type LinkState } from "../lib/rtc";

export function PhoneReceiver() {
  const videoRef = useRef<HTMLVideoElement>(null);
  const browserHash = useBrowserHash();
  const browserSearch = useBrowserSearch();
  const config = useMemo(
    () => (browserHash === null ? undefined : parsePairingHash(browserHash)),
    [browserHash],
  );
  const [state, setState] = useState<LinkState>("connecting");
  const [error, setError] = useState("");
  const debug =
    browserSearch !== null &&
    new URLSearchParams(browserSearch).get("debug") === "1";

  useEffect(() => {
    if (!config) {
      return;
    }

    const session = new ReceiverSession(
      config,
      (stream) => {
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          void videoRef.current.play().catch(() => undefined);
        }
      },
      {
        onState: setState,
        onError: setError,
      },
    );
    void session.connect();
    return () => session.close();
  }, [config]);

  const effectiveState: LinkState = config === null ? "failed" : state;
  const effectiveError =
    config === null ? "Нет действительного кода подключения." : error;

  const labels: Record<LinkState, string> = {
    connecting: "Подключаемся к комнате…",
    waiting: "Ждём камеру телефона…",
    live: "Видеопоток получен",
    disconnected: "Соединение закрыто",
    failed: effectiveError || "Ошибка подключения",
  };

  return (
    <main className="receiver-shell">
      <video
        aria-label="Видеопоток телефона"
        autoPlay
        className="receiver-video"
        muted
        playsInline
        ref={videoRef}
      />
      <div className="receiver-overlay" data-hidden={effectiveState === "live"}>
        <div className="receiver-waiting">
          <span className="receiver-spinner" aria-hidden="true" />
          <span>{labels[effectiveState]}</span>
        </div>
      </div>
      {debug ? (
        <div className="receiver-debug">
          ShuviDoulaCamera / {effectiveState.toUpperCase()}
          {effectiveError ? ` / ${effectiveError}` : ""}
        </div>
      ) : null}
    </main>
  );
}
