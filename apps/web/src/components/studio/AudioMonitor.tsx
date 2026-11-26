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

