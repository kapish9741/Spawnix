"use client";

import React, { useState, useEffect, useCallback } from "react";
import { api } from "../../lib/api";

const STREAM_CATEGORIES = [
  { value: "GAMING",        label: "Gaming",        icon: "🎮" },
  { value: "ASMR",          label: "ASMR",           icon: "🎧" },
  { value: "IRL",           label: "IRL",             icon: "📷" },
  { value: "MUSIC",         label: "Music",          icon: "🎵" },
  { value: "SPORTS",        label: "Sports",         icon: "⚽" },
  { value: "CREATIVE",      label: "Creative",       icon: "🎨" },
  { value: "TALK",          label: "Talk Show",      icon: "🎙️" },
  { value: "EDUCATION",     label: "Education",      icon: "📚" },
  { value: "COOKING",       label: "Cooking",        icon: "🍳" },
  { value: "TRAVEL",        label: "Travel",         icon: "✈️" },
  { value: "TECH",          label: "Technology",     icon: "💻" },
  { value: "JUST_CHATTING", label: "Just Chatting",  icon: "💬" },
];

interface ScheduledStreamsProps {
  user: any;
  token: string | null;
}

export function ScheduledStreams({ token }: ScheduledStreamsProps) {
  const [scheduled, setScheduled] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [showForm, setShowForm] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [cancelling, setCancelling] = useState<string | null>(null);

  // Form state
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [thumbnail, setThumbnail] = useState("");
  const [category, setCategory] = useState("JUST_CHATTING");
  const [scheduledAt, setScheduledAt] = useState("");

  const loadScheduled = useCallback(async () => {
    if (!token) return;
    setLoading(true);
    const res = await api.dashboard.getScheduled(token);
    setLoading(false);
    if (res.success && Array.isArray(res.data)) setScheduled(res.data);
  }, [token]);

  useEffect(() => { loadScheduled(); }, [loadScheduled]);

  const handleSchedule = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!token || !title || !scheduledAt) return;
    setSubmitting(true);
    const res = await api.dashboard.scheduleStream(token, { title, description, thumbnailUrl: thumbnail, streamCategory: category, scheduledAt });
    setSubmitting(false);
    if (res.success) {
      setTitle(""); setDescription(""); setThumbnail(""); setCategory("JUST_CHATTING"); setScheduledAt("");
      setShowForm(false);
      loadScheduled();
    }
  };

  const handleCancel = async (id: string) => {
    if (!token) return;
    if (!confirm("Cancel this scheduled stream?")) return;
    setCancelling(id);
    await api.dashboard.cancelScheduled(token, id);
    setCancelling(null);
    loadScheduled();
  };

  const formatDate = (d: string) => {
    const dt = new Date(d);
    return dt.toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric" }) +
           " at " +
           dt.toLocaleTimeString("en-US", { hour: "2-digit", minute: "2-digit" });
  };

  const timeUntil = (d: string) => {
    const ms = new Date(d).getTime() - Date.now();
    if (ms < 0) return "Overdue";
    const hours = Math.floor(ms / 3600000);
    const days  = Math.floor(hours / 24);
    if (days > 0) return `In ${days}d ${hours % 24}h`;
    return `In ${hours}h ${Math.floor((ms % 3600000) / 60000)}m`;
  };

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: "1.5rem", animation: "slide-up 0.3s ease" }}>
      {/* Header */}
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
        <div>
          <h1 style={{ fontSize: "1.6rem", fontWeight: 800, letterSpacing: "-0.03em", marginBottom: "0.25rem" }}>
            📅 Scheduled Streams
          </h1>
          <p style={{ color: "var(--text-secondary)", fontSize: "0.875rem" }}>
            Plan your upcoming broadcasts
          </p>
        </div>
        <button className="btn btn-red" onClick={() => setShowForm((v) => !v)}>
          {showForm ? "✕ Cancel" : "+ Schedule Stream"}
        </button>
      </div>

      {/* Schedule Form */}
      {showForm && (
        <form className="card card-red" onSubmit={handleSchedule} style={{ display: "flex", flexDirection: "column", gap: "1rem", animation: "slide-up 0.25s ease" }}>
          <h2 style={{ fontSize: "1rem", fontWeight: 700 }}>New Scheduled Stream</h2>

          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "1rem" }}>
            <div>
              <label className="form-label" htmlFor="sched-title">Title *</label>
              <input id="sched-title" className="input-field" value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Stream title" required />
            </div>
            <div>
              <label className="form-label" htmlFor="sched-date">Date & Time *</label>
              <input id="sched-date" className="input-field" type="datetime-local" value={scheduledAt} onChange={(e) => setScheduledAt(e.target.value)} required min={new Date().toISOString().slice(0, 16)} />
            </div>
          </div>

          <div>
            <label className="form-label" htmlFor="sched-desc">Description</label>
            <textarea id="sched-desc" className="input-field" value={description} onChange={(e) => setDescription(e.target.value)} placeholder="What will you be doing?" rows={2} />
          </div>

          <div>
            <label className="form-label" htmlFor="sched-thumb">Thumbnail URL</label>
            <input id="sched-thumb" className="input-field" value={thumbnail} onChange={(e) => setThumbnail(e.target.value)} placeholder="https://..." />
          </div>

          <div>
            <label className="form-label">Category</label>
            <div style={{ display: "flex", flexWrap: "wrap", gap: "0.4rem" }}>
              {STREAM_CATEGORIES.map((cat) => (
                <button type="button" key={cat.value} className={`category-chip${category === cat.value ? " selected" : ""}`} onClick={() => setCategory(cat.value)}>
                  <span>{cat.icon}</span><span>{cat.label}</span>
                </button>
              ))}
            </div>
          </div>

          <div style={{ display: "flex", gap: "0.75rem" }}>
            <button type="submit" className="btn btn-red" disabled={submitting}>
              {submitting ? "Scheduling..." : "📅 Schedule Stream"}
            </button>
            <button type="button" className="btn btn-secondary" onClick={() => setShowForm(false)}>Cancel</button>
          </div>
        </form>
      )}

      {/* Scheduled List */}
      {loading ? (
        <div className="card" style={{ textAlign: "center", padding: "2.5rem", color: "var(--text-muted)" }}>
          Loading scheduled streams...
        </div>
      ) : scheduled.length === 0 ? (
        <div className="card" style={{ textAlign: "center", padding: "3rem" }}>
          <div style={{ fontSize: "3rem", marginBottom: "1rem" }}>📅</div>
          <div style={{ fontWeight: 700, marginBottom: "0.5rem" }}>No upcoming streams scheduled</div>
          <p style={{ color: "var(--text-secondary)", fontSize: "0.875rem" }}>
            Schedule your next broadcast to notify your followers in advance.
          </p>
        </div>
      ) : (
        <div style={{ display: "flex", flexDirection: "column", gap: "0.75rem" }}>
          {scheduled.map((s) => {
            const cat = STREAM_CATEGORIES.find((c) => c.value === s.streamCategory);
            return (
              <div key={s.id} className="card" style={{
                display: "grid",
                gridTemplateColumns: s.thumbnailUrl ? "80px 1fr auto" : "1fr auto",
                alignItems: "center",
                gap: "1rem",
                padding: "1rem 1.25rem",
              }}>
                {s.thumbnailUrl && (
                  <div className="stream-thumb">
                    <img src={s.thumbnailUrl} alt={s.title} style={{ width: "100%", height: "100%", objectFit: "cover" }} onError={(e) => { (e.target as HTMLImageElement).style.display = "none"; }} />
                  </div>
                )}
                <div style={{ minWidth: 0 }}>
                  <div style={{ fontWeight: 700, fontSize: "0.95rem", marginBottom: "0.3rem", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                    {s.title}
                  </div>
                  <div style={{ display: "flex", gap: "0.75rem", flexWrap: "wrap", alignItems: "center" }}>
                    {cat && <span className="category-chip selected" style={{ fontSize: "0.72rem", padding: "0.2rem 0.55rem" }}>{cat.icon} {cat.label}</span>}
                    <span style={{ fontSize: "0.78rem", color: "var(--text-muted)" }}>{formatDate(s.scheduledAt)}</span>
                  </div>
                </div>
                <div style={{ display: "flex", flexDirection: "column", alignItems: "flex-end", gap: "0.4rem", flexShrink: 0 }}>
                  <span style={{ fontSize: "0.78rem", fontWeight: 700, color: "var(--accent-red-bright)" }}>
                    {timeUntil(s.scheduledAt)}
                  </span>
                  <button
                    className="btn btn-danger btn-sm"
                    disabled={cancelling === s.id}
                    onClick={() => handleCancel(s.id)}
                  >
                    {cancelling === s.id ? "..." : "Cancel"}
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
