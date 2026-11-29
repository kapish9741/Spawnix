"use client";

import React, { useState, useEffect } from "react";
import { useParams } from "next/navigation";
import { Navbar } from "../../../components/Navbar";
import { AuthTester } from "../../../components/AuthTester";
import { api, LOCAL_STORAGE_TOKEN, LOCAL_STORAGE_USER } from "../../../lib/api";

export default function ProfilePage() {
  const params = useParams();
  const username = params?.username as string;
  const [user, setUser] = useState<any | null>(null);
  const [token, setToken] = useState<string | null>(null);

  useEffect(() => {
    try {
      const savedToken = localStorage.getItem(LOCAL_STORAGE_TOKEN);
      const savedUser = localStorage.getItem(LOCAL_STORAGE_USER);
      if (savedToken) setToken(savedToken);
      if (savedUser) setUser(JSON.parse(savedUser));
    } catch {}
  }, [username]);

  return (
    <div style={{ minHeight: "100vh", background: "transparent", color: "var(--label)", display: "flex", flexDirection: "column" }}>
      <Navbar user={user} />

      <main style={{ position: "relative", zIndex: 10, maxWidth: "1280px", margin: "0 auto", padding: "1.5rem 1.25rem", width: "100%" }}>
        <AuthTester
          user={user}
          token={token}
          onLoginSuccess={(u, t) => {
            setUser(u);
            setToken(t);
          }}
          onLogout={() => {
            setUser(null);
            setToken(null);
          }}
        />
      </main>
    </div>
  );
}
