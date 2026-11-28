"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { Film, Scissors, Eye } from "lucide-react";
import type { ClipDto, VodDto } from "@repo/common";
import { api } from "../../lib/api";

export function formatDuration(totalSeconds: number): string {
  const s = Math.max(0, Math.round(totalSeconds));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = s % 60;
  const mm = h ? String(m).padStart(2, "0") : String(m);
  return `${h ? `${h}:` : ""}${mm}:${String(sec).padStart(2, "0")}`;
}

type Tab = "vods" | "clips";

/** Past broadcasts and clips for a channel. */
export function ChannelVideos({ username }: { username: string }) {
  const [tab, setTab] = useState<Tab>("vods");
  const [vods, setVods] = useState<VodDto[] | null>(null);
  const [clips, setClips] = useState<ClipDto[] | null>(null);

  useEffect(() => {
    let cancelled = false;
    void api.vods.list(username).then((r) => !cancelled && setVods(r.success && r.data ? r.data : []));
    void api.clips.list(username).then((r) => !cancelled && setClips(r.success && r.data ? r.data : []));
    return () => {
      cancelled = true;
    };
  }, [username]);

  const items = tab === "vods" ? vods : clips;

  return (
    <section className="card" aria-label="Videos" style={{ display: "flex", flexDirection: "column", gap: "0.9rem" }}>
      <div className="studio-tabs" role="tablist" aria-label="Video type" style={{ alignSelf: "flex-start" }}>
        <button role="tab" className="studio-tab" aria-selected={tab === "vods"} onClick={() => setTab("vods")}>
          Past broadcasts{vods ? ` · ${vods.length}` : ""}
        </button>
        <button role="tab" className="studio-tab" aria-selected={tab === "clips"} onClick={() => setTab("clips")}>
          Clips{clips ? ` · ${clips.length}` : ""}
        </button>
      </div>

      <div role="tabpanel">
        {items === null && <p style={{ color: "var(--label-tertiary)", fontSize: "0.85rem" }}>Loading…</p>}
        {items?.length === 0 && (
          <p style={{ color: "var(--label-tertiary)", fontSize: "0.85rem" }}>
            {tab === "vods" ? "No past broadcasts yet." : "No clips yet. Clip a moment while the channel is live."}
          </p>
        )}
        <ul className="video-grid">
          {tab === "vods" &&
            vods?.map((v) => (
              <li key={v.id}>
                <Link href={`/videos/${v.id}`} className="video-card">
                  <span className="video-thumb" style={v.thumbnailUrl ? { backgroundImage: `url(${JSON.stringify(v.thumbnailUrl)})` } : undefined}>
                    {!v.thumbnailUrl && <Film size={26} aria-hidden />}
                    <span className="video-duration">{formatDuration(v.durationSeconds)}</span>
                  </span>
                  <span className="video-title">{v.title}</span>
                  <span className="video-meta">{new Date(v.createdAt).toLocaleDateString()}</span>
                </Link>
              </li>
            ))}
          {tab === "clips" &&
            clips?.map((c) => (
              <li key={c.id}>
                <Link href={`/clips/${c.id}`} className="video-card">
                  <span className="video-thumb">
                    <Scissors size={24} aria-hidden />
                    <span className="video-duration">{formatDuration(c.durationSeconds)}</span>
                  </span>
                  <span className="video-title">{c.title}</span>
                  <span className="video-meta">
                    <Eye size={12} aria-hidden /> {c.views.toLocaleString()} · clipped by {c.clippedBy.displayName}
                  </span>
                </Link>
              </li>
            ))}
        </ul>
      </div>
    </section>
  );
}
