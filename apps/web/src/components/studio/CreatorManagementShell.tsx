"use client";

import React, { useState, useEffect } from "react";
import type { StreamConfigStatus } from "../../lib/streamKey";
import { Navbar } from "../Navbar";
import { CreatorSidebar } from "./CreatorSidebar";
import { OBSSetup } from "./OBSSetup";
import {
  api,
  LOCAL_STORAGE_TOKEN,
  LOCAL_STORAGE_USER,
  clearStoredSession,
} from "../../lib/api";

interface CreatorManagementShellProps {
  children: (props: { user: any; token: string | null }) => React.ReactNode;
}

export function CreatorManagementShell({ children }: CreatorManagementShellProps) {
  const [user, setUser] = useState<any | null>(null);
  const [token, setToken] = useState<string | null>(null);
  const [showObsSetup, setShowObsSetup] = useState(false);
  const [streamConfig, setStreamConfig] = useState<{
    serverUrl: string;
    streamKey: string;
  } | null>(null);
  const [configStatus, setConfigStatus] = useState<StreamConfigStatus>("loading");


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

        loadConfig(savedToken);
      }
    } catch {}
  }, []);

  function loadConfig(t: string) {
    setConfigStatus("loading");
    api.stream.getConfig(t).then((res) => {
      if (res.success && res.data) {
        setStreamConfig(res.data);
        setConfigStatus("ready");
      } else {
        setConfigStatus("error");
      }
    });
  }

  const handleSignOut = () => {
    clearStoredSession();
    setToken(null);
    setUser(null);
  };

  return (
    <div
      style={{
        minHeight: "100vh",
        background: "transparent",
        display: "flex",
        flexDirection: "column",
        color: "var(--label)",
      }}
    >
      <Navbar user={user} activeContext="STUDIO" onSignOut={handleSignOut} />

      <div
        style={{
          display: "flex",
          flex: 1,
          width: "100%",
          position: "relative",
        }}
      >
        <CreatorSidebar
          user={user}
          onOpenSettings={() => setShowObsSetup(true)}
        />

        <main
          style={{
            flex: 1,
            minWidth: 0,
            padding: "1.75rem 2rem",
            maxWidth: "1440px",
            margin: "0 auto",
            width: "100%",
          }}
          className="creator-management-main"
        >
          {children({ user, token })}
        </main>
      </div>

      {showObsSetup && (
        <OBSSetup
          serverUrl={streamConfig?.serverUrl ?? null}
          streamKey={streamConfig?.streamKey ?? null}
          status={configStatus}
          onRetry={() => token && loadConfig(token)}
          onClose={() => setShowObsSetup(false)}
        />
      )}

      <style jsx global>{`
        @media (max-width: 768px) {
          .creator-management-main {
            padding: 1rem !important;
          }
        }
      `}</style>
    </div>
  );
}
