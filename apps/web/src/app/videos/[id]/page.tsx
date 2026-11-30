"use client";

import React, { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { Trash2 } from "lucide-react";
import type { VodDto } from "@repo/common";
import { Navbar } from "../../../components/Navbar";
import { VodPlayer } from "../../../components/media/VodPlayer";
import { ClipButton } from "../../../components/media/ClipButton";
import { formatDuration } from "../../../components/media/ChannelVideos";
import { api, LOCAL_STORAGE_TOKEN, LOCAL_STORAGE_USER } from "../../../lib/api";

export default function VodPage() {
  const params = useParams();
  const router = useRouter();
  const id = String(params?.id ?? "");
  const [vod, setVod] = useState<VodDto | null>(null);
  const [state, setState] = useState<"loading" | "ready" | "missing">("loading");
  const [user, setUser] = useState<any | null>(null);
  const [token, setToken] = useState<string | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const videoRef = useRef<HTMLVideoElement | null>(null);

  useEffect(() => {
    try {
      setToken(localStorage.getItem(LOCAL_STORAGE_TOKEN));
      const u = localStorage.getItem(LOCAL_STORAGE_USER);
      if (u) setUser(JSON.parse(u));
    } catch {}
  }, []);

  useEffect(() => {
    if (!id) return;
    void api.vods.get(id).then((res) => {
      if (res.success && res.data) {
        setVod(res.data);
        setState("ready");
      } else setState("missing");
    });
  }, [id]);

  const isOwner = Boolean(user && vod && user.id === vod.creator.id);
  const streamId = vod?.streamId ?? null;

  const remove = async () => {
    if (!vod) return;
    const res = await api.vods.remove(vod.id, token);
    if (res.success) router.push(`/${vod.creator.username}`);
  };

  return (
    <div style={{ minHeight: "100vh", display: "flex", flexDirection: "column" }}>
      <Navbar user={user} />
      <main className="container" style={{ width: "100%", maxWidth: 1200, display: "flex", flexDirection: "column", gap: "1rem" }}>
        {state === "loading" && <p style={{ color: "var(--label-tertiary)" }}>Loading…</p>}
        {state === "missing" && (
          <div className="card" style={{ textAlign: "center", padding: "3rem 1rem" }}>
            <p style={{ marginBottom: 12 }}>This video isn&apos;t available.</p>
            <Link href="/" className="btn btn-secondary">Go home</Link>
          </div>
        )}
        {vod && (
          <>
            <VodPlayer ref={videoRef} src={vod.playbackUrl} poster={vod.thumbnailUrl} title={vod.title} autoPlay />
            <section className="card" style={{ display: "flex", gap: "1rem", alignItems: "center", flexWrap: "wrap" }}>
              <div style={{ flex: 1, minWidth: 220 }}>
                <h1 style={{ fontSize: "1.2rem", fontWeight: 700 }}>{vod.title}</h1>
                <p style={{ marginTop: 4, color: "var(--label-secondary)", fontSize: "0.85rem" }}>
                  <Link href={`/${vod.creator.username}`} style={{ color: "var(--label)", fontWeight: 600 }}>
                    {vod.creator.displayName}
                  </Link>{" "}
                  · {formatDuration(vod.durationSeconds)} · streamed {new Date(vod.createdAt).toLocaleDateString()}
                </p>
              </div>
              {streamId && (
                <ClipButton streamId={streamId} token={token} getEndSeconds={() => videoRef.current?.currentTime || undefined} />
              )}
              {isOwner &&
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
