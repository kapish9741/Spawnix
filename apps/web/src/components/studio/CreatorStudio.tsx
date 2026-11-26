"use client";

import React, { useState, useEffect, useCallback } from "react";
import { channelRoomId, formatSuperChatAmount, studioRoomId } from "@repo/common";
import { useRouter } from "next/navigation";
import { StudioHeader } from "./StudioHeader";
import { StreamPreview } from "./StreamPreview";
import { UnifiedChat } from "./UnifiedChat";
import { PlatformSync } from "./PlatformSync";
import { EffectsPanel } from "./EffectsPanel";
import { ObsBridgeProvider } from "./obs/ObsBridgeProvider";
import { AlertPanel, StudioAlert } from "./AlertPanel";
import { VideoProcessing } from "./VideoProcessing";
import { AudioMonitor } from "./AudioMonitor";
import { QuickActions } from "./QuickActions";
import { StreamInfo } from "./StreamInfo";
import { OBSSetup } from "./OBSSetup";
import { api, type StudioStateDto } from "../../lib/api";
import type { StreamConfigStatus } from "../../lib/streamKey";
import { useSpawniXWebSocket } from "../../lib/useWebSocket";
import {
  Radio,
  Play,
  Settings,
  Flame,
  Clock,
  Eye,
  Key,
  Copy,
  Check,
  Sparkles,
  Layers,
  ArrowRight,
  Shield,
  Activity,
} from "lucide-react";

