"use client";

import React, { useState, useEffect } from "react";
import { Plus, Layers, Monitor, Gamepad2, Hourglass, Coffee, Check, Trash2 } from "lucide-react";

export interface Scene {
  id: string;
  name: string;
  shortcut: string;
  type: "game" | "camera" | "starting" | "brb" | "custom";
}

const DEFAULT_SCENES: Scene[] = [
  { id: "main", name: "Main Scene", shortcut: "1", type: "game" },
  { id: "game-only", name: "Game Only", shortcut: "2", type: "game" },
  { id: "starting", name: "Starting Soon", shortcut: "3", type: "starting" },
  { id: "brb", name: "Break Screen", shortcut: "4", type: "brb" },
];

interface ScenePanelProps {
  activeSceneId: string;
  onSelectScene: (id: string) => void;
}

export function ScenePanel({ activeSceneId, onSelectScene }: ScenePanelProps) {
  const [scenes, setScenes] = useState<Scene[]>(DEFAULT_SCENES);
  const [isAdding, setIsAdding] = useState(false);
  const [newSceneName, setNewSceneName] = useState("");

  // Keyboard shortcut listener for scene switching
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      // Don't trigger if user is typing in an input or textarea
      if (
        document.activeElement instanceof HTMLInputElement ||
        document.activeElement instanceof HTMLTextAreaElement
      ) {
        return;
      }
      const match = scenes.find((s) => s.shortcut === e.key);
      if (match) {
        onSelectScene(match.id);
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [scenes, onSelectScene]);

  const handleAddScene = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newSceneName.trim()) return;
    const nextShortcut = String(scenes.length + 1);
    const newScene: Scene = {
      id: `scene-${Date.now()}`,
      name: newSceneName.trim(),
      shortcut: nextShortcut,
      type: "custom",
    };
    setScenes((prev) => [...prev, newScene]);
    setNewSceneName("");
    setIsAdding(false);
    onSelectScene(newScene.id);
  };

  const getSceneIcon = (type: Scene["type"]) => {
    switch (type) {
      case "game":
        return <Gamepad2 size={13} color="var(--label-secondary)" />;
      case "starting":
        return <Hourglass size={13} color="var(--label-secondary)" />;
      case "brb":
        return <Coffee size={13} color="var(--label-secondary)" />;
      default:
        return <Monitor size={13} color="var(--label-secondary)" />;
    }
  };

  return (
    <div
      style={{
        background: "var(--surface)",
        border: "0.5px solid var(--separator-soft)",
        borderRadius: "var(--radius-sm)",
        padding: "0.85rem",
        display: "flex",
        flexDirection: "column",
        gap: "0.75rem",
        height: "100%",
        minHeight: "260px",
      }}
    >
      {/* Panel Header */}
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
        <div style={{ display: "flex", alignItems: "center", gap: "6px" }}>
          <Layers size={14} color="var(--accent-purple-bright)" />
          <span style={{ fontSize: "0.78rem", fontWeight: 700, color: "var(--label)", letterSpacing: "0.04em" }}>
            SCENES
          </span>
        </div>
        <button
          onClick={() => setIsAdding((v) => !v)}
          className="btn-icon"
          style={{ width: 24, height: 24 }}
          title="Add New Scene"
        >
          <Plus size={13} />
        </button>
      </div>

      {/* Add Scene Form */}
      {isAdding && (
        <form onSubmit={handleAddScene} style={{ display: "flex", gap: "4px" }}>
          <input
            type="text"
            value={newSceneName}
            onChange={(e) => setNewSceneName(e.target.value)}
            placeholder="Scene name..."
            autoFocus
            className="input"
            style={{ padding: "0.25rem 0.5rem", fontSize: "0.75rem", height: "28px" }}
          />
          <button type="submit" className="btn btn-primary btn-sm" style={{ padding: "0 0.6rem" }}>
            <Check size={13} />
          </button>
        </form>
      )}

      {/* Scenes List */}
      <div style={{ display: "flex", flexDirection: "column", gap: "4px", overflowY: "auto" }}>
        {scenes.map((scene) => {
          const isActive = activeSceneId === scene.id;
          return (
            <div
              key={scene.id}
              onClick={() => onSelectScene(scene.id)}
              style={{
                display: "flex",
                alignItems: "center",
                justifyContent: "space-between",
                padding: "0.5rem 0.65rem",
                borderRadius: "var(--radius-sm)",
                background: isActive ? "color-mix(in srgb, var(--tint) 14%, transparent)" : "rgba(var(--fg-rgb), 0.03)",
                border: `1px solid ${
                  isActive ? "color-mix(in srgb, var(--tint) 45%, transparent)" : "rgba(var(--fg-rgb), 0.05)"
                }`,
                cursor: "pointer",
                transition: "all 0.15s ease",
              }}
              onMouseEnter={(e) => {
                if (!isActive) e.currentTarget.style.background = "rgba(var(--fg-rgb), 0.06)";
              }}
              onMouseLeave={(e) => {
                if (!isActive) e.currentTarget.style.background = "rgba(var(--fg-rgb), 0.03)";
              }}
            >
              <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
                <span
                  style={{
                    width: 7,
                    height: 7,
                    borderRadius: "50%",
                    background: isActive ? "var(--tint)" : "#52525b",
                    boxShadow: "none",
                  }}
                />
                {getSceneIcon(scene.type)}
                <span
                  style={{
                    fontSize: "0.8rem",
                    fontWeight: isActive ? 700 : 500,
                    color: isActive ? "#fff" : "var(--label-secondary)",
                  }}
                >
                  {scene.name}
                </span>
              </div>

              {/* Shortcut Key Badge */}
              <span
                style={{
                  fontSize: "0.68rem",
                  fontFamily: "var(--font-mono)",
                  fontWeight: 600,
                  color: isActive ? "var(--tint-text)" : "var(--label-tertiary)",
                  background: isActive ? "color-mix(in srgb, var(--tint) 18%, transparent)" : "rgba(var(--fg-rgb), 0.05)",
                  border: `1px solid ${
                    isActive ? "color-mix(in srgb, var(--tint) 40%, transparent)" : "rgba(var(--fg-rgb), 0.06)"
                  }`,
                  padding: "1px 5px",
                  borderRadius: "var(--radius-xs)",
                }}
              >
                {scene.shortcut}
              </span>
            </div>
          );
        })}
      </div>
    </div>
  );
}
