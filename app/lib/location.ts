"use client";

import { useSyncExternalStore } from "react";

function subscribeToHash(callback: () => void): () => void {
  window.addEventListener("hashchange", callback);
  return () => window.removeEventListener("hashchange", callback);
}

function subscribeToHistory(callback: () => void): () => void {
  window.addEventListener("popstate", callback);
  return () => window.removeEventListener("popstate", callback);
}

export function useBrowserHash(): string | null {
  return useSyncExternalStore(
    subscribeToHash,
    () => window.location.hash,
    () => null,
  );
}

export function useBrowserSearch(): string | null {
  return useSyncExternalStore(
    subscribeToHistory,
    () => window.location.search,
    () => null,
  );
}
