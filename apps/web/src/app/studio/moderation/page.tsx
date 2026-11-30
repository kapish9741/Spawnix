"use client";

import React, { useCallback, useEffect, useState } from "react";
import { Shield, UserPlus, X, Ban, Clock, RefreshCw } from "lucide-react";
import type { ModerationStateDto } from "@repo/common";
import { CreatorManagementShell } from "../../../components/studio/CreatorManagementShell";
import { api } from "../../../lib/api";

const ACTION_LABELS: Record<string, string> = {
  BAN: "banned",
  TIMEOUT: "timed out",
  UNBAN: "lifted the restriction on",
  DELETE_MESSAGE: "deleted a message from",
  ADD_MODERATOR: "made a moderator:",
  REMOVE_MODERATOR: "removed moderator",
};

function formatRemaining(expiresAt: string | null): string {
  if (!expiresAt) return "Permanent";
  const ms = new Date(expiresAt).getTime() - Date.now();
  if (ms <= 0) return "Expiring";
  const mins = Math.ceil(ms / 60000);
  return mins >= 60 ? `${Math.ceil(mins / 60)}h left` : `${mins}m left`;
}

function Avatar({ name, url }: { name: string; url: string | null }) {
  return (
    <span
      aria-hidden
      style={{
        width: 30,
        height: 30,
        borderRadius: "50%",
        flexShrink: 0,
        display: "inline-flex",
        alignItems: "center",
        justifyContent: "center",
        fontSize: "0.75rem",
        fontWeight: 700,
        background: url ? `center / cover no-repeat url(${JSON.stringify(url)})` : "var(--fill)",
      }}
    >
      {url ? null : name.slice(0, 1).toUpperCase()}
    </span>
  );
}

