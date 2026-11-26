"use client";

import React, { useEffect, useRef, useState } from "react";
import { Activity, Volume2 } from "lucide-react";
import type { StudioAudioLevelsPayload, StudioAudioMonitorStatusPayload } from "@repo/common";
import type { ServerEventEnvelope } from "../../lib/useWebSocket";
import { useObsBridge } from "./obs/ObsBridgeProvider";
import { ObsConnectControl } from "./obs/ObsConnectControl";

/**
 * Read-only audio level monitor. It never changes any volume.
 *
 * - "Stream Output" is measured server-side from the actual RTMP ingest (the mixed
 *   program audio every viewer hears).
 * - Individual sources (mic, game, desktop…) only exist inside OBS; they appear when
 *   the creator links OBS, labelled with OBS's own source names.
 */

export interface AudioMonitorThresholds {
  /** Below this the signal counts as silence. */
  silenceDb: number;
  /** Below this (but above silence) the signal is "low". */
  lowDb: number;
  /** Silence must last this long before it is reported (brief pauses are normal). */
  silenceGraceMs: number;
  /** No level updates for this long = source disconnected. */
  staleAfterMs: number;
}

const DEFAULT_THRESHOLDS: AudioMonitorThresholds = {
  silenceDb: -50,
  lowDb: -30,
  silenceGraceMs: 3000,
  staleAfterMs: 2500,
};

const METER_FLOOR_DB = -60;
const RELEASE_DB_PER_SEC = 24;
const PEAK_HOLD_MS = 1500;

type RowKind = "output" | "obs";

interface RowRuntime {
  targetDb: number | null;
  displayDb: number;
  peakDb: number | null;
  peakAt: number;
  lastUpdateAt: number;
  lastSignalAt: number;
  lastAriaAt: number;
  els?: { bar: HTMLDivElement; peak: HTMLDivElement; status: HTMLSpanElement; db: HTMLSpanElement; root: HTMLDivElement };
}

function pct(db: number | null): number {
  if (db === null) return 0;
  return Math.max(0, Math.min(100, ((db - METER_FLOOR_DB) / -METER_FLOOR_DB) * 100));
}

function newRow(): RowRuntime {
  return {
    targetDb: null,
    displayDb: METER_FLOOR_DB,
    peakDb: null,
    peakAt: 0,
    lastUpdateAt: 0,
    lastSignalAt: 0,
    lastAriaAt: 0,
  };
}

interface AudioMonitorProps {
  isLive: boolean;
  streamId?: string | null;
  /** Raw realtime events from the shared studio WebSocket. */
  subscribe: (handler: (event: ServerEventEnvelope) => void) => () => void;
  initialStatus?: StudioAudioMonitorStatusPayload | null;
  thresholds?: Partial<AudioMonitorThresholds>;
}

