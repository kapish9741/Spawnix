"use client";

import React, { useState, useEffect } from "react";
import { Navbar } from "../../components/Navbar";
import { LeaderboardView } from "../../components/leaderboard/LeaderboardView";
import {
  api,
  LOCAL_STORAGE_TOKEN,
  LOCAL_STORAGE_USER,
} from "../../lib/api";
import { useSpawniXWebSocket } from "../../lib/useWebSocket";

export default function LeaderboardPage() {
  const [user, setUser] = useState<any | null>(null);
  const [token, setToken] = useState<string | null>(null);

  const ws = useSpawniXWebSocket(token, "");

  useEffect(() => {
    try {
      const savedToken = localStorage.getItem(LOCAL_STORAGE_TOKEN);
      const savedUser = localStorage.getItem(LOCAL_STORAGE_USER);
      if (savedToken) setToken(savedToken);
      if (savedUser) setUser(JSON.parse(savedUser));

      if (savedToken) {
        api.auth.me(savedToken).then((res) => {
          if (res.success && res.data) {
            setUser(res.data);
            try {
              localStorage.setItem(LOCAL_STORAGE_USER, JSON.stringify(res.data));
            } catch {}
          }
        });
      }
    } catch {}
  }, []);

  return (
    <div style={{ minHeight: "100vh", background: "transparent", color: "var(--label)", display: "flex", flexDirection: "column" }}>
      <Navbar user={user} />
      <main style={{ position: "relative", zIndex: 10, flex: 1, maxWidth: "1400px", margin: "0 auto", padding: "1.5rem 1.25rem", width: "100%" }}>
        <LeaderboardView realtimeTop3={ws.top3Leaderboard} />
      </main>
    </div>
  );
}
