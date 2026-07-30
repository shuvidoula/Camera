"use client";

import { useEffect } from "react";

export function PwaBoot() {
  useEffect(() => {
    if (!("serviceWorker" in navigator) || process.env.NODE_ENV !== "production") {
      return;
    }

    const basePath = process.env.NEXT_PUBLIC_BASE_PATH ?? "";
    navigator.serviceWorker
      .register(`${basePath}/sw.js`, { scope: `${basePath || ""}/` })
      .catch(() => {
        // The app remains usable online if service-worker registration is blocked.
      });
  }, []);

  return null;
}
