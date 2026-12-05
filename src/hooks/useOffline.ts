"use client";

import { useCallback, useEffect, useState, useSyncExternalStore } from "react";

export interface UseOfflineResult {
  isOffline: boolean;
  isOnline: boolean;
  lastChangedAt: number | null;
  checkConnectivity: () => Promise<boolean>;
}

function subscribeOnlineStatus(callback: () => void): () => void {
  if (typeof window === "undefined") {
    return () => {};
  }

  window.addEventListener("online", callback);
  window.addEventListener("offline", callback);

  return () => {
    window.removeEventListener("online", callback);
    window.removeEventListener("offline", callback);
  };
}

function getOnlineSnapshot(): boolean {
  if (typeof navigator === "undefined") {
    return true;
  }
  return navigator.onLine;
}

function getServerOnlineSnapshot(): boolean {
  return true;
}

export function useOffline(): UseOfflineResult {
  const navigatorOnline = useSyncExternalStore(
    subscribeOnlineStatus,
    getOnlineSnapshot,
    getServerOnlineSnapshot,
  );
  const [probeOffline, setProbeOffline] = useState<boolean | null>(null);
  const [lastChangedAt, setLastChangedAt] = useState<number | null>(null);

  useEffect(() => {
    if (typeof window === "undefined") {
      return;
    }

    const handleStatusChange = () => {
      setProbeOffline(null);
      setLastChangedAt(Date.now());
    };

    window.addEventListener("online", handleStatusChange);
    window.addEventListener("offline", handleStatusChange);

    return () => {
      window.removeEventListener("online", handleStatusChange);
      window.removeEventListener("offline", handleStatusChange);
    };
  }, []);

  const checkConnectivity = useCallback(async (): Promise<boolean> => {
    if (typeof navigator !== "undefined" && !navigator.onLine) {
      setProbeOffline(true);
      setLastChangedAt(Date.now());
      return false;
    }

    try {
      const res = await fetch("/api/health", {
        method: "GET",
        cache: "no-store",
      });
      const online = res.ok;
      setProbeOffline(!online);
      setLastChangedAt(Date.now());
      return online;
    } catch {
      setProbeOffline(true);
      setLastChangedAt(Date.now());
      return false;
    }
  }, []);

  const isOffline = !navigatorOnline || probeOffline === true;

  return {
    isOffline,
    isOnline: !isOffline,
    lastChangedAt,
    checkConnectivity,
  };
}
