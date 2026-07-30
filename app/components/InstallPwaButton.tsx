"use client";

import { useEffect, useState } from "react";

interface BeforeInstallPromptEvent extends Event {
  prompt(): Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
}

export function InstallPwaButton({
  fallbackTargetId = "install-phone",
}: {
  fallbackTargetId?: string;
}) {
  const [installPrompt, setInstallPrompt] =
    useState<BeforeInstallPromptEvent | null>(null);
  const [installed, setInstalled] = useState(false);
  const [showManualInstructions, setShowManualInstructions] = useState(false);

  useEffect(() => {
    const onPrompt = (event: Event) => {
      event.preventDefault();
      setInstallPrompt(event as BeforeInstallPromptEvent);
    };
    const onInstalled = () => {
      setInstalled(true);
      setInstallPrompt(null);
    };

    window.addEventListener("beforeinstallprompt", onPrompt);
    window.addEventListener("appinstalled", onInstalled);
    return () => {
      window.removeEventListener("beforeinstallprompt", onPrompt);
      window.removeEventListener("appinstalled", onInstalled);
    };
  }, []);

  async function install() {
    const standalone =
      window.matchMedia("(display-mode: standalone)").matches ||
      ("standalone" in navigator &&
        Boolean((navigator as Navigator & { standalone?: boolean }).standalone));
    if (installed || standalone) {
      setInstalled(true);
      return;
    }
    if (!installPrompt) {
      setShowManualInstructions(true);
      document.getElementById(fallbackTargetId)?.scrollIntoView({
        behavior: "smooth",
        block: "start",
      });
      return;
    }

    await installPrompt.prompt();
    const choice = await installPrompt.userChoice;
    if (choice.outcome === "accepted") {
      setInstalled(true);
      setInstallPrompt(null);
    }
  }

  return (
    <div className="pwa-install-control">
      <button
        className="secondary-button button-auto"
        disabled={installed}
        onClick={() => void install()}
        type="button"
      >
        {installed
          ? "PWA уже установлена"
          : showManualInstructions
            ? "Откройте меню браузера"
            : "Установить PWA на телефон"}
      </button>
      {showManualInstructions ? (
        <span className="pwa-install-hint" role="status">
          iPhone: Safari → Поделиться → На экран «Домой». Android: меню Chrome
          → Установить приложение.
        </span>
      ) : null}
    </div>
  );
}
