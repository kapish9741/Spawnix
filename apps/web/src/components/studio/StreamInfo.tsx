"use client";

import React, { useState } from "react";
import { Edit3, Check, Tag, Globe, FileText } from "lucide-react";
import { api } from "../../lib/api";

interface StreamInfoProps {
  initialTitle: string;
  initialCategory: string;
  token?: string | null;
  onUpdateSuccess?: (updated: { title: string; category: string }) => void;
}

const CATEGORIES = [
  "BGMI",
  "VALORANT",
  "JUST_CHATTING",
  "MINECRAFT",
  "GTA_V",
  "APEX_LEGENDS",
  "ESPORTS",
  "CODING",
];

export function StreamInfo({
  initialTitle,
  initialCategory,
  token,
  onUpdateSuccess,
}: StreamInfoProps) {
  const [title, setTitle] = useState(initialTitle || "Live Stream");
  const [category, setCategory] = useState(initialCategory || "JUST_CHATTING");
  const [tags, setTags] = useState("Competitive, Ranked, Live");
  const [language, setLanguage] = useState("English");
  const [isSaving, setIsSaving] = useState(false);
  const [saveSuccess, setSaveSuccess] = useState(false);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!token) return;
    setIsSaving(true);
    setSaveSuccess(false);

    const res = await api.stream.updateSetup(token, {
      title: title.trim(),
      streamCategory: category,
    });

    setIsSaving(false);
    if (res.success) {
      setSaveSuccess(true);
      onUpdateSuccess?.({ title, category });
      setTimeout(() => setSaveSuccess(false), 2500);
    }
  };

  return (
    <div
      style={{
        background: "var(--surface)",
        border: "0.5px solid var(--separator-soft)",
        borderRadius: "var(--radius-sm)",
        padding: "0.75rem",
        display: "flex",
        flexDirection: "column",
        gap: "0.6rem",
        height: "100%",
      }}
    >
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
        <div style={{ display: "flex", alignItems: "center", gap: "6px" }}>
          <Edit3 size={13} color="var(--accent-purple-bright)" />
          <span style={{ fontSize: "0.75rem", fontWeight: 700, color: "var(--label)", letterSpacing: "0.04em" }}>
            STREAM INFORMATION
          </span>
        </div>
        {saveSuccess && (
          <span style={{ fontSize: "0.68rem", color: "#4ade80", fontWeight: 700, display: "flex", alignItems: "center", gap: "3px" }}>
            <Check size={12} /> Saved
          </span>
        )}
      </div>

      <form onSubmit={handleSave} style={{ display: "flex", flexDirection: "column", gap: "0.5rem" }}>
        {/* Title */}
        <div>
          <label style={{ fontSize: "0.68rem", color: "var(--label-secondary)", fontWeight: 600, display: "block", marginBottom: "3px" }}>
            BROADCAST TITLE
          </label>
          <input
            type="text"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            className="input"
            style={{ fontSize: "0.78rem", padding: "0.35rem 0.6rem", height: "30px" }}
            placeholder="Give your stream a catchy title..."
          />
        </div>

        {/* Category & Language Row */}
        <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "6px" }}>
          <div>
            <label style={{ fontSize: "0.68rem", color: "var(--label-secondary)", fontWeight: 600, display: "block", marginBottom: "3px" }}>
              CATEGORY
            </label>
            <select
              value={category}
              onChange={(e) => setCategory(e.target.value)}
              className="input"
              style={{
                fontSize: "0.75rem",
                padding: "0.3rem 0.5rem",
                height: "30px",
                cursor: "pointer",
              }}
            >
              {CATEGORIES.map((c) => (
                <option key={c} value={c} style={{ background: "#151022", color: "var(--label)" }}>
                  {c.replace("_", " ")}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label style={{ fontSize: "0.68rem", color: "var(--label-secondary)", fontWeight: 600, display: "block", marginBottom: "3px" }}>
              LANGUAGE
            </label>
            <input
              type="text"
              value={language}
              onChange={(e) => setLanguage(e.target.value)}
              className="input"
              style={{ fontSize: "0.75rem", padding: "0.3rem 0.5rem", height: "30px" }}
            />
          </div>
        </div>

        {/* Tags */}
        <div>
          <label style={{ fontSize: "0.68rem", color: "var(--label-secondary)", fontWeight: 600, display: "block", marginBottom: "3px" }}>
            TAGS
          </label>
          <input
            type="text"
            value={tags}
            onChange={(e) => setTags(e.target.value)}
            className="input"
            style={{ fontSize: "0.75rem", padding: "0.3rem 0.5rem", height: "30px" }}
            placeholder="Competitive, Hindi, Ranked..."
          />
        </div>

        <button
          type="submit"
          disabled={isSaving}
          className="btn btn-primary btn-sm"
          style={{ marginTop: "4px", height: "28px", fontSize: "0.74rem" }}
        >
          {isSaving ? "Saving..." : "Update Details"}
        </button>
      </form>
    </div>
  );
}
