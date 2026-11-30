"use client";

import React, { useState, useEffect } from "react";
import { useRouter } from "next/navigation";
import { Navbar } from "../../../components/Navbar";
import { CreatorStudio } from "../../../components/studio/CreatorStudio";
import {
  api,
  LOCAL_STORAGE_TOKEN,
  LOCAL_STORAGE_USER,
  clearStoredSession,
} from "../../../lib/api";

export default function LiveStudioPage() {
  const router = useRouter();
  const [user, setUser] = useState<any | null>(null);
  const [token, setToken] = useState<string | null>(null);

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

  const handleSignOut = () => {
    clearStoredSession();
    setToken(null);
    setUser(null);
  };

  return (
    <div style={{ minHeight: "100vh", background: "transparent", display: "flex", flexDirection: "column" }}>
      <Navbar
        user={user}
        activeContext="STUDIO"
        onSignOut={handleSignOut}
      />
      <div style={{ flex: 1 }}>
        <CreatorStudio
          user={user}
          token={token}
          onBackToDashboard={() => router.push("/studio")}
        />
      </div>
    </div>
  );
}
