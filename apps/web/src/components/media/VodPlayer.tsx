"use client";

import React, { forwardRef, useEffect, useImperativeHandle, useRef } from "react";

interface VodPlayerProps {
  /** HLS playlist (.m3u8) or a plain video file (.mp4). */
  src: string;
  poster?: string | null;
  autoPlay?: boolean;
  title: string;
}

/** On-demand player: native controls (scrubbing, fullscreen, picture-in-picture), hls.js where needed. */
export const VodPlayer = forwardRef<HTMLVideoElement | null, VodPlayerProps>(function VodPlayer(
  { src, poster, autoPlay = false, title },
  ref
) {
  const videoRef = useRef<HTMLVideoElement>(null);
  useImperativeHandle(ref, () => videoRef.current as HTMLVideoElement, []);

  useEffect(() => {
    const video = videoRef.current;
    if (!video) return;
    const isHls = /\.m3u8($|\?)/.test(src);
    // Safari plays HLS natively; everything else goes through hls.js (loaded on demand).
    if (!isHls || video.canPlayType("application/vnd.apple.mpegurl")) {
      video.src = src;
      return;
    }
    let destroyed = false;
    let hls: { destroy(): void } | null = null;
    void import("hls.js").then(({ default: Hls }) => {
      if (destroyed || !Hls.isSupported()) return;
      const instance = new Hls({ enableWorker: true });
      instance.loadSource(src);
      instance.attachMedia(video);
      hls = instance;
    });
    return () => {
      destroyed = true;
      hls?.destroy();
    };
  }, [src]);

  return (
    <video
      ref={videoRef}
      controls
      playsInline
      autoPlay={autoPlay}
      poster={poster ?? undefined}
      aria-label={title}
      style={{ width: "100%", aspectRatio: "16 / 9", background: "#000", borderRadius: "var(--radius-lg)", display: "block" }}
    />
  );
});
