"use client";

import React, { useState, useEffect } from "react";
import { useParams } from "next/navigation";
import { Navbar } from "../../../components/Navbar";
import { WatchPartyView } from "../../../components/WatchPartyView";
import { api, LOCAL_STORAGE_TOKEN, LOCAL_STORAGE_USER } from "../../../lib/api";
import { useSpawniXWebSocket } from "../../../lib/useWebSocket";

export default function WatchPartyRoomPage() {
  const params = useParams();
  const partyId = params?.partyId as string;
  const [user, setUser] = useState<any | null>(null);
  const [token, setToken] = useState<string | null>(null);

  const ws = useSpawniXWebSocket(token, partyId ? `party:${partyId}` : "");

  useEffect(() => {
    try {
      const savedToken = localStorage.getItem(LOCAL_STORAGE_TOKEN);
      const savedUser = localStorage.getItem(LOCAL_STORAGE_USER);
      if (savedToken) setToken(savedToken);
      if (savedUser) setUser(JSON.parse(savedUser));
    } catch {}
  }, [partyId]);

  return (
    <div style={{ minHeight: "100vh", background: "transparent", color: "var(--label)", display: "flex", flexDirection: "column" }}>
      <Navbar user={user} />

      <main style={{ position: "relative", zIndex: 10, maxWidth: "1680px", margin: "0 auto", padding: "1.25rem", width: "100%" }}>
        <WatchPartyView user={user} token={token} ws={ws} onSignIn={() => {}} />
      </main>
    </div>
  );
}
