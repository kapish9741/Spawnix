"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Bell, Radio, Sparkles, Trophy, UserPlus, type LucideIcon } from "lucide-react";
import type { NotificationDto } from "@repo/common";
import { api, LOCAL_STORAGE_TOKEN } from "../lib/api";

const POLL_MS = 30_000;

const ICONS: Record<string, LucideIcon> = {
  STREAM_LIVE: Radio,
  SUPER_CHAT_RECEIVED: Sparkles,
  PREDICTION_RESOLVED: Trophy,
  NEW_FOLLOWER: UserPlus,
};

function readToken(): string | null {
  try {
    return localStorage.getItem(LOCAL_STORAGE_TOKEN);
  } catch {
    return null;
  }
}

function timeAgo(iso: string): string {
  const s = Math.max(0, Math.round((Date.now() - new Date(iso).getTime()) / 1000));
  if (s < 60) return "now";
  if (s < 3600) return `${Math.floor(s / 60)}m`;
  if (s < 86400) return `${Math.floor(s / 3600)}h`;
  return `${Math.floor(s / 86400)}d`;
}

export function NotificationsMenu() {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [items, setItems] = useState<NotificationDto[]>([]);
  const [unread, setUnread] = useState(0);
  const [nextCursor, setNextCursor] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);

  const refreshCount = useCallback(async () => {
    const token = readToken();
    if (!token) return;
    const res = await api.notifications.unreadCount(token);
    if (res.success && res.data) setUnread(res.data.unreadCount);
  }, []);

  const loadPage = useCallback(async (cursor?: string | null) => {
    const token = readToken();
    if (!token) return;
    setLoading(true);
    const res = await api.notifications.list(token, cursor);
    setLoading(false);
    if (res.success && res.data) {
      const page = res.data;
      setItems((prev) => (cursor ? [...prev, ...page.items] : page.items));
      setNextCursor(page.nextCursor);
      setUnread(page.unreadCount);
    }
  }, []);

  // Poll while the tab is visible; refresh immediately when it regains focus.
  useEffect(() => {
    void refreshCount();
    const timer = setInterval(() => {
      if (document.visibilityState === "visible") void refreshCount();
    }, POLL_MS);
    window.addEventListener("focus", refreshCount);
    return () => {
      clearInterval(timer);
      window.removeEventListener("focus", refreshCount);
    };
  }, [refreshCount]);

  useEffect(() => {
    if (open) void loadPage();
  }, [open, loadPage]);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      if (rootRef.current && !rootRef.current.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    document.addEventListener("mousedown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  const markAllRead = async () => {
    const res = await api.notifications.markRead(readToken());
    if (res.success && res.data) {
      setUnread(res.data.unreadCount);
      setItems((prev) => prev.map((n) => ({ ...n, read: true })));
    }
  };

  const openItem = async (n: NotificationDto) => {
    if (!n.read) {
      setItems((prev) => prev.map((x) => (x.id === n.id ? { ...x, read: true } : x)));
      setUnread((u) => Math.max(0, u - 1));
      void api.notifications.markRead(readToken(), [n.id]);
    }
    if (n.href) {
      setOpen(false);
      router.push(n.href);
    }
  };

  return (
    <div style={{ position: "relative" }} ref={rootRef}>
      <button
        onClick={() => setOpen((v) => !v)}
        className="btn-icon"
        aria-label={unread > 0 ? `Notifications, ${unread} unread` : "Notifications"}
        aria-haspopup="dialog"
        aria-expanded={open}
        style={{ position: "relative" }}
      >
        <Bell size={16} aria-hidden />
        {unread > 0 && (
          <span aria-hidden className="notif-count">
            {unread > 99 ? "99+" : unread}
          </span>
        )}
      </button>

      {open && (
        <div className="lg-glass notif-panel" role="dialog" aria-label="Notifications">
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", padding: "0.25rem 0.35rem 0.5rem" }}>
            <span style={{ fontSize: "0.95rem", fontWeight: 700 }}>Notifications</span>
            {unread > 0 && (
              <button type="button" className="btn btn-sm btn-secondary" onClick={() => void markAllRead()}>
                Mark all read
              </button>
            )}
          </div>

          <ul style={{ listStyle: "none", display: "flex", flexDirection: "column", gap: 2, maxHeight: 420, overflowY: "auto" }}>
            {items.length === 0 && !loading && (
              <li style={{ padding: "1.5rem 0.5rem", textAlign: "center", color: "var(--label-tertiary)", fontSize: "0.85rem" }}>
                You&apos;re all caught up.
              </li>
            )}
            {items.map((n) => {
              const Icon = ICONS[n.type] ?? Bell;
              return (
                <li key={n.id}>
                  <button type="button" className="notif-item" data-unread={!n.read} onClick={() => void openItem(n)}>
                    <span className="notif-icon" aria-hidden>
                      <Icon size={15} />
                    </span>
                    <span style={{ flex: 1, minWidth: 0 }}>
                      <span style={{ display: "block", fontWeight: 600, fontSize: "0.84rem" }}>{n.title}</span>
                      <span className="notif-msg">{n.message}</span>
                    </span>
                    <time dateTime={n.createdAt} style={{ fontSize: "0.72rem", color: "var(--label-tertiary)", flexShrink: 0 }}>
                      {timeAgo(n.createdAt)}
                    </time>
                  </button>
                </li>
              );
            })}
          </ul>

          {nextCursor && (
            <button
              type="button"
              className="btn btn-sm btn-secondary"
              style={{ marginTop: 6, alignSelf: "center" }}
              disabled={loading}
              onClick={() => void loadPage(nextCursor)}
            >
              {loading ? "Loading…" : "Load more"}
            </button>
          )}
        </div>
      )}
    </div>
  );
}
