"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { Copy, Eye, Trash2 } from "lucide-react";
import type { ClipDto } from "@repo/common";
import { Navbar } from "../../../components/Navbar";
import { VodPlayer } from "../../../components/media/VodPlayer";
import { api, LOCAL_STORAGE_TOKEN, LOCAL_STORAGE_USER } from "../../../lib/api";

export default function ClipPage() {
  const params = useParams();
  const router = useRouter();
  const id = String(params?.id ?? "");
  const [clip, setClip] = useState<ClipDto | null>(null);
  const [state, setState] = useState<"loading" | "ready" | "missing">("loading");
  const [user, setUser] = useState<any | null>(null);
  const [token, setToken] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);

  useEffect(() => {
    try {
      setToken(localStorage.getItem(LOCAL_STORAGE_TOKEN));
      const u = localStorage.getItem(LOCAL_STORAGE_USER);
      if (u) setUser(JSON.parse(u));
    } catch {}
  }, []);

  useEffect(() => {
    if (!id) return;
    void api.clips.get(id).then((res) => {
      if (res.success && res.data) {
        setClip(res.data);
        setState("ready");
      } else setState("missing");
    });
  }, [id]);

  const canDelete = Boolean(user && clip && (user.id === clip.clippedBy.id || user.id === clip.creator.id));

  const copyLink = async () => {
    try {
      await navigator.clipboard.writeText(window.location.href);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {}
  };

  const remove = async () => {
    if (!clip) return;
    const res = await api.clips.remove(clip.id, token);
    if (res.success) router.push(`/${clip.creator.username}`);
  };

  return (
    <div style={{ minHeight: "100vh", display: "flex", flexDirection: "column" }}>
      <Navbar user={user} />
      <main className="container" style={{ width: "100%", maxWidth: 1000, display: "flex", flexDirection: "column", gap: "1rem" }}>
        {state === "loading" && <p style={{ color: "var(--label-tertiary)" }}>Loading…</p>}
        {state === "missing" && (
          <div className="card" style={{ textAlign: "center", padding: "3rem 1rem" }}>
            <p style={{ marginBottom: 12 }}>This clip isn&apos;t available.</p>
            <Link href="/" className="btn btn-secondary">Go home</Link>
          </div>
        )}
        {clip && (
          <>
            <VodPlayer src={clip.videoUrl} title={clip.title} autoPlay />
            <section className="card" style={{ display: "flex", gap: "1rem", alignItems: "center", flexWrap: "wrap" }}>
              <div style={{ flex: 1, minWidth: 220 }}>
                <h1 style={{ fontSize: "1.2rem", fontWeight: 700 }}>{clip.title}</h1>
                <p style={{ marginTop: 4, color: "var(--label-secondary)", fontSize: "0.85rem", display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap" }}>
                  <Link href={`/${clip.creator.username}`} style={{ color: "var(--label)", fontWeight: 600 }}>
                    {clip.creator.displayName}
                  </Link>
                  <span>· clipped by {clip.clippedBy.displayName}</span>
                  <span style={{ display: "inline-flex", alignItems: "center", gap: 4 }}>
                    · <Eye size={13} aria-hidden /> {clip.views.toLocaleString()}
                  </span>
                </p>
              </div>
              <button className="btn btn-secondary" onClick={() => void copyLink()}>
                <Copy size={15} aria-hidden /> {copied ? "Copied" : "Copy link"}
              </button>
              {canDelete &&
                (confirmDelete ? (
                  <button className="btn btn-danger" onClick={() => void remove()}>Confirm delete</button>
                ) : (
                  <button className="btn btn-secondary" onClick={() => setConfirmDelete(true)}>
                    <Trash2 size={15} aria-hidden /> Delete
                  </button>
                ))}
            </section>
          </>
        )}
      </main>
    </div>
  );
}
