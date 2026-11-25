"use client";

import React, { useState, useEffect, useCallback, useRef } from "react";
import Hls from "hls.js";
import { api } from "../lib/api";
import type { WatchPartyDto, WatchPartyMemberDto, WatchPartyStreamDto } from "@repo/common";

interface WatchPartyViewProps {
  user: any | null;
  token: string | null;
  ws: any; // The useSpawniXWebSocket return type
  initialParty?: any | null;
  onSignIn: () => void;
}

interface PartyChatMessage {
  id: string;
  userId: string;
  username: string;
  displayName: string;
  avatarUrl?: string | null;
  level: number;
  message: string;
  createdAt: number;
  isSystem?: boolean;
}

// ─── Glassmorphic card utility ───
const glassCard: React.CSSProperties = {
  background: "var(--surface)",
  border: "1px solid rgba(var(--fg-rgb), 0.07)",
  borderRadius: "var(--radius-lg, 16px)",
  padding: "1.25rem",
};

export function WatchPartyView({ user, token, ws, initialParty, onSignIn }: WatchPartyViewProps) {
  const [view, setView] = useState<"lobby" | "party">("lobby");
  const [parties, setParties] = useState<WatchPartyDto[]>([]);
  const [myParties, setMyParties] = useState<WatchPartyDto[]>([]);
  const [activeParty, setActiveParty] = useState<WatchPartyDto | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Available streams for selection
  const [availableStreams, setAvailableStreams] = useState<any[]>([]);
  const [showStreamSelectModal, setShowStreamSelectModal] = useState(false);
  const [streamUpdating, setStreamUpdating] = useState(false);
  const [customStreamId, setCustomStreamId] = useState("");

  // Create party form
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [newPartyName, setNewPartyName] = useState("");
  const [newPartyDesc, setNewPartyDesc] = useState("");
  const [newPartyStreamId, setNewPartyStreamId] = useState("main");
  const [newPartyPublic, setNewPartyPublic] = useState(true);
  const [newPartyVoice, setNewPartyVoice] = useState(true);
  const [newPartyMaxMembers, setNewPartyMaxMembers] = useState(10);

  // Join by invite code
  const [inviteCode, setInviteCode] = useState("");

  // Stream Player & Sync State
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const hlsRef = useRef<Hls | null>(null);
  const [isPlaying, setIsPlaying] = useState(false);
  const [isPlayerMuted, setIsPlayerMuted] = useState(true);
  const [syncToast, setSyncToast] = useState<string | null>(null);
  const [currentStreamId, setCurrentStreamId] = useState<string | null>(null);
  const [currentHlsUrl, setCurrentHlsUrl] = useState<string | null>(null);
  const [currentStreamTitle, setCurrentStreamTitle] = useState<string>("Live Broadcast");
  const [currentCreatorName, setCurrentCreatorName] = useState<string>("Creator");
  const [availableQualities, setAvailableQualities] = useState<string[]>([]);
  const [selectedQuality, setSelectedQuality] = useState<string>("auto");
  const [activeQualityLabel, setActiveQualityLabel] = useState<string>("Auto");
  const [qualityDropdownOpen, setQualityDropdownOpen] = useState(false);

  // Party chat
  const [chatMessages, setChatMessages] = useState<PartyChatMessage[]>([]);
  const [chatInput, setChatInput] = useState("");
  const chatEndRef = useRef<HTMLDivElement>(null);

  // Voice chat
  const [isVoiceConnected, setIsVoiceConnected] = useState(false);
  const [isMuted, setIsMuted] = useState(true);
  const localStreamRef = useRef<MediaStream | null>(null);
  const peerConnectionsRef = useRef<Map<string, RTCPeerConnection>>(new Map());
  const audioElementsRef = useRef<Map<string, HTMLAudioElement>>(new Map());

  // ── Fetch available streams for party selection ──
  const fetchAvailableStreams = useCallback(async () => {
    const res = await api.stream.list();
    if (res.success && Array.isArray(res.data)) {
      setAvailableStreams(res.data);
      if (res.data.length > 0 && !newPartyStreamId) {
        setNewPartyStreamId(res.data[0].id);
      }
    }
  }, [newPartyStreamId]);

  // ── Fetch public parties ──
  const fetchParties = useCallback(async () => {
    setLoading(true);
    const res = await api.watchParty.listPublic();
    setLoading(false);
    if (res.success && res.data) {
      setParties((res.data as any).parties || res.data || []);
    }
  }, []);

  const fetchMyParties = useCallback(async () => {
    if (!token) return;
    const res = await api.watchParty.getMine(token);
    if (res.success && res.data) {
      setMyParties(Array.isArray(res.data) ? res.data : []);
    }
  }, [token]);

  useEffect(() => {
    fetchParties();
    fetchAvailableStreams();
    if (token) fetchMyParties();
  }, [fetchParties, fetchMyParties, fetchAvailableStreams, token]);

  // ── Auto-join initial party if passed (e.g. from Watch Stream page) ──
  useEffect(() => {
    if (initialParty) {
      setActiveParty(initialParty);
      setView("party");
      if (ws?.sendEvent) {
        ws.sendEvent({ type: "party.join", partyId: initialParty.id });
      }
    }
  }, [initialParty, ws]);

  // ── Keep active party stream state in sync ──
  useEffect(() => {
    if (activeParty) {
      const sId = activeParty.streamId || activeParty.stream?.id || "main";
      setCurrentStreamId(sId);
      const url =
        activeParty.stream?.masterPlaylistUrl ||
        activeParty.stream?.hlsUrl ||
        `http://localhost:8888/live/${encodeURIComponent(sId)}/index.m3u8`;
      setCurrentHlsUrl(url);
      setCurrentStreamTitle(activeParty.stream?.title || "Live Broadcast");
      setCurrentCreatorName(activeParty.stream?.creatorName || "Creator");
      if (activeParty.stream?.availableQualities?.length) {
        setAvailableQualities(activeParty.stream.availableQualities);
      }
    }
  }, [activeParty]);

  // ── Cleanup HLS instance ──
  const cleanupHls = useCallback(() => {
    if (hlsRef.current) {
      hlsRef.current.destroy();
      hlsRef.current = null;
    }
  }, []);

  // ── Attach HLS to video player ──
  useEffect(() => {
    if (view !== "party" || !activeParty) {
      cleanupHls();
      return;
    }

    const video = videoRef.current;
    if (!video || !currentHlsUrl) return;

    cleanupHls();

    if (Hls.isSupported()) {
      const hls = new Hls({
        liveSyncDurationCount: 3,
        liveMaxLatencyDurationCount: 6,
        enableWorker: true,
        lowLatencyMode: true,
      });
      hlsRef.current = hls;
      hls.loadSource(currentHlsUrl);
      hls.attachMedia(video);

      hls.on(Hls.Events.MANIFEST_PARSED, (_event, data) => {
        if (data.levels && data.levels.length > 0) {
          const names = data.levels.map((lvl) => `${lvl.height}p`);
          setAvailableQualities((prev) => (prev.length ? prev : names));
        }
        video
          .play()
          .then(() => setIsPlaying(true))
          .catch(() => {});
      });

      hls.on(Hls.Events.LEVEL_SWITCHED, (_event, data) => {
        const lvl = hls.levels[data.level];
        if (lvl) {
          setActiveQualityLabel(`${lvl.height}p`);
        }
      });

      hls.on(Hls.Events.ERROR, (_event, data) => {
        if (data.fatal) {
          switch (data.type) {
            case Hls.ErrorTypes.NETWORK_ERROR:
              hls.startLoad();
              break;
            case Hls.ErrorTypes.MEDIA_ERROR:
              hls.recoverMediaError();
              break;
            default:
              cleanupHls();
              break;
          }
        }
      });
    } else if (video.canPlayType("application/vnd.apple.mpegurl")) {
      video.src = currentHlsUrl;
      video
        .play()
        .then(() => setIsPlaying(true))
        .catch(() => {});
    }

    return () => {
      cleanupHls();
    };
  }, [view, activeParty?.id, currentHlsUrl, cleanupHls]);

  const handleQualityChange = (q: string) => {
    setSelectedQuality(q);
    setQualityDropdownOpen(false);
    if (!hlsRef.current) return;
    if (q === "auto") {
      hlsRef.current.currentLevel = -1;
      setActiveQualityLabel("Auto");
    } else {
      const targetHeight = parseInt(q, 10);
      const levelIndex = hlsRef.current.levels.findIndex((lvl) => lvl.height === targetHeight);
      if (levelIndex !== -1) {
        hlsRef.current.currentLevel = levelIndex;
        setActiveQualityLabel(q);
      }
    }
  };

  // ── Generic WS event sender ──
  const sendPartyWsEvent = useCallback((eventObj: any) => {
    if (ws?.sendEvent) {
      ws.sendEvent(eventObj);
    }
  }, [ws]);

  // ── WebSocket event listener for party events ──
  useEffect(() => {
    if (!ws?.onPartyEvent || !activeParty) return;

    const unsubscribe = ws.onPartyEvent((data: any) => {
      // 1. Party Chat Messages
      if (data.type === "party.chat_message" && data.payload?.partyId === activeParty.id) {
        const msg: PartyChatMessage = {
          id: data.payload.id,
          userId: data.payload.userId,
          username: data.payload.username,
          displayName: data.payload.displayName,
          avatarUrl: data.payload.avatarUrl,
          level: data.payload.level ?? 1,
          message: data.payload.message,
          createdAt: data.payload.createdAt,
        };
        setChatMessages((prev) => {
          if (prev.some((m) => m.id === msg.id)) return prev;
          return [...prev.slice(-100), msg];
        });
      }

      // 2. Member Joined
      if (data.type === "party.member_joined" && data.payload?.partyId === activeParty.id) {
        setChatMessages((prev) => [
          ...prev,
          {
            id: `sys-join-${data.payload.userId}-${Date.now()}`,
            userId: "system",
            username: "System",
            displayName: "System",
            level: 0,
            message: `${data.payload.displayName || data.payload.username} joined the party 🎉`,
            createdAt: Date.now(),
            isSystem: true,
          },
        ]);
        refreshParty();
        if (isVoiceConnected && data.payload.userId !== user?.id) {
          initiateVoiceConnection(data.payload.userId);
        }
      }

      // 3. Member Left
      if (data.type === "party.member_left" && data.payload?.partyId === activeParty.id) {
        setChatMessages((prev) => [
          ...prev,
          {
            id: `sys-leave-${data.payload.userId}-${Date.now()}`,
            userId: "system",
            username: "System",
            displayName: "System",
            level: 0,
            message: `${data.payload.username} left the party`,
            createdAt: Date.now(),
            isSystem: true,
          },
        ]);
        refreshParty();
        cleanupPeerConnection(data.payload.userId);
      }

      // 4. WebRTC Voice Signaling
      if (data.type === "party.voice_signal" && data.payload?.partyId === activeParty.id) {
        handleVoiceSignal(data.payload);
      }

      // 5. Video Playback & Stream Sync State
      if (data.type === "party.sync_state" && data.payload?.partyId === activeParty.id) {
        const { action, timestamp, streamId, streamTitle, hlsUrl, username } = data.payload;
        const isFromMe = data.payload.userId === user?.id;

        // Change stream for all party members
        if (action === "change_stream" && streamId) {
          setCurrentStreamId(streamId);
          const newUrl =
            hlsUrl || `http://localhost:8888/live/${encodeURIComponent(streamId)}/index.m3u8`;
          setCurrentHlsUrl(newUrl);
          if (streamTitle) setCurrentStreamTitle(streamTitle);
          setSyncToast(`🔄 ${username || "Host"} changed stream to: ${streamTitle || streamId}`);
          setTimeout(() => setSyncToast(null), 4000);
        }

        // Synchronize playback (play / pause / seek)
        if (!isFromMe && videoRef.current) {
          const video = videoRef.current;
          if (action === "play") {
            if (typeof timestamp === "number" && Math.abs(video.currentTime - timestamp) > 2) {
              video.currentTime = timestamp;
            }
            video.play().catch(() => {});
            setIsPlaying(true);
            setSyncToast(`▶️ ${username || "Host"} started playback`);
            setTimeout(() => setSyncToast(null), 3000);
          } else if (action === "pause") {
            if (typeof timestamp === "number") {
              video.currentTime = timestamp;
            }
            video.pause();
            setIsPlaying(false);
            setSyncToast(`⏸️ ${username || "Host"} paused playback`);
            setTimeout(() => setSyncToast(null), 3000);
          } else if (action === "seek" && typeof timestamp === "number") {
            video.currentTime = timestamp;
            setSyncToast(`⏩ Synced to ${Math.round(timestamp)}s`);
            setTimeout(() => setSyncToast(null), 3000);
          }
        }
      }
    });

    return unsubscribe;
  }, [activeParty, ws, isVoiceConnected, user]);

  // Auto-scroll chat
  useEffect(() => {
    chatEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [chatMessages]);

  const refreshParty = async () => {
    if (!activeParty) return;
    const res = await api.watchParty.get(activeParty.id);
    if (res.success && res.data) {
      setActiveParty(res.data);
    }
  };

  // ── Host Playback Controls ──
  const handleHostPlay = () => {
    if (!videoRef.current || !activeParty) return;
    videoRef.current.play().catch(() => {});
    setIsPlaying(true);
    sendPartyWsEvent({
      type: "party.sync",
      partyId: activeParty.id,
      action: "play",
      timestamp: videoRef.current.currentTime,
    });
  };

  const handleHostPause = () => {
    if (!videoRef.current || !activeParty) return;
    videoRef.current.pause();
    setIsPlaying(false);
    sendPartyWsEvent({
      type: "party.sync",
      partyId: activeParty.id,
      action: "pause",
      timestamp: videoRef.current.currentTime,
    });
  };

  const handleHostSeek = (time: number) => {
    if (!videoRef.current || !activeParty) return;
    const clampedTime = Math.max(0, time);
    videoRef.current.currentTime = clampedTime;
    sendPartyWsEvent({
      type: "party.sync",
      partyId: activeParty.id,
      action: "seek",
      timestamp: clampedTime,
    });
  };

  const handleForceSync = () => {
    if (!videoRef.current || !activeParty) return;
    sendPartyWsEvent({
      type: "party.sync",
      partyId: activeParty.id,
      action: isPlaying ? "play" : "pause",
      timestamp: videoRef.current.currentTime,
    });
    setSyncToast("🔄 Broadcasted sync signal to all party members");
    setTimeout(() => setSyncToast(null), 2500);
  };

  // ── Host Select / Change Stream ──
  const handleSelectStream = async (stream: any) => {
    if (!activeParty || !token) return;
    setStreamUpdating(true);
    const targetId = stream.id || stream.streamId;
    const targetTitle = stream.title || "Live Stream";
    const targetHls =
      stream.masterPlaylistUrl ||
      stream.hlsUrl ||
      `http://localhost:8888/live/${encodeURIComponent(targetId)}/index.m3u8`;

    const res = await api.watchParty.updateStream(activeParty.id, targetId, token);
    setStreamUpdating(false);

    if (res.success) {
      setCurrentStreamId(targetId);
      setCurrentHlsUrl(targetHls);
      setCurrentStreamTitle(targetTitle);
      setCurrentCreatorName(stream.creator?.displayName || stream.creator?.username || "Creator");
      if (stream.availableQualities?.length) {
        setAvailableQualities(stream.availableQualities);
      }
      setShowStreamSelectModal(false);

      // Broadcast new stream to all viewers in real time
      sendPartyWsEvent({
        type: "party.sync",
        partyId: activeParty.id,
        action: "change_stream",
        streamId: targetId,
        streamTitle: targetTitle,
        hlsUrl: targetHls,
      });

      refreshParty();
    } else {
      setError(res.error || "Failed to update stream");
    }
  };

  const handleSelectCustomStream = async () => {
    if (!customStreamId.trim() || !activeParty || !token) return;
    // Resolve a channel name to its public, key-free playback URL. Raw stream keys are
    // never accepted here: the selected URL is broadcast to every party member.
    const username = customStreamId.trim().replace(/^@/, "").toLowerCase();
    const res = await api.channels.get(username);
    if (!res.success || !res.data) {
      setError(`No channel called @${username}`);
      return;
    }
    if (!res.data.stream?.playbackUrl) {
      setError(`@${username} isn't live right now`);
      return;
    }
    await handleSelectStream({
      id: res.data.stream.id,
      title: res.data.stream.title,
      hlsUrl: res.data.stream.playbackUrl,
    });
    setCustomStreamId("");
  };

  // ── Create Party ──
  const handleCreateParty = async () => {
    if (!token || !newPartyName.trim()) return;
    setError(null);
    setLoading(true);
    const res = await api.watchParty.create(
      {
        name: newPartyName.trim(),
        description: newPartyDesc.trim() || undefined,
        streamId: newPartyStreamId || undefined,
        isPublic: newPartyPublic,
        voiceEnabled: newPartyVoice,
        maxMembers: newPartyMaxMembers,
      },
      token
    );
    setLoading(false);
    if (!res.success) {
      setError(res.error || "Failed to create party");
      return;
    }
    setShowCreateModal(false);
    setNewPartyName("");
    setNewPartyDesc("");
    setActiveParty(res.data);
    setView("party");
    setChatMessages([]);
    sendPartyWsEvent({ type: "party.join", partyId: res.data.id });
  };

  // ── Join Party ──
  const handleJoinParty = async (partyId: string, code?: string) => {
    if (!token) {
      onSignIn();
      return;
    }
    setError(null);
    setLoading(true);
    const res = await api.watchParty.join(partyId, token, code);
    setLoading(false);
    if (!res.success) {
      setError(res.error || "Failed to join party");
      return;
    }
    setActiveParty(res.data);
    setView("party");
    setChatMessages([]);
    sendPartyWsEvent({ type: "party.join", partyId });
  };

  // ── Join by invite code ──
  const handleJoinByInvite = async () => {
    if (!inviteCode.trim()) return;
    setError(null);
    setLoading(true);
    const res = await api.watchParty.getByInviteCode(inviteCode.trim());
    setLoading(false);
    if (!res.success) {
      setError(res.error || "Invalid invite code");
      return;
    }
    handleJoinParty(res.data.id, inviteCode.trim());
  };

  // ── Leave Party ──
  const handleLeaveParty = async () => {
    if (!activeParty || !token) return;
    disconnectVoice();
    cleanupHls();
    sendPartyWsEvent({ type: "party.leave", partyId: activeParty.id });
    await api.watchParty.leave(activeParty.id, token);
    setActiveParty(null);
    setView("lobby");
    setChatMessages([]);
    fetchParties();
    fetchMyParties();
  };

  // ── End Party (Host Only) ──
  const handleEndParty = async () => {
    if (!activeParty || !token) return;
    disconnectVoice();
    cleanupHls();
    sendPartyWsEvent({ type: "party.leave", partyId: activeParty.id });
    await api.watchParty.end(activeParty.id, token);
    setActiveParty(null);
    setView("lobby");
    setChatMessages([]);
    fetchParties();
    fetchMyParties();
  };

  // ── Send party chat ──
  const handleSendChat = () => {
    if (!chatInput.trim() || !activeParty) return;
    sendPartyWsEvent({
      type: "party.chat",
      partyId: activeParty.id,
      message: chatInput.trim(),
    });
    setChatInput("");
  };

  // ── WebRTC Voice Chat ──
  const initiateVoiceConnection = async (targetUserId: string) => {
    if (!activeParty || !localStreamRef.current) return;

    const pc = new RTCPeerConnection({
      iceServers: [
        { urls: "stun:stun.l.google.com:19302" },
        { urls: "stun:stun1.l.google.com:19302" },
      ],
    });

    peerConnectionsRef.current.set(targetUserId, pc);

    localStreamRef.current.getTracks().forEach((track) => {
      pc.addTrack(track, localStreamRef.current!);
    });

    pc.ontrack = (event) => {
      const audio = new Audio();
      audio.srcObject = event.streams[0];
      audio.autoplay = true;
      audioElementsRef.current.set(targetUserId, audio);
    };

    pc.onicecandidate = (event) => {
      if (event.candidate) {
        sendPartyWsEvent({
          type: "party.voice_signal",
          partyId: activeParty.id,
          targetUserId,
          signalType: "ice-candidate",
          signalData: event.candidate,
        });
      }
    };

    const offer = await pc.createOffer();
    await pc.setLocalDescription(offer);

    sendPartyWsEvent({
      type: "party.voice_signal",
      partyId: activeParty.id,
      targetUserId,
      signalType: "offer",
      signalData: offer,
    });
  };

  const handleVoiceSignal = async (payload: any) => {
    if (!activeParty || !localStreamRef.current) return;
    const { fromUserId, signalType, signalData } = payload;

    if (signalType === "offer") {
      const pc = new RTCPeerConnection({
        iceServers: [
          { urls: "stun:stun.l.google.com:19302" },
          { urls: "stun:stun1.l.google.com:19302" },
        ],
      });

      peerConnectionsRef.current.set(fromUserId, pc);

      localStreamRef.current.getTracks().forEach((track) => {
        pc.addTrack(track, localStreamRef.current!);
      });

      pc.ontrack = (event) => {
        const audio = new Audio();
        audio.srcObject = event.streams[0];
        audio.autoplay = true;
        audioElementsRef.current.set(fromUserId, audio);
      };

      pc.onicecandidate = (event) => {
        if (event.candidate) {
          sendPartyWsEvent({
            type: "party.voice_signal",
            partyId: activeParty.id,
            targetUserId: fromUserId,
            signalType: "ice-candidate",
            signalData: event.candidate,
          });
        }
      };

      await pc.setRemoteDescription(new RTCSessionDescription(signalData));
      const answer = await pc.createAnswer();
      await pc.setLocalDescription(answer);

      sendPartyWsEvent({
        type: "party.voice_signal",
        partyId: activeParty.id,
        targetUserId: fromUserId,
        signalType: "answer",
        signalData: answer,
      });
    } else if (signalType === "answer") {
      const pc = peerConnectionsRef.current.get(fromUserId);
      if (pc) {
        await pc.setRemoteDescription(new RTCSessionDescription(signalData));
      }
    } else if (signalType === "ice-candidate") {
      const pc = peerConnectionsRef.current.get(fromUserId);
      if (pc && signalData) {
        await pc.addIceCandidate(new RTCIceCandidate(signalData));
      }
    }
  };

  const cleanupPeerConnection = (targetUserId: string) => {
    const pc = peerConnectionsRef.current.get(targetUserId);
    if (pc) {
      pc.close();
      peerConnectionsRef.current.delete(targetUserId);
    }
    const audio = audioElementsRef.current.get(targetUserId);
    if (audio) {
      audio.srcObject = null;
      audioElementsRef.current.delete(targetUserId);
    }
  };

  const connectVoice = async () => {
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true, video: false });
      localStreamRef.current = stream;
      stream.getAudioTracks().forEach((t) => (t.enabled = !isMuted));
      setIsVoiceConnected(true);

      if (activeParty) {
        activeParty.members.forEach((m: WatchPartyMemberDto) => {
          if (m.userId !== user?.id) {
            initiateVoiceConnection(m.userId);
          }
        });
      }
    } catch {
      setError("Microphone permission denied or no audio input found.");
    }
  };

  const disconnectVoice = () => {
    if (localStreamRef.current) {
      localStreamRef.current.getTracks().forEach((t) => t.stop());
      localStreamRef.current = null;
    }
    peerConnectionsRef.current.forEach((pc) => pc.close());
    peerConnectionsRef.current.clear();
    audioElementsRef.current.forEach((a) => (a.srcObject = null));
    audioElementsRef.current.clear();
    setIsVoiceConnected(false);
  };

  const toggleMute = () => {
    const newMuted = !isMuted;
    setIsMuted(newMuted);
    if (localStreamRef.current) {
      localStreamRef.current.getAudioTracks().forEach((t) => (t.enabled = !newMuted));
    }
    if (activeParty && token) {
      api.watchParty.updateMute(activeParty.id, newMuted, token);
    }
  };

  const copyInvite = () => {
    if (activeParty) {
      navigator.clipboard.writeText(activeParty.inviteCode);
      setSyncToast("📋 Invite code copied to clipboard!");
      setTimeout(() => setSyncToast(null), 2500);
    }
  };

  useEffect(() => {
    if (view !== "party" || !activeParty) return;
    const interval = setInterval(refreshParty, 12000);
    return () => clearInterval(interval);
  }, [view, activeParty]);

  // ────────────────────────────── RENDER ──────────────────────────────────

  if (!user) {
    return (
      <div style={{ ...glassCard, textAlign: "center", padding: "3rem" }}>
        <div style={{ fontSize: "3rem", marginBottom: "1rem" }}>🎭</div>
        <h2 style={{ fontSize: "1.5rem", fontWeight: 800, marginBottom: "0.5rem" }}>Watch Parties</h2>
        <p style={{ color: "var(--text-secondary)", marginBottom: "1.5rem" }}>
          Watch streams together with friends. Select videos, voice call, and enjoy synchronized playback in real time.
        </p>
        <button onClick={onSignIn} className="btn btn-primary">Sign In to Get Started</button>
      </div>
    );
  }

  // ── Active Party View ──
  if (view === "party" && activeParty) {
    const isHost = activeParty.hostId === user?.id;

    return (
      <div style={{ display: "flex", flexDirection: "column", gap: "1rem" }}>
        {/* Party Top Header */}
        <div style={{
          ...glassCard,
          display: "flex",
          justifyContent: "space-between",
          alignItems: "center",
          padding: "0.85rem 1.25rem",
          flexWrap: "wrap",
          gap: "0.75rem",
        }}>
          <div style={{ display: "flex", alignItems: "center", gap: "0.75rem" }}>
            <div style={{
              width: 38, height: 38, borderRadius: 10,
              background: "var(--tint)",
              display: "flex", alignItems: "center", justifyContent: "center",
              fontSize: "1.15rem",
            }}>🎭</div>
            <div>
              <div style={{ display: "flex", alignItems: "center", gap: "0.5rem" }}>
                <h2 style={{ fontSize: "1.05rem", fontWeight: 800, margin: 0 }}>{activeParty.name}</h2>
                {!activeParty.isPublic && (
                  <span className="badge" style={{
                    background: "color-mix(in srgb, var(--tint) 20%, transparent)",
                    color: "var(--tint-text)",
                    border: "1px solid color-mix(in srgb, var(--tint) 40%, transparent)",
                    fontSize: "0.62rem",
                    padding: "0.08rem 0.35rem",
                  }}>PRIVATE</span>
                )}
              </div>
              <div style={{ display: "flex", gap: "0.45rem", alignItems: "center", fontSize: "0.74rem", color: "var(--text-muted)" }}>
                <span>Host: {activeParty.hostDisplayName}</span>
                <span>•</span>
                <span>{activeParty.memberCount}/{activeParty.maxMembers} in party</span>
                <span>•</span>
                <span>Code: <code style={{ color: "var(--tint-text)", fontWeight: 700 }}>{activeParty.inviteCode}</code></span>
              </div>
            </div>
          </div>

          <div style={{ display: "flex", gap: "0.4rem", alignItems: "center" }}>
            <button
              onClick={copyInvite}
              className="btn btn-secondary btn-sm"
              title={`Invite code: ${activeParty.inviteCode}`}
              style={{ fontSize: "0.72rem" }}
            >
              📋 Copy Code
            </button>
            {isHost ? (
              <button onClick={handleEndParty} className="btn btn-danger btn-sm" style={{ fontSize: "0.72rem" }}>
                🛑 End Party
              </button>
            ) : (
              <button onClick={handleLeaveParty} className="btn btn-secondary btn-sm" style={{ fontSize: "0.72rem" }}>
                🚪 Leave
              </button>
            )}
          </div>
        </div>

        {/* ── Main Layout: Left Synced Player & Controls, Right Chat & Voice ── */}
        <div style={{ display: "grid", gridTemplateColumns: "1fr 380px", gap: "1.25rem", minHeight: "580px" }}>
          {/* ── Column 1: Stream Player + Host Controls + Members ── */}
          <div style={{ display: "flex", flexDirection: "column", gap: "1rem" }}>
            {/* Synced Video Player Box */}
            <div style={{
              ...glassCard,
              padding: 0,
              overflow: "hidden",
              background: "var(--bg-secondary)",
              border: "1px solid rgba(var(--fg-rgb), 0.12)",
              boxShadow: "0 10px 40px rgba(0,0,0,0.6)",
              display: "flex",
              flexDirection: "column",
            }}>
              {/* Stream Title Bar Above Video */}
              <div style={{
                padding: "0.65rem 1rem",
                background: "rgba(15, 15, 22, 0.95)",
                borderBottom: "1px solid rgba(var(--fg-rgb), 0.08)",
                display: "flex",
                justifyContent: "space-between",
                alignItems: "center",
                flexWrap: "wrap",
                gap: "0.5rem",
              }}>
                <div style={{ display: "flex", alignItems: "center", gap: "0.6rem" }}>
                  <span className="badge badge-live" style={{ fontSize: "0.68rem" }}>● LIVE</span>
                  <div>
                    <h3 style={{ fontSize: "0.92rem", fontWeight: 800, color: "var(--label)", margin: 0 }}>
                      {currentStreamTitle}
                    </h3>
                    <div style={{ fontSize: "0.7rem", color: "var(--text-muted)" }}>
                      Streaming via @{currentCreatorName}
                    </div>
                  </div>
                </div>

                <div style={{ display: "flex", alignItems: "center", gap: "0.5rem" }}>
                  {isHost ? (
                    <>
                      <span className="badge" style={{
                        background: "color-mix(in srgb, var(--tint) 20%, transparent)",
                        color: "var(--tint-text)",
                        border: "1px solid color-mix(in srgb, var(--tint) 40%, transparent)",
                        fontSize: "0.68rem",
                        fontWeight: 700,
                      }}>
                        👑 Host (You control stream)
                      </span>
                      <button
                        onClick={() => {
                          fetchAvailableStreams();
                          setShowStreamSelectModal(true);
                        }}
                        className="btn btn-sm"
                        style={{
                          background: "var(--tint)",
                          color: "#fff",
                          border: "none",
                          fontSize: "0.72rem",
                          fontWeight: 700,
                          padding: "0.3rem 0.65rem",
                          cursor: "pointer",
                        }}
                      >
                        🔄 Select Stream
                      </button>
                    </>
                  ) : (
                    <span className="badge" style={{
                      background: "color-mix(in srgb, var(--system-green) 15%, transparent)",
                      color: "#4ade80",
                      border: "1px solid color-mix(in srgb, var(--system-green) 30%, transparent)",
                      fontSize: "0.68rem",
                      fontWeight: 700,
                    }}>
                      🔗 Synced with Host
                    </span>
                  )}
                </div>
              </div>

              {/* Video Player Display */}
              <div style={{
                position: "relative",
                width: "100%",
                paddingBottom: "56.25%", // 16:9 aspect ratio
                background: "#050508",
              }}>
                <video
                  ref={videoRef}
                  style={{
                    position: "absolute",
                    top: 0,
                    left: 0,
                    width: "100%",
                    height: "100%",
                    objectFit: "contain",
                  }}
                  playsInline
                  autoPlay
                  muted={isPlayerMuted}
                  controls={false}
                  onPlay={() => setIsPlaying(true)}
                  onPause={() => setIsPlaying(false)}
                />

                {/* Toast Notification Overlay */}
                {syncToast && (
                  <div style={{
                    position: "absolute",
                    top: "14px",
                    left: "50%",
                    transform: "translateX(-50%)",
                    background: "var(--bg-glass-heavy)",
                    border: "1px solid color-mix(in srgb, var(--tint) 60%, transparent)",
                    boxShadow: "0 8px 24px rgba(0,0,0,0.7)",
                    borderRadius: "20px",
                    padding: "0.35rem 0.9rem",
                    color: "var(--label)",
                    fontSize: "0.78rem",
                    fontWeight: 600,
                    zIndex: 20,
                    pointerEvents: "none",
                  }}>
                    {syncToast}
                  </div>
                )}
              </div>

              {/* Synchronized Playback Control Toolbar */}
              <div style={{
                padding: "0.6rem 1rem",
                background: "rgba(15, 15, 22, 0.95)",
                borderTop: "1px solid rgba(var(--fg-rgb), 0.08)",
                display: "flex",
                justifyContent: "space-between",
                alignItems: "center",
                flexWrap: "wrap",
                gap: "0.5rem",
              }}>
                <div style={{ display: "flex", alignItems: "center", gap: "0.5rem" }}>
                  {isHost ? (
                    <>
                      <button
                        onClick={isPlaying ? handleHostPause : handleHostPlay}
                        className="btn btn-sm btn-primary"
                        style={{
                          fontSize: "0.75rem",
                          padding: "0.3rem 0.75rem",
                          background: isPlaying ? "color-mix(in srgb, var(--system-red) 20%, transparent)" : "linear-gradient(135deg, var(--tint) 0%, var(--tint) 100%)",
                          borderColor: isPlaying ? "color-mix(in srgb, var(--system-red) 40%, transparent)" : "transparent",
                        }}
                      >
                        {isPlaying ? "⏸️ Pause Party" : "▶️ Play Party"}
                      </button>
                      <button
                        onClick={() => {
                          if (videoRef.current) {
                            handleHostSeek(Math.max(0, videoRef.current.currentTime - 10));
                          }
                        }}
                        className="btn btn-sm btn-secondary"
                        style={{ fontSize: "0.72rem", padding: "0.3rem 0.5rem" }}
                        title="Seek backward 10s"
                      >
                        ⏪ -10s
                      </button>
                      <button
                        onClick={() => {
                          if (videoRef.current) {
                            handleHostSeek(videoRef.current.currentTime + 10);
                          }
                        }}
                        className="btn btn-sm btn-secondary"
                        style={{ fontSize: "0.72rem", padding: "0.3rem 0.5rem" }}
                        title="Seek forward 10s"
                      >
                        ⏩ +10s
                      </button>
                      <button
                        onClick={handleForceSync}
                        className="btn btn-sm btn-secondary"
                        style={{ fontSize: "0.72rem", padding: "0.3rem 0.6rem" }}
                        title="Force align all members to current time"
                      >
                        🔄 Force Sync
                      </button>
                    </>
                  ) : (
                    <div style={{ fontSize: "0.75rem", color: "var(--text-secondary)", display: "flex", alignItems: "center", gap: "0.4rem" }}>
                      <span>{isPlaying ? "▶️ Playing" : "⏸️ Paused by Host"}</span>
                      <span>•</span>
                      <span>Playback synced with host</span>
                    </div>
                  )}
                </div>

                <div style={{ display: "flex", alignItems: "center", gap: "0.5rem" }}>
                  <button
                    onClick={() => {
                      if (videoRef.current) {
                        const newMuted = !isPlayerMuted;
                        setIsPlayerMuted(newMuted);
                        videoRef.current.muted = newMuted;
                      }
                    }}
                    className="btn btn-sm btn-secondary"
                    style={{ fontSize: "0.72rem", padding: "0.3rem 0.6rem" }}
                  >
                    {isPlayerMuted ? "🔇 Unmute Audio" : "🔊 Audio On"}
                  </button>

                  {/* ABR Quality Selector */}
                  <div style={{ position: "relative" }}>
                    <button
                      onClick={() => setQualityDropdownOpen((v) => !v)}
                      className="btn btn-sm btn-secondary"
                      style={{
                        fontSize: "0.72rem",
                        padding: "0.3rem 0.6rem",
                        display: "flex",
                        alignItems: "center",
                        gap: "4px",
                      }}
                      title="Select Video Quality"
                    >
                      <span>⚙</span>
                      <span>{selectedQuality === "auto" ? `Auto (${activeQualityLabel})` : selectedQuality}</span>
                    </button>

                    {qualityDropdownOpen && (
                      <div className="lg-glass"
                        style={{
                          position: "absolute",
                          bottom: "calc(100% + 6px)",
                          right: 0,
                          borderRadius: "var(--radius-sm)",
                          padding: "6px",
                          minWidth: "120px",
                          zIndex: 50,
                          display: "flex",
                          flexDirection: "column",
                          gap: "3px",
                        }}
                      >
                        <button
                          onClick={() => handleQualityChange("auto")}
                          style={{
                            background: selectedQuality === "auto" ? "color-mix(in srgb, var(--tint) 25%, transparent)" : "transparent",
                            color: selectedQuality === "auto" ? "#a78bfa" : "#e2e8f0",
                            border: "none",
                            borderRadius: "var(--radius-xs)",
                            padding: "6px 10px",
                            fontSize: "0.75rem",
                            fontWeight: selectedQuality === "auto" ? 700 : 500,
                            textAlign: "left",
                            cursor: "pointer",
                            display: "flex",
                            justifyContent: "space-between",
                            alignItems: "center",
                          }}
                        >
                          <span>Auto</span>
                          {selectedQuality === "auto" && <span>✓</span>}
                        </button>
                        {(availableQualities.length > 0 ? availableQualities : ["1080p", "720p", "480p", "360p"]).map((q) => (
                          <button
                            key={q}
                            onClick={() => handleQualityChange(q)}
                            style={{
                              background: selectedQuality === q ? "color-mix(in srgb, var(--tint) 25%, transparent)" : "transparent",
                              color: selectedQuality === q ? "#a78bfa" : "#e2e8f0",
                              border: "none",
                              borderRadius: "var(--radius-xs)",
                              padding: "6px 10px",
                              fontSize: "0.75rem",
                              fontWeight: selectedQuality === q ? 700 : 500,
                              textAlign: "left",
                              cursor: "pointer",
                              display: "flex",
                              justifyContent: "space-between",
                              alignItems: "center",
                            }}
                          >
                            <span>{q}</span>
                            {selectedQuality === q && <span>✓</span>}
                          </button>
                        ))}
                      </div>
                    )}
                  </div>

                  <button
                    onClick={() => {
                      if (videoRef.current) {
                        if (document.fullscreenElement) {
                          document.exitFullscreen().catch(() => {});
                        } else {
                          videoRef.current.requestFullscreen().catch(() => {});
                        }
                      }
                    }}
                    className="btn btn-sm btn-secondary"
                    style={{ fontSize: "0.72rem", padding: "0.3rem 0.5rem" }}
                    title="Fullscreen"
                  >
                    ⛶
                  </button>
                </div>
              </div>
            </div>

            {/* Voice Chat & Participants Row */}
            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "1rem" }}>
              {/* Voice Chat Panel */}
              <div style={{
                ...glassCard,
                background: isVoiceConnected
                  ? "linear-gradient(135deg, color-mix(in srgb, var(--system-green) 8%, transparent) 0%, rgba(20, 20, 28, 0.75) 100%)"
                  : "rgba(20, 20, 28, 0.75)",
                border: isVoiceConnected ? "1px solid color-mix(in srgb, var(--system-green) 30%, transparent)" : "1px solid rgba(var(--fg-rgb), 0.07)",
              }}>
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "0.6rem" }}>
                  <h4 style={{ fontSize: "0.85rem", fontWeight: 700, margin: 0, display: "flex", alignItems: "center", gap: "0.35rem" }}>
                    🎙️ Voice Chat
                    {isVoiceConnected && (
                      <span style={{
                        width: 8, height: 8, borderRadius: "50%",
                        background: "#4ade80",
                        boxShadow: "0 0 8px rgba(74, 222, 128, 0.6)",
                        display: "inline-block",
                      }} />
                    )}
                  </h4>
                </div>

                {activeParty.voiceEnabled ? (
                  <div>
                    {!isVoiceConnected ? (
                      <button
                        onClick={connectVoice}
                        className="btn btn-primary btn-sm"
                        style={{
                          background: "linear-gradient(135deg, var(--system-green) 0%, var(--system-green) 100%)",
                          border: "none",
                          width: "100%",
                          fontSize: "0.78rem",
                          fontWeight: 700,
                        }}
                      >
                        🎙️ Join Voice Chat
                      </button>
                    ) : (
                      <div style={{ display: "flex", gap: "0.4rem" }}>
                        <button
                          onClick={toggleMute}
                          className={`btn btn-sm ${isMuted ? "btn-secondary" : "btn-primary"}`}
                          style={{
                            flex: 1,
                            background: isMuted
                              ? "color-mix(in srgb, var(--system-red) 15%, transparent)"
                              : "linear-gradient(135deg, var(--system-green) 0%, #16a34a 100%)",
                            border: isMuted ? "1px solid color-mix(in srgb, var(--system-red) 30%, transparent)" : "none",
                            color: isMuted ? "#f87171" : "#fff",
                            fontSize: "0.75rem",
                          }}
                        >
                          {isMuted ? "🔇 Muted" : "🎙️ Speaking"}
                        </button>
                        <button
                          onClick={disconnectVoice}
                          className="btn btn-danger btn-sm"
                          style={{ fontSize: "0.72rem", padding: "0.3rem 0.5rem" }}
                          title="Disconnect from voice"
                        >
                          ✕
                        </button>
                      </div>
                    )}
                  </div>
                ) : (
                  <p style={{ fontSize: "0.75rem", color: "var(--text-muted)", margin: 0 }}>Voice disabled for this party.</p>
                )}
              </div>

              {/* Participants Compact List */}
              <div style={{ ...glassCard }}>
                <h4 style={{ fontSize: "0.85rem", fontWeight: 700, margin: "0 0 0.5rem 0" }}>
                  👥 Members ({activeParty.memberCount})
                </h4>
                <div style={{ display: "flex", flexWrap: "wrap", gap: "0.4rem", maxHeight: "110px", overflowY: "auto" }}>
                  {(activeParty.members || []).map((m: WatchPartyMemberDto) => {
                    const isMHost = m.userId === activeParty.hostId;
                    return (
                      <div
                        key={m.userId}
                        style={{
                          display: "inline-flex",
                          alignItems: "center",
                          gap: "0.3rem",
                          padding: "0.2rem 0.5rem",
                          borderRadius: "var(--radius-sm)",
                          background: isMHost ? "color-mix(in srgb, var(--tint) 15%, transparent)" : "rgba(var(--fg-rgb), 0.04)",
                          border: isMHost ? "1px solid color-mix(in srgb, var(--tint) 30%, transparent)" : "1px solid rgba(var(--fg-rgb), 0.05)",
                          fontSize: "0.72rem",
                        }}
                      >
                        <span style={{ fontWeight: 600, color: isMHost ? "var(--tint-text)" : "#fff" }}>
                          {m.displayName || m.username}
                        </span>
                        {isMHost && <span style={{ fontSize: "0.55rem", color: "#fbbf24" }}>👑</span>}
                        <span style={{ fontSize: "0.6rem" }}>{m.isMuted ? "🔇" : "🎙️"}</span>
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>
          </div>

          {/* ── Column 2: Scoped Party Chat ── */}
          <div style={{
            ...glassCard,
            display: "flex",
            flexDirection: "column",
            height: "100%",
            maxHeight: "720px",
            padding: "1rem",
          }}>
            <h3 style={{ fontSize: "0.9rem", fontWeight: 700, margin: "0 0 0.75rem 0", display: "flex", alignItems: "center", gap: "0.4rem" }}>
              💬 Party Chat
              <span style={{ fontSize: "0.68rem", color: "var(--text-muted)", fontWeight: 500 }}>
                (Room Only)
              </span>
            </h3>

            {/* Chat Messages */}
            <div style={{
              flex: 1,
              overflowY: "auto",
              display: "flex",
              flexDirection: "column",
              gap: "0.4rem",
              marginBottom: "0.75rem",
              padding: "0.5rem",
              background: "rgba(0,0,0,0.25)",
              borderRadius: 8,
              minHeight: "350px",
            }}>
              {chatMessages.length === 0 && (
                <div style={{
                  textAlign: "center", color: "var(--text-muted)", padding: "2rem",
                  fontSize: "0.85rem",
                  margin: "auto",
                }}>
                  <div style={{ fontSize: "2rem", marginBottom: "0.5rem" }}>💬</div>
                  Say hello to your watch party!
                </div>
              )}
              {chatMessages.map((msg) => (
                <div
                  key={msg.id}
                  style={{
                    padding: "0.35rem 0.5rem",
                    borderRadius: 6,
                    background: msg.isSystem
                      ? "color-mix(in srgb, var(--tint) 8%, transparent)"
                      : msg.userId === user?.id
                      ? "color-mix(in srgb, var(--tint) 10%, transparent)"
                      : "transparent",
                    borderLeft: msg.isSystem ? "2px solid var(--tint-text)" : "none",
                  }}
                >
                  {msg.isSystem ? (
                    <span style={{ fontSize: "0.75rem", color: "var(--tint-text)", fontStyle: "italic" }}>
                      {msg.message}
                    </span>
                  ) : (
                    <div style={{ fontSize: "0.8rem" }}>
                      <span style={{
                        fontWeight: 700,
                        color: msg.userId === user?.id ? "var(--tint-text)" : "#e2e8f0",
                        marginRight: "0.4rem",
                      }}>
                        {msg.displayName || msg.username}
                        <span style={{
                          fontSize: "0.62rem", fontWeight: 500,
                          color: "var(--text-muted)", marginLeft: "0.25rem",
                        }}>
                          Lv.{msg.level}
                        </span>
                      </span>
                      <span style={{ color: "var(--text-secondary)", wordBreak: "break-word" }}>
                        {msg.message}
                      </span>
                    </div>
                  )}
                </div>
              ))}
              <div ref={chatEndRef} />
            </div>

            {/* Chat Input Bar */}
            <div style={{ display: "flex", gap: "0.4rem" }}>
              <input
                className="input-field"
                value={chatInput}
                onChange={(e) => setChatInput(e.target.value)}
                onKeyDown={(e) => e.key === "Enter" && handleSendChat()}
                placeholder="Type in party chat..."
                style={{ flex: 1, fontSize: "0.82rem" }}
              />
              <button
                onClick={handleSendChat}
                disabled={!chatInput.trim()}
                className="btn btn-primary btn-sm"
                style={{
                  background: "var(--tint)",
                  border: "none",
                  padding: "0.45rem 0.85rem",
                }}
              >
                Send
              </button>
            </div>
          </div>
        </div>

        {error && (
          <div style={{
            padding: "0.75rem 1rem",
            background: "color-mix(in srgb, var(--system-red) 12%, transparent)",
            border: "1px solid color-mix(in srgb, var(--system-red) 30%, transparent)",
            borderRadius: "var(--radius-md)",
            color: "#f87171",
            fontSize: "0.85rem",
          }}>{error}</div>
        )}

        {/* ── Host Change Stream Modal ── */}
        {showStreamSelectModal && (
          <div style={{
            WebkitBackdropFilter: "blur(8px)",
            position: "fixed",
            inset: 0,
            background: "rgba(0, 0, 0, 0.45)",
            backdropFilter: "blur(8px)",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            zIndex: 1000,
            padding: "1rem",
          }}>
            <div style={{
              background: "rgba(20, 20, 30, 0.98)",
              border: "1px solid color-mix(in srgb, var(--tint) 40%, transparent)",
              borderRadius: "var(--radius-lg)",
              padding: "1.75rem",
              maxWidth: "520px",
              width: "100%",
              maxHeight: "85vh",
              overflowY: "auto",
              boxShadow: "0 20px 50px rgba(0, 0, 0, 0.8), 0 0 30px color-mix(in srgb, var(--tint) 25%, transparent)",
            }}>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "1rem" }}>
                <div style={{ display: "flex", alignItems: "center", gap: "0.5rem" }}>
                  <span style={{ fontSize: "1.4rem" }}>🔄</span>
                  <h3 style={{ fontSize: "1.15rem", fontWeight: 800 }}>Select Stream for Party</h3>
                </div>
                <button
                  onClick={() => setShowStreamSelectModal(false)}
                  className="btn btn-secondary btn-sm"
                  style={{ padding: "0.2rem 0.5rem" }}
                >✕</button>
              </div>

              <p style={{ color: "var(--text-secondary)", fontSize: "0.82rem", marginBottom: "1rem" }}>
                Choose any broadcast to switch the party view in real time. All participants will stay synchronized.
              </p>

              {/* Stream List */}
              <div style={{ display: "flex", flexDirection: "column", gap: "0.6rem", marginBottom: "1.25rem" }}>
                {availableStreams.map((s) => {
                  const isCurrent = currentStreamId === s.id;
                  return (
                    <div
                      key={s.id}
                      onClick={() => !streamUpdating && handleSelectStream(s)}
                      style={{
                        display: "flex",
                        alignItems: "center",
                        justifyContent: "space-between",
                        padding: "0.75rem",
                        borderRadius: "var(--radius-md)",
                        background: isCurrent ? "color-mix(in srgb, var(--tint) 15%, transparent)" : "rgba(var(--fg-rgb), 0.03)",
                        border: isCurrent ? "1px solid color-mix(in srgb, var(--tint) 50%, transparent)" : "1px solid rgba(var(--fg-rgb), 0.07)",
                        cursor: "pointer",
                        transition: "all 0.15s ease",
                      }}
                      onMouseEnter={(e) => {
                        (e.currentTarget as HTMLDivElement).style.borderColor = "color-mix(in srgb, var(--tint) 60%, transparent)";
                      }}
                      onMouseLeave={(e) => {
                        (e.currentTarget as HTMLDivElement).style.borderColor = isCurrent
                          ? "color-mix(in srgb, var(--tint) 50%, transparent)"
                          : "rgba(var(--fg-rgb), 0.07)";
                      }}
                    >
                      <div style={{ display: "flex", alignItems: "center", gap: "0.6rem", minWidth: 0 }}>
                        <span style={{ fontSize: "1.3rem" }}>📺</span>
                        <div style={{ minWidth: 0 }}>
                          <div style={{ fontSize: "0.85rem", fontWeight: 700, color: "var(--label)", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                            {s.title}
                          </div>
                          <div style={{ fontSize: "0.7rem", color: "var(--text-muted)" }}>
                            @{s.creator?.displayName || s.creator?.username || "creator"} • {s.streamCategory || "LIVE"}
                          </div>
                        </div>
                      </div>

                      <div style={{ display: "flex", alignItems: "center", gap: "0.4rem" }}>
                        {isCurrent ? (
                          <span className="badge" style={{ background: "color-mix(in srgb, var(--tint) 30%, transparent)", color: "var(--tint-text)", fontSize: "0.68rem" }}>
                            Currently Playing
                          </span>
                        ) : (
                          <button
                            className="btn btn-primary btn-sm"
                            style={{ fontSize: "0.72rem", padding: "0.25rem 0.6rem" }}
                            disabled={streamUpdating}
                          >
                            Select
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>

              {/* Custom Stream Input Option */}
              <div style={{
                background: "rgba(var(--fg-rgb), 0.02)",
                border: "1px dashed rgba(var(--fg-rgb), 0.1)",
                borderRadius: "var(--radius-md)",
                padding: "0.85rem",
              }}>
                <label style={{ fontSize: "0.75rem", fontWeight: 600, color: "var(--text-secondary)", display: "block", marginBottom: "0.4rem" }}>
                  Or watch a live channel by name:
                </label>
                <div style={{ display: "flex", gap: "0.4rem" }}>
                  <input
                    className="input-field"
                    value={customStreamId}
                    onChange={(e) => setCustomStreamId(e.target.value)}
                    placeholder="channel username"
                    style={{ flex: 1, fontSize: "0.8rem" }}
                  />
                  <button
                    onClick={handleSelectCustomStream}
                    disabled={!customStreamId.trim() || streamUpdating}
                    className="btn btn-secondary btn-sm"
                  >
                    Load Stream
                  </button>
                </div>
              </div>
            </div>
          </div>
        )}
      </div>
    );
  }

  // ── Lobby View ──
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: "1.5rem" }}>
      {/* Hero Section */}
      <div style={{
        ...glassCard,
        background: "var(--bg-secondary)",
        border: "1px solid rgba(var(--fg-rgb), 0.08)",
        position: "relative",
        overflow: "hidden",
      }}>
        <div style={{ position: "relative", zIndex: 1 }}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", flexWrap: "wrap", gap: "1rem" }}>
            <div>
              <h2 style={{ fontSize: "1.5rem", fontWeight: 800, marginBottom: "0.4rem", letterSpacing: "-0.02em" }}>
                🎭 Watch Parties
              </h2>
              <p style={{ color: "var(--text-secondary)", fontSize: "0.9rem", maxWidth: "550px" }}>
                Watch streams together with friends in real-time. Pick any stream, chat together, jump on voice, and keep playback completely synchronized.
              </p>
            </div>
            <div style={{ display: "flex", gap: "0.5rem" }}>
              <button
                onClick={() => {
                  fetchAvailableStreams();
                  setShowCreateModal(true);
                }}
                className="btn btn-primary"
                style={{
                  background: "var(--tint)",
                  border: "none",
                  fontWeight: 700,
                }}
              >
                ✨ Create Party
              </button>
              <button onClick={fetchParties} className="btn btn-secondary btn-sm" style={{ fontSize: "0.78rem" }}>
                🔄 Refresh
              </button>
            </div>
          </div>
        </div>
      </div>

      {error && (
        <div style={{
          padding: "0.75rem 1rem",
          background: "color-mix(in srgb, var(--system-red) 12%, transparent)",
          border: "1px solid color-mix(in srgb, var(--system-red) 30%, transparent)",
          borderRadius: "var(--radius-md)",
          color: "#f87171", fontSize: "0.85rem",
        }}>{error}</div>
      )}

      {/* Join by Invite Code */}
      <div style={{ ...glassCard, padding: "1rem 1.5rem" }}>
        <h3 style={{ fontSize: "0.9rem", fontWeight: 700, marginBottom: "0.6rem" }}>🔗 Join by Invite Code</h3>
        <div style={{ display: "flex", gap: "0.5rem" }}>
          <input
            className="input-field"
            value={inviteCode}
            onChange={(e) => setInviteCode(e.target.value)}
            onKeyDown={(e) => e.key === "Enter" && handleJoinByInvite()}
            placeholder="Paste invite code..."
            style={{ flex: 1, fontSize: "0.85rem" }}
          />
          <button
            onClick={handleJoinByInvite}
            disabled={!inviteCode.trim() || loading}
            className="btn btn-secondary btn-sm"
          >
            Join
          </button>
        </div>
      </div>

      {/* My Active Parties */}
      {myParties.length > 0 && (
        <div>
          <h3 style={{ fontSize: "1rem", fontWeight: 700, marginBottom: "0.75rem", display: "flex", alignItems: "center", gap: "0.4rem" }}>
            🏠 Your Active Parties
          </h3>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(320px, 1fr))", gap: "1rem" }}>
            {myParties.map((party) => (
              <PartyCard key={party.id} party={party} onJoin={(id) => handleJoinParty(id)} userId={user?.id} />
            ))}
          </div>
        </div>
      )}

      {/* Public Parties */}
      <div>
        <h3 style={{ fontSize: "1rem", fontWeight: 700, marginBottom: "0.75rem", display: "flex", alignItems: "center", gap: "0.4rem" }}>
          🌐 Public Parties
          {loading && <span style={{ fontSize: "0.75rem", color: "var(--text-muted)" }}>Loading...</span>}
        </h3>

        {parties.length === 0 ? (
          <div style={{
            ...glassCard,
            textAlign: "center", padding: "2.5rem",
            color: "var(--text-muted)", fontSize: "0.9rem",
          }}>
            <div style={{ fontSize: "2.5rem", marginBottom: "0.75rem" }}>🎭</div>
            <p>No active public parties right now.</p>
            <p style={{ fontSize: "0.8rem", marginTop: "0.3rem" }}>Be the first to create one!</p>
          </div>
        ) : (
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(320px, 1fr))", gap: "1rem" }}>
            {parties.map((party) => (
              <PartyCard key={party.id} party={party} onJoin={(id) => handleJoinParty(id)} userId={user?.id} />
            ))}
          </div>
        )}
      </div>

      {/* Create Party Modal */}
      {showCreateModal && (
        <div
          style={{
            WebkitBackdropFilter: "blur(8px)",
            position: "fixed", inset: 0, background: "rgba(0, 0, 0, 0.45)",
            backdropFilter: "blur(8px)", zIndex: 100,
            display: "flex", alignItems: "center", justifyContent: "center",
            padding: "1rem",
          }}
          onClick={() => setShowCreateModal(false)}
        >
          <div
            style={{
              ...glassCard,
              width: "100%",
              maxWidth: "480px",
              background: "var(--bg-glass-heavy)",
              border: "1px solid color-mix(in srgb, var(--tint) 35%, transparent)",
              boxShadow: "0 20px 50px rgba(0, 0, 0, 0.8), 0 0 30px color-mix(in srgb, var(--tint) 25%, transparent)",
            }}
            onClick={(e) => e.stopPropagation()}
          >
            <h2 style={{ fontSize: "1.2rem", fontWeight: 800, marginBottom: "1rem" }}>
              ✨ Create Watch Party
            </h2>

            <div style={{ display: "flex", flexDirection: "column", gap: "0.85rem" }}>
              <div>
                <label style={{ fontSize: "0.78rem", color: "var(--text-secondary)", display: "block", marginBottom: "0.3rem" }}>
                  Party Name *
                </label>
                <input
                  className="input-field"
                  value={newPartyName}
                  onChange={(e) => setNewPartyName(e.target.value)}
                  placeholder="e.g. Valorant Watch Together"
                  maxLength={60}
                />
              </div>

              <div>
                <label style={{ fontSize: "0.78rem", color: "var(--text-secondary)", display: "block", marginBottom: "0.3rem" }}>
                  Stream to Watch
                </label>
                <select
                  className="input-field"
                  value={newPartyStreamId}
                  onChange={(e) => setNewPartyStreamId(e.target.value)}
                  style={{ fontSize: "0.85rem" }}
                >
                  {availableStreams.map((s) => (
                    <option key={s.id} value={s.id}>
                      📺 {s.title} (@{s.creator?.displayName || s.creator?.username || "creator"})
                    </option>
                  ))}
                  <option value="main">📺 Main Channel (Default)</option>
                </select>
              </div>

              <div>
                <label style={{ fontSize: "0.78rem", color: "var(--text-secondary)", display: "block", marginBottom: "0.3rem" }}>
                  Description (optional)
                </label>
                <textarea
                  className="input-field"
                  rows={2}
                  value={newPartyDesc}
                  onChange={(e) => setNewPartyDesc(e.target.value)}
                  placeholder="What's this party about?"
                  maxLength={200}
                  style={{ resize: "none" }}
                />
              </div>

              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "0.75rem" }}>
                <div>
                  <label style={{ fontSize: "0.78rem", color: "var(--text-secondary)", display: "block", marginBottom: "0.3rem" }}>
                    Max Members
                  </label>
                  <select
                    className="input-field"
                    value={newPartyMaxMembers}
                    onChange={(e) => setNewPartyMaxMembers(parseInt(e.target.value, 10))}
                    style={{ fontSize: "0.85rem" }}
                  >
                    {[2, 4, 6, 8, 10, 15, 20].map((n) => (
                      <option key={n} value={n}>{n} people</option>
                    ))}
                  </select>
                </div>

                <div style={{ display: "flex", flexDirection: "column", gap: "0.5rem", paddingTop: "1.2rem" }}>
                  <label style={{
                    display: "flex", alignItems: "center", gap: "0.4rem", fontSize: "0.82rem",
                    cursor: "pointer",
                  }}>
                    <input
                      type="checkbox"
                      checked={newPartyPublic}
                      onChange={(e) => setNewPartyPublic(e.target.checked)}
                      style={{ width: 16, height: 16, accentColor: "var(--tint)" }}
                    />
                    Public party
                  </label>
                  <label style={{
                    display: "flex", alignItems: "center", gap: "0.4rem", fontSize: "0.82rem",
                    cursor: "pointer",
                  }}>
                    <input
                      type="checkbox"
                      checked={newPartyVoice}
                      onChange={(e) => setNewPartyVoice(e.target.checked)}
                      style={{ width: 16, height: 16, accentColor: "var(--tint)" }}
                    />
                    Enable voice chat
                  </label>
                </div>
              </div>
            </div>

            <div style={{ display: "flex", gap: "0.5rem", marginTop: "1.25rem", justifyContent: "flex-end" }}>
              <button onClick={() => setShowCreateModal(false)} className="btn btn-secondary btn-sm">
                Cancel
              </button>
              <button
                onClick={handleCreateParty}
                disabled={!newPartyName.trim() || loading}
                className="btn btn-primary btn-sm"
                style={{
                  background: "var(--tint)",
                  border: "none",
                }}
              >
                {loading ? "Creating..." : "Create Party"}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

// ── Party Card Sub-component with Stream Info ──
function PartyCard({
  party,
  onJoin,
  userId,
}: {
  party: WatchPartyDto;
  onJoin: (id: string) => void;
  userId?: string;
}) {
  const isHost = party.hostId === userId;
  const isMember = party.members.some((m: WatchPartyMemberDto) => m.userId === userId);
  const isFull = party.memberCount >= party.maxMembers;

  return (
    <div
      style={{
        background: "var(--surface)",
        border: isHost
          ? "1px solid color-mix(in srgb, var(--tint) 35%, transparent)"
          : "1px solid rgba(var(--fg-rgb), 0.07)",
        borderRadius: 12,
        padding: "1.25rem",
        cursor: "pointer",
        transition: "all 0.2s ease",
      }}
      onClick={() => onJoin(party.id)}
      onMouseEnter={(e) => {
        (e.currentTarget as HTMLDivElement).style.borderColor = "color-mix(in srgb, var(--tint) 50%, transparent)";
        (e.currentTarget as HTMLDivElement).style.transform = "translateY(-2px)";
      }}
      onMouseLeave={(e) => {
        (e.currentTarget as HTMLDivElement).style.borderColor = isHost
          ? "color-mix(in srgb, var(--tint) 35%, transparent)"
          : "rgba(var(--fg-rgb), 0.07)";
        (e.currentTarget as HTMLDivElement).style.transform = "none";
      }}
    >
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", marginBottom: "0.5rem" }}>
        <div>
          <h4 style={{ fontSize: "1rem", fontWeight: 700, marginBottom: "0.2rem" }}>
            {party.name}
          </h4>
          {party.description && (
            <p style={{ fontSize: "0.78rem", color: "var(--text-muted)", lineHeight: "1.4" }}>
              {party.description}
            </p>
          )}
        </div>
        <div style={{ display: "flex", gap: "0.3rem", alignItems: "center" }}>
          {party.voiceEnabled && (
            <span title="Voice chat enabled" style={{ fontSize: "0.75rem" }}>🎙️</span>
          )}
          {!party.isPublic && (
            <span title="Private party" style={{ fontSize: "0.75rem" }}>🔒</span>
          )}
        </div>
      </div>

      {/* Stream badge */}
      {party.stream ? (
        <div style={{
          display: "flex",
          alignItems: "center",
          gap: "0.4rem",
          background: "rgba(var(--fg-rgb), 0.04)",
          padding: "0.3rem 0.5rem",
          borderRadius: "var(--radius-sm)",
          marginBottom: "0.6rem",
          fontSize: "0.74rem",
        }}>
          <span>📺</span>
          <span style={{ fontWeight: 600, color: "var(--label)", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
            {party.stream.title}
          </span>
          <span className="badge badge-live" style={{ fontSize: "0.55rem", padding: "1px 4px", marginLeft: "auto" }}>LIVE</span>
        </div>
      ) : party.streamId ? (
        <div style={{
          display: "flex",
          alignItems: "center",
          gap: "0.4rem",
          background: "rgba(var(--fg-rgb), 0.04)",
          padding: "0.3rem 0.5rem",
          borderRadius: "var(--radius-sm)",
          marginBottom: "0.6rem",
          fontSize: "0.74rem",
          color: "var(--text-secondary)",
        }}>
          <span>📺</span>
          <span>Stream #{party.streamId}</span>
        </div>
      ) : null}

      {/* Host info */}
      <div style={{
        display: "flex", alignItems: "center", gap: "0.4rem",
        fontSize: "0.78rem", color: "var(--text-secondary)",
        marginBottom: "0.6rem",
      }}>
        <div style={{
          width: 18, height: 18, borderRadius: "50%",
          background: "var(--tint)",
          display: "flex", alignItems: "center", justifyContent: "center",
          fontSize: "0.6rem", fontWeight: 700, color: "#fff",
        }}>
          {party.hostDisplayName.charAt(0).toUpperCase()}
        </div>
        <span>{party.hostDisplayName}</span>
      </div>

      {/* Members preview + Join button */}
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
        <div style={{ display: "flex", alignItems: "center" }}>
          {/* Stacked avatars */}
          <div style={{ display: "flex", marginLeft: 0 }}>
            {party.members.slice(0, 5).map((m: WatchPartyMemberDto, i: number) => (
              <div
                key={m.userId}
                style={{
                  width: 22, height: 22, borderRadius: "50%",
                  background: `hsl(${(i * 70 + 260) % 360}, 60%, 55%)`,
                  display: "flex", alignItems: "center", justifyContent: "center",
                  fontSize: "0.6rem", fontWeight: 700, color: "var(--label)",
                  border: "2px solid rgba(20, 20, 28, 0.9)",
                  marginLeft: i > 0 ? "-8px" : 0,
                  zIndex: 5 - i,
                  position: "relative",
                }}
                title={m.displayName || m.username}
              >
                {(m.displayName || m.username).charAt(0).toUpperCase()}
              </div>
            ))}
          </div>
          <span style={{ fontSize: "0.75rem", color: "var(--text-muted)", marginLeft: "0.4rem" }}>
            {party.memberCount}/{party.maxMembers}
          </span>
        </div>

        <button
          className={`btn btn-sm ${isMember ? "btn-primary" : "btn-secondary"}`}
          style={{
            fontSize: "0.72rem",
            padding: "0.25rem 0.6rem",
            ...(isMember ? {
              background: "var(--tint)",
              border: "none",
            } : {}),
          }}
          disabled={isFull && !isMember}
          onClick={(e) => {
            e.stopPropagation();
            onJoin(party.id);
          }}
        >
          {isMember ? "Rejoin" : isFull ? "Full" : "Join"}
        </button>
      </div>
    </div>
  );
}
