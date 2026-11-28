"use client";

import React, { createContext, useContext, useEffect, useMemo, useState } from "react";
import { DEFAULT_OBS_URL, ObsBridge, type ObsBridgeState } from "../../../lib/obsBridge";

interface ObsBridgeContextValue {
  bridge: ObsBridge;
  state: ObsBridgeState;
  error: string | null;
  url: string;
  connect: (url: string, password: string) => void;
  disconnect: () => void;
}

const ObsBridgeContext = createContext<ObsBridgeContextValue | null>(null);
const URL_STORAGE_KEY = "spawnix_obs_ws_url";

/** One OBS connection shared by every Live Studio panel. Only the URL is remembered, never the password. */
export function ObsBridgeProvider({ children }: { children: React.ReactNode }) {
  const bridge = useMemo(() => new ObsBridge(), []);
  const [state, setState] = useState<ObsBridgeState>(bridge.state);
  const [url, setUrl] = useState(DEFAULT_OBS_URL);

  useEffect(() => {
    try {
      const saved = localStorage.getItem(URL_STORAGE_KEY);
      if (saved) setUrl(saved);
    } catch {}
    const off = bridge.onState(setState);
    return () => {
      off();
      bridge.disconnect();
    };
  }, [bridge]);

  const value = useMemo<ObsBridgeContextValue>(
    () => ({
      bridge,
      state,
      error: bridge.error,
      url,
      connect: (nextUrl, password) => {
        setUrl(nextUrl);
        try {
          localStorage.setItem(URL_STORAGE_KEY, nextUrl);
        } catch {}
        bridge.connect(nextUrl, password);
      },
      disconnect: () => bridge.disconnect(),
    }),
    [bridge, state, url]
  );

  return <ObsBridgeContext.Provider value={value}>{children}</ObsBridgeContext.Provider>;
}

export function useObsBridge(): ObsBridgeContextValue {
  const ctx = useContext(ObsBridgeContext);
  if (!ctx) throw new Error("useObsBridge must be used inside ObsBridgeProvider");
  return ctx;
}
