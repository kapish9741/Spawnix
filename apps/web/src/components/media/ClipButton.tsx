"use client";

import React, { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { Scissors } from "lucide-react";
import { CLIP_DURATIONS } from "@repo/common";
import { api } from "../../lib/api";

interface ClipButtonProps {
  streamId: string;
  token: string | null;
  /** Position in the recording to clip up to (VOD page); omit for the live edge. */
  getEndSeconds?: () => number | undefined;
}

export function ClipButton({ streamId, token, getEndSeconds }: ClipButtonProps) {
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<{ id: string } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const rootRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      if (rootRef.current && !rootRef.current.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("mousedown", onDown);
    return () => document.removeEventListener("mousedown", onDown);
  }, [open]);

  if (!token) return null;

  const create = async (durationSeconds: number) => {
    setBusy(true);
    setError(null);
    setResult(null);
    const res = await api.clips.create({ streamId, durationSeconds, endSeconds: getEndSeconds?.() }, token);
    setBusy(false);
    if (res.success && res.data) setResult({ id: res.data.id });
    else setError(res.error || "Couldn't create the clip");
  };

  return (
    <div ref={rootRef} style={{ position: "relative" }}>
      <button
        type="button"
        className="btn btn-secondary"
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={() => setOpen((v) => !v)}
        disabled={busy}
      >
        <Scissors size={15} aria-hidden /> {busy ? "Clipping…" : "Clip"}
      </button>
      {open && (
        <div className="lg-glass clip-menu" role="menu" aria-label="Clip length">
          <p style={{ fontSize: "0.78rem", color: "var(--label-secondary)", padding: "0.25rem 0.5rem 0.4rem" }}>
            {getEndSeconds ? "Clip the moment before this point" : "Clip the last…"}
          </p>
          {CLIP_DURATIONS.map((d) => (
            <button
              key={d}
              role="menuitem"
              type="button"
              disabled={busy}
              onClick={() => {
                setOpen(false);
                void create(d);
              }}
            >
              {d} seconds
            </button>
          ))}
        </div>
      )}
      <div aria-live="polite" style={{ position: "absolute", right: 0, top: "calc(100% + 6px)", whiteSpace: "nowrap", fontSize: "0.8rem" }}>
        {result && (
          <Link href={`/clips/${result.id}`} style={{ color: "var(--tint-text)" }}>
            Clip ready, view it →
          </Link>
        )}
        {error && <span style={{ color: "#ff8a82" }}>{error}</span>}
      </div>
    </div>
  );
}