export function AudioMonitor({ isLive, streamId, subscribe, initialStatus, thresholds }: AudioMonitorProps) {
  const t = { ...DEFAULT_THRESHOLDS, ...thresholds };
  const tRef = useRef(t);
  tRef.current = t;

  const { bridge, state: obsState } = useObsBridge();
  const [obsInputs, setObsInputs] = useState<string[]>([]);
  const [outputStatus, setOutputStatus] = useState<StudioAudioMonitorStatusPayload | null>(initialStatus ?? null);

  const rows = useRef(new Map<string, RowRuntime>());
  const outputUnavailableRef = useRef<string | null>(null);

  const row = (key: string) => {
    let r = rows.current.get(key);
    if (!r) {
      r = newRow();
      rows.current.set(key, r);
    }
    return r;
  };

  useEffect(() => {
    if (initialStatus) setOutputStatus(initialStatus);
  }, [initialStatus]);

  // Server-measured program audio.
  useEffect(() => {
    return subscribe((ev) => {
      if (ev.type === "studio.audio_levels") {
        const p = ev.payload as StudioAudioLevelsPayload;
        if (streamId && p.streamId !== streamId) return;
        const r = row("output");
        r.targetDb = p.rmsDb;
        if (p.peakDb !== null && (r.peakDb === null || p.peakDb >= r.peakDb || performance.now() - r.peakAt > PEAK_HOLD_MS)) {
          r.peakDb = p.peakDb;
          r.peakAt = performance.now();
        }
        r.lastUpdateAt = performance.now();
        if ((p.rmsDb ?? -Infinity) > tRef.current.silenceDb) r.lastSignalAt = r.lastUpdateAt;
      } else if (ev.type === "studio.audio_monitor_status") {
        setOutputStatus(ev.payload as StudioAudioMonitorStatusPayload);
      }
    });
  }, [subscribe, streamId]);

  // Per-source levels from the linked OBS.
  useEffect(() => {
    return bridge.onMeters((levels) => {
      const now = performance.now();
      for (const l of levels) {
        const r = row(`obs:${l.inputName}`);
        r.targetDb = l.magnitudeDb;
        if (l.peakDb !== null && (r.peakDb === null || l.peakDb >= r.peakDb || now - r.peakAt > PEAK_HOLD_MS)) {
          r.peakDb = l.peakDb;
          r.peakAt = now;
        }
        r.lastUpdateAt = now;
        if ((l.magnitudeDb ?? -Infinity) > tRef.current.silenceDb) r.lastSignalAt = now;
      }
      const names = levels.map((l) => l.inputName).sort();
      for (const key of Array.from(rows.current.keys())) {
        if (key.startsWith("obs:") && !names.includes(key.slice(4))) rows.current.delete(key);
      }
      setObsInputs((prev) => (prev.length === names.length && prev.every((n, i) => n === names[i]) ? prev : names));
    });
  }, [bridge]);

  useEffect(() => {
    if (obsState !== "CONNECTED") setObsInputs([]);
  }, [obsState]);

  // Why the output row can't show a level right now (null = it can).
  const outputUnavailable = !isLive
    ? "Monitoring unavailable · offline"
    : outputStatus?.state === "NO_AUDIO_TRACK"
      ? "No audio track in stream"
      : outputStatus?.state === "FAILED"
        ? "Monitoring unavailable"
        : null;
  outputUnavailableRef.current = outputUnavailable;

  // Stop and reset meters when the stream ends.
  useEffect(() => {
    if (!isLive) {
      const r = rows.current.get("output");
      if (r) Object.assign(r, newRow(), { els: r.els });
    }
  }, [isLive]);

  // Single animation loop for every meter; writes straight to the DOM.
  useEffect(() => {
    let raf = 0;
    let last = performance.now();
    const tick = (now: number) => {
      const dt = (now - last) / 1000;
      last = now;
      const th = tRef.current;
      for (const [key, r] of rows.current) {
        if (!r.els) continue;
        const unavailable = key === "output" ? outputUnavailableRef.current : null;
        const stale = r.lastUpdateAt === 0 || now - r.lastUpdateAt > th.staleAfterMs;
        const target = unavailable || stale ? METER_FLOOR_DB : r.targetDb ?? METER_FLOOR_DB;
        // Fast attack, smooth release.
        r.displayDb = target >= r.displayDb ? target : Math.max(target, r.displayDb - RELEASE_DB_PER_SEC * dt);
        if (r.peakDb !== null && now - r.peakAt > PEAK_HOLD_MS) r.peakDb = null;

        let label: string;
        let tone: string;
        if (unavailable) {
          label = unavailable;
          tone = "muted";
        } else if (r.lastUpdateAt === 0) {
          label = key === "output" ? "Waiting for audio…" : "Unavailable";
          tone = "muted";
        } else if (stale) {
          label = "Disconnected";
          tone = "warn";
        } else if ((r.targetDb ?? -Infinity) > th.lowDb) {
          label = "Signal detected";
          tone = "ok";
        } else if ((r.targetDb ?? -Infinity) > th.silenceDb) {
          label = "Low signal";
          tone = "low";
        } else if (now - r.lastSignalAt < th.silenceGraceMs && r.lastSignalAt > 0) {
          label = "Signal detected";
          tone = "ok";
        } else {
          const secs = r.lastSignalAt > 0 ? Math.round((now - r.lastSignalAt) / 1000) : null;
          label = secs !== null && secs < 600 ? `Silence · ${secs}s` : "Silence";
          tone = "warn";
        }

        const { bar, peak, status, db, root } = r.els;
        bar.style.transform = `scaleX(${pct(r.displayDb) / 100})`;
        bar.dataset.tone = tone;
        peak.style.left = `${pct(r.peakDb)}%`;
        peak.style.opacity = r.peakDb === null ? "0" : "1";
        if (status.textContent !== label) status.textContent = label;
        status.dataset.tone = tone;
        const dbText = unavailable || stale || r.targetDb === null ? "— dB" : `${Math.round(r.targetDb)} dB`;
        if (db.textContent !== dbText) db.textContent = dbText;
        if (now - r.lastAriaAt > 1000) {
          r.lastAriaAt = now;
          root.setAttribute("aria-valuenow", String(Math.round(Math.max(METER_FLOOR_DB, r.displayDb))));
          root.setAttribute("aria-valuetext", `${label}${dbText !== "— dB" ? `, ${dbText}` : ""}`);
        }
      }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, []);

  const bind = (key: string) => (root: HTMLDivElement | null) => {
    const r = row(key);
    if (!root) {
      // Called on every re-render with null first; keep the runtime state.
      r.els = undefined;
      return;
    }
    r.els = {
      root,
      bar: root.querySelector<HTMLDivElement>("[data-bar]")!,
      peak: root.querySelector<HTMLDivElement>("[data-peak]")!,
      status: root.querySelector<HTMLSpanElement>("[data-status]")!,
      db: root.querySelector<HTMLSpanElement>("[data-db]")!,
    };
  };

  const renderRow = (key: string, name: string, kind: RowKind) => (
    <div
      key={key}
      ref={bind(key)}
      role="meter"
      aria-label={`${name} audio level`}
      aria-valuemin={METER_FLOOR_DB}
      aria-valuemax={0}
      aria-valuenow={METER_FLOOR_DB}
      className="audio-row"
    >
      <div className="audio-row-head">
        <span className="audio-row-name" title={name}>
          {kind === "output" ? <Activity size={12} aria-hidden /> : <Volume2 size={12} aria-hidden />}
          {name}
        </span>
        <span data-db className="audio-row-db">— dB</span>
      </div>
      <div className="audio-meter-track">
        <div data-bar className="audio-meter-bar" data-tone="muted" />
        <div data-peak className="audio-meter-peak" />
      </div>
      <span data-status className="audio-row-status" data-tone="muted">
        —
      </span>
    </div>
  );

  return (
    <section aria-label="Audio monitor" className="studio-card" style={{ display: "flex", flexDirection: "column", gap: "0.6rem", height: "100%" }}>
      <header style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
        <h3 className="studio-card-title">
          <Volume2 size={14} aria-hidden /> AUDIO MONITOR
        </h3>
        <span style={{ fontSize: "0.65rem", color: "var(--label-secondary)" }}>Read-only</span>
      </header>

      <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
        {renderRow("output", "Stream Output (mixed)", "output")}
        {obsInputs.map((name) => renderRow(`obs:${name}`, name, "obs"))}
      </div>

      <div style={{ marginTop: "auto", display: "flex", flexDirection: "column", gap: 4 }}>
        {obsState === "CONNECTED" && obsInputs.length === 0 && (
          <p style={{ fontSize: "0.66rem", color: "var(--label-secondary)", margin: 0 }}>OBS linked. No active audio sources reported.</p>
        )}
        {obsState !== "CONNECTED" && (
          <p style={{ fontSize: "0.66rem", color: "var(--label-secondary)", margin: 0 }}>
            Stream Output is measured from the received broadcast. The RTMP feed is already mixed, so individual sources need OBS.
          </p>
        )}
        <ObsConnectControl purpose="Linking OBS shows each audio source (mic, game, desktop) as OBS reports it." />
      </div>
    </section>
  );
}
