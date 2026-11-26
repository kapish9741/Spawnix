"use client";

import React, { useEffect, useState } from "react";
import { ExternalLink, RefreshCw, Share2 } from "lucide-react";
import {
  DESTINATION_PLATFORM_INFO,
  type DestinationPlatform,
  type DestinationState,
  type DestinationStatusPayload,
  type StreamDestinationDto,
} from "@repo/common";
import { api } from "../../lib/api";
import type { ServerEventEnvelope } from "../../lib/useWebSocket";

const STATE_LABEL: Record<DestinationState, string> = {
  NOT_CONFIGURED: "Not connected",
  DISABLED: "Off",
  READY: "Ready",
  CONNECTING: "Connecting",
  LIVE: "Live",
  RECONNECTING: "Reconnecting",
  FAILED: "Failed",
  STOPPED: "Stopped",
};

const STATE_TONE: Record<DestinationState, string> = {
  NOT_CONFIGURED: "muted",
  DISABLED: "muted",
  READY: "ok",
  CONNECTING: "low",
  LIVE: "live",
  RECONNECTING: "warn",
  FAILED: "error",
  STOPPED: "muted",
};

const MONOGRAM: Record<DestinationPlatform, string> = { YOUTUBE: "YT", TWITCH: "TW", KICK: "K" };

interface PlatformSyncProps {
  token: string | null;
  isLive: boolean;
  initial: StreamDestinationDto[] | null;
  subscribe: (handler: (event: ServerEventEnvelope) => void) => () => void;
}

