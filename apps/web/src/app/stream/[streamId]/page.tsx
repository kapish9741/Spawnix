"use client";

import React, { useState, useEffect } from "react";
import { useParams } from "next/navigation";
import { Navbar } from "../../../components/Navbar";
import { LiveVideoPlayer } from "../../../components/LiveVideoPlayer";
import { LiveChatTester } from "../../../components/LiveChatTester";
import { api, LOCAL_STORAGE_TOKEN, LOCAL_STORAGE_USER } from "../../../lib/api";

export default function StreamWatchPage() {
  const params = useParams();
  const streamId = params?.streamId as string;
  const [user, setUser] = useState<any | null>(null);
  const [token, setToken] = useState<string | null>(null);
  const [publicStatus, setPublicStatus] = useState<any | null>(null);

  useEffect(() => {
    try {
      const savedToken = localStorage.getItem(LOCAL_STORAGE_TOKEN);
      const savedUser = localStorage.getItem(LOCAL_STORAGE_USER);
      if (savedToken) setToken(savedToken);
      if (savedUser) setUser(JSON.parse(savedUser));
    } catch {}

    api.stream.getPublicStatus().then((res) => {
      if (res.success && res.data) {
        setPublicStatus(res.data);
      }
    });
  }, [streamId]);

  return (
    <div style={{ minHeight: "100vh", background: "transparent", color: "var(--label)", display: "flex", flexDirection: "column" }}>
      <Navbar user={user} />

      <main style={{ position: "relative", zIndex: 10, maxWidth: "1680px", margin: "0 auto", padding: "1.25rem", width: "100%" }}>
        <LiveChatTester user={user} token={token} />
      </main>
    </div>
  );
}
