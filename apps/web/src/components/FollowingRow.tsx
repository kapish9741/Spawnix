"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { Heart } from "lucide-react";
import type { ChannelCreatorDto } from "@repo/common";
import { api } from "../lib/api";

interface FollowedChannel {
  creator: ChannelCreatorDto;
  roomId: string;
  isLive: boolean;
}

/** Channels the signed-in user follows, live ones first. Renders nothing for guests or empty lists. */
export function FollowingRow({ token }: { token: string | null }) {
  const [channels, setChannels] = useState<FollowedChannel[] | null>(null);

  useEffect(() => {
    if (!token) {
      setChannels(null);
      return;
    }
    let cancelled = false;
    void api.channels.listFollowing(token).then((res) => {
      if (!cancelled && res.success && res.data) setChannels(res.data);
    });
    return () => {
      cancelled = true;
    };
  }, [token]);

  if (!channels || channels.length === 0) return null;
  const liveCount = channels.filter((c) => c.isLive).length;

  return (
    <section aria-labelledby="following-heading" style={{ display: "flex", flexDirection: "column", gap: "0.85rem" }}>
      <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
        <Heart size={18} color="var(--tint-text)" aria-hidden />
        <h2 id="following-heading" style={{ fontSize: "1.25rem", fontWeight: 700 }}>
          Following
        </h2>
        {liveCount > 0 && <span className="badge badge-live">{liveCount} live</span>}
      </div>
      <ul className="following-row">
        {channels.map(({ creator, isLive }) => (
          <li key={creator.id}>
            <Link href={`/${creator.username}`} className="following-chip" data-live={isLive}>
              <span
                className="following-avatar"
                aria-hidden
                style={{
                  background: creator.avatarUrl
                    ? `center / cover no-repeat url(${JSON.stringify(creator.avatarUrl)})`
                    : "var(--fill)",
                }}
              >
                {creator.avatarUrl ? null : creator.displayName.slice(0, 1).toUpperCase()}
              </span>
              <span style={{ minWidth: 0 }}>
                <span className="following-name">{creator.displayName}</span>
                <span style={{ fontSize: "0.74rem", color: isLive ? "#ff8a82" : "var(--label-tertiary)" }}>
                  {isLive ? "Live now" : "Offline"}
                </span>
              </span>
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}
