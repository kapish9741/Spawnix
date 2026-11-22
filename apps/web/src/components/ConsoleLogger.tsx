"use client";

import React, { useState, useEffect } from "react";
import { NetworkLogItem, subscribeNetworkLogs, api } from "../lib/api";

interface ConsoleLoggerProps {
  token: string | null;
}

export function ConsoleLogger({ token }: ConsoleLoggerProps) {
  const [logs, setLogs] = useState<NetworkLogItem[]>([]);
  const [selectedLog, setSelectedLog] = useState<NetworkLogItem | null>(null);

  useEffect(() => {
    const unsubscribe = subscribeNetworkLogs((newLog) => {
      setLogs((prev) => [newLog, ...prev.slice(0, 99)]);
    });
    return unsubscribe;
  }, []);

  const triggerProbe = async (name: string, fn: () => Promise<any>) => {
    await fn();
  };

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: "1.5rem" }}>
      {/* Quick API Probing Controls */}
      <div className="card">
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "1rem", flexWrap: "wrap", gap: "0.5rem" }}>
          <div>
            <h3 style={{ fontSize: "1.1rem", fontWeight: 700, color: "var(--label)" }}>Quick API Probes</h3>
            <p style={{ color: "var(--text-secondary)", fontSize: "0.85rem" }}>
              Send test requests directly to the Express backend and monitor the network audit trace below.
            </p>
          </div>

          <button onClick={() => setLogs([])} className="btn btn-secondary btn-sm">
            Clear Logs
          </button>
        </div>

        <div style={{ display: "flex", gap: "0.5rem", flexWrap: "wrap" }}>
          <button
            onClick={() => triggerProbe("Health", () => api.health.checkHealth())}
            className="btn btn-secondary btn-sm"
          >
            GET /api/health
          </button>
          <button
            onClick={() => triggerProbe("Liveness", () => api.health.checkLiveness())}
            className="btn btn-secondary btn-sm"
          >
            GET /health/live
          </button>
          <button
            onClick={() => triggerProbe("Readiness", () => api.health.checkReadiness())}
            className="btn btn-secondary btn-sm"
          >
            GET /health/ready
          </button>
          <button
            onClick={() => triggerProbe("Users", () => api.users.list(5))}
            className="btn btn-secondary btn-sm"
          >
            GET /api/v1/users
          </button>
          <button
            onClick={() => token && triggerProbe("Auth Me", () => api.auth.me(token))}
            disabled={!token}
            className="btn btn-secondary btn-sm"
          >
            GET /api/v1/auth/me
          </button>
        </div>
      </div>

      {/* Audit Log Table & Inspector */}
      <div style={{ display: "grid", gridTemplateColumns: selectedLog ? "1fr 1fr" : "1fr", gap: "1.5rem" }}>
        {/* Log Stream */}
        <div className="card" style={{ padding: "1rem" }}>
          <h4 style={{ fontSize: "0.95rem", fontWeight: 700, marginBottom: "0.75rem", color: "var(--label)" }}>
            Network Event Stream ({logs.length})
          </h4>

          <div
            style={{
              display: "flex",
              flexDirection: "column",
              gap: "0.35rem",
              maxHeight: "520px",
              overflowY: "auto",
            }}
          >
            {logs.length === 0 ? (
              <p style={{ color: "var(--text-muted)", fontSize: "0.85rem", textAlign: "center", padding: "2rem" }}>
                No network requests logged yet. Trigger an action or probe above.
              </p>
            ) : (
              logs.map((log) => {
                const isSelected = selectedLog?.id === log.id;
                const isError = log.status === "ERR" || (typeof log.status === "number" && log.status >= 400);

                return (
                  <div
                    key={log.id}
                    onClick={() => setSelectedLog(log)}
                    style={{
                      display: "flex",
                      alignItems: "center",
                      gap: "0.75rem",
                      padding: "0.5rem 0.75rem",
                      background: isSelected
                        ? "rgba(224, 122, 95, 0.15)"
                        : "var(--bg-subtle)",
                      border: isSelected
                        ? "1px solid var(--accent-peach)"
                        : "1px solid var(--border-subtle)",
                      borderRadius: "var(--radius-sm)",
                      cursor: "pointer",
                      fontSize: "0.8rem",
                    }}
                  >
                    <span
                      style={{
                        fontWeight: 700,
                        padding: "0.15rem 0.4rem",
                        borderRadius: "var(--radius-xs)",
                        background: log.method === "POST" ? "#4338ca" : log.method === "PATCH" ? "var(--tint)" : "#0284c7",
                        color: "#fff",
                        fontSize: "0.7rem",
                      }}
                    >
                      {log.method}
                    </span>

                    <span style={{ fontFamily: "var(--font-mono)", flex: 1, overflow: "hidden", textOverflow: "ellipsis" }}>
                      {log.url}
                    </span>

                    <span
                      style={{
                        fontWeight: 700,
                        color: isError ? "#f87171" : "#4ade80",
                        fontFamily: "var(--font-mono)",
                      }}
                    >
                      {log.status}
                    </span>

                    <span style={{ color: "var(--text-muted)", fontSize: "0.75rem", width: "50px", textAlign: "right" }}>
                      {log.durationMs}ms
                    </span>
                  </div>
                );
              })
            )}
          </div>
        </div>

        {/* Selected Log Details */}
        {selectedLog && (
          <div className="card" style={{ padding: "1rem" }}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "0.75rem" }}>
              <h4 style={{ fontSize: "0.95rem", fontWeight: 700, color: "var(--label)" }}>
                Request Details
              </h4>
              <button onClick={() => setSelectedLog(null)} className="btn btn-secondary btn-sm" style={{ padding: "0.2rem 0.4rem" }}>
                ✕
              </button>
            </div>

            <div style={{ display: "flex", flexDirection: "column", gap: "0.75rem", fontSize: "0.8rem" }}>
              <div>
                <span style={{ color: "var(--text-muted)" }}>URL: </span>
                <code style={{ color: "var(--label)" }}>{selectedLog.method} {selectedLog.url}</code>
              </div>
              <div>
                <span style={{ color: "var(--text-muted)" }}>Timestamp: </span>
                <span>{selectedLog.timestamp}</span>
              </div>
              <div>
                <span style={{ color: "var(--text-muted)" }}>Duration: </span>
                <span>{selectedLog.durationMs}ms</span>
              </div>

              {Boolean(selectedLog.requestBody) && (
                <div>
                  <span style={{ color: "var(--text-muted)", display: "block", marginBottom: "0.25rem" }}>Request Payload:</span>
                  <pre
                    style={{
                      background: "var(--bg-input)",
                      padding: "0.75rem",
                      borderRadius: "var(--radius-sm)",
                      fontSize: "0.75rem",
                      maxHeight: "150px",
                      overflowY: "auto",
                      color: "#93c5fd",
                    }}
                  >
                    {JSON.stringify(selectedLog.requestBody, null, 2)}
                  </pre>
                </div>
              )}

              <div>
                <span style={{ color: "var(--text-muted)", display: "block", marginBottom: "0.25rem" }}>Response / Error:</span>
                <pre
                  style={{
                    background: "var(--bg-input)",
                    padding: "0.75rem",
                    borderRadius: "var(--radius-sm)",
                    fontSize: "0.75rem",
                    maxHeight: "220px",
                    overflowY: "auto",
                    color: selectedLog.error ? "#f87171" : "#4ade80",
                  }}
                >
                  {selectedLog.error
                    ? selectedLog.error
                    : JSON.stringify(selectedLog.responseBody, null, 2)}
                </pre>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
