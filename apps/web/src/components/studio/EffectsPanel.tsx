"use client";

import React, { useEffect, useRef, useState } from "react";
import { RotateCcw, Wand2 } from "lucide-react";
import {
  applyEffectPreset,
  clampEffectValue,
  DEFAULT_EFFECT_SETTINGS,
  EFFECT_PRESETS,
  EFFECT_RANGE,
  effectSettingsToCssFilter,
  effectSettingsToObsColorFilter,
  type EffectPresetId,
  type EffectSettings,
} from "@repo/common";
import { api } from "../../lib/api";
import { applyObsColorFilter } from "../../lib/obsBridge";
import { useObsBridge } from "./obs/ObsBridgeProvider";
import { ObsConnectControl } from "./obs/ObsConnectControl";

const SLIDERS: Array<{ key: "brightness" | "contrast" | "saturation" | "temperature"; label: string; minLabel?: string; maxLabel?: string }> = [
  { key: "brightness", label: "Brightness" },
  { key: "contrast", label: "Contrast" },
  { key: "saturation", label: "Saturation" },
  { key: "temperature", label: "Color temperature", minLabel: "Cool", maxLabel: "Warm" },
];

type ApplyState =
  | { kind: "idle" }
  | { kind: "applying" }
  | { kind: "applied"; scene: string; at: string; settingsKey: string }
  | { kind: "error"; message: string };

interface EffectsPanelProps {
  token: string | null;
  initial: EffectSettings | null;
  /** CSS filter for the creator's local preview only. */
  onPreviewFilterChange: (filter: string) => void;
}

export function EffectsPanel({ token, initial, onPreviewFilterChange }: EffectsPanelProps) {
  const { bridge, state: obsState } = useObsBridge();
  const [settings, setSettings] = useState<EffectSettings>(initial ?? DEFAULT_EFFECT_SETTINGS);
  const [apply, setApply] = useState<ApplyState>({ kind: "idle" });
  const [saveError, setSaveError] = useState<string | null>(null);
  const loadedRef = useRef(false);

  useEffect(() => {
    if (initial && !loadedRef.current) {
      loadedRef.current = true;
      setSettings(initial);
    }
  }, [initial]);

  useEffect(() => {
    onPreviewFilterChange(effectSettingsToCssFilter(settings));
  }, [settings, onPreviewFilterChange]);

  // Persist preferences (debounced). The server re-validates every value.
  useEffect(() => {
    if (!token || !loadedRef.current) return;
    const timer = window.setTimeout(async () => {
      const res = await api.studio.saveEffects(token, settings);
      setSaveError(res.success ? null : res.error || "Couldn't save effect preferences");
    }, 800);
    return () => window.clearTimeout(timer);
  }, [settings, token]);

  useEffect(() => {
    if (obsState !== "CONNECTED" && apply.kind === "applying") setApply({ kind: "error", message: "OBS disconnected" });
  }, [obsState, apply.kind]);

  const settingsKey = JSON.stringify(settings);
  const update = (patch: Partial<EffectSettings>) =>
    setSettings((s) => {
      loadedRef.current = true;
      return { ...s, ...patch };
    });

  const applyToBroadcast = async () => {
    setApply({ kind: "applying" });
    try {
      const scene = await applyObsColorFilter(bridge, effectSettingsToObsColorFilter(settings), settings.enabled);
      setApply({ kind: "applied", scene, at: new Date().toLocaleTimeString(), settingsKey });
    } catch (err) {
      setApply({ kind: "error", message: err instanceof Error ? err.message : "OBS rejected the filter" });
    }
  };

  const outOfSync = apply.kind === "applied" && apply.settingsKey !== settingsKey;

  return (
    <section aria-label="Filters and effects" className="studio-card" style={{ display: "flex", flexDirection: "column", gap: "0.6rem" }}>
      <header style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8 }}>
        <h3 className="studio-card-title">
          <Wand2 size={14} aria-hidden /> FILTERS & EFFECTS
        </h3>
        <button
          type="button"
          role="switch"
          aria-checked={settings.enabled}
          aria-label="Effects enabled"
          className="studio-switch"
          onClick={() => update({ enabled: !settings.enabled })}
        >
          <span />
        </button>
      </header>

      <p className="effects-mode-note">
        <strong>Preview only</strong> until applied: the preview changes in this tab, viewers see nothing yet.
      </p>

      <label className="studio-field-label" htmlFor="fx-preset">Preset</label>
      <select
        id="fx-preset"
        className="studio-input"
        value={settings.preset}
        onChange={(e) => {
          const id = e.target.value as EffectPresetId;
          if (id !== "custom") update(applyEffectPreset(id, settings.enabled));
        }}
      >
        {Object.entries(EFFECT_PRESETS).map(([id, p]) => (
          <option key={id} value={id}>
            {p.label}
          </option>
        ))}
        <option value="custom" disabled>
          Custom
        </option>
      </select>

      {SLIDERS.map(({ key, label, minLabel, maxLabel }) => (
        <div key={key} style={{ display: "flex", flexDirection: "column", gap: 2 }}>
          <div style={{ display: "flex", justifyContent: "space-between" }}>
            <label className="studio-field-label" htmlFor={`fx-${key}`}>{label}</label>
            <output htmlFor={`fx-${key}`} style={{ fontSize: "0.68rem", fontFamily: "var(--font-mono)", color: "var(--label-secondary)" }}>
              {settings[key] > 0 ? `+${settings[key]}` : settings[key]}
            </output>
          </div>
          <input
            id={`fx-${key}`}
            type="range"
            min={EFFECT_RANGE.min}
            max={EFFECT_RANGE.max}
            step={1}
            value={settings[key]}
            disabled={!settings.enabled}
            aria-valuetext={`${label} ${settings[key]}${minLabel && settings[key] < 0 ? ` (${minLabel})` : ""}${maxLabel && settings[key] > 0 ? ` (${maxLabel})` : ""}`}
            onChange={(e) => update({ [key]: clampEffectValue(Number(e.target.value)), preset: "custom" })}
            className="studio-range"
          />
          {(minLabel || maxLabel) && (
            <div style={{ display: "flex", justifyContent: "space-between", fontSize: "0.6rem", color: "var(--label-tertiary)" }}>
              <span>{minLabel}</span>
              <span>{maxLabel}</span>
            </div>
          )}
        </div>
      ))}

      <label style={{ display: "flex", alignItems: "center", gap: 6, fontSize: "0.72rem", color: "var(--label)" }}>
        <input
          type="checkbox"
          checked={settings.sepia}
          disabled={!settings.enabled}
          onChange={(e) => update({ sepia: e.target.checked, preset: "custom" })}
        />
        Sepia tone
      </label>

      <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
        <button
          type="button"
          className="studio-mini-btn"
          onClick={() => update({ ...applyEffectPreset("natural", settings.enabled) })}
        >
          <RotateCcw size={11} aria-hidden /> Reset
        </button>
        <button
          type="button"
          className="studio-mini-btn studio-mini-btn-primary"
          disabled={obsState !== "CONNECTED" || apply.kind === "applying"}
          onClick={() => void applyToBroadcast()}
          title={obsState !== "CONNECTED" ? "Link OBS to apply effects to the broadcast" : undefined}
        >
          {apply.kind === "applying" ? "Applying…" : "Apply to broadcast"}
        </button>
      </div>

      <div role="status" style={{ fontSize: "0.68rem" }}>
        {apply.kind === "applied" && !outOfSync && (
          <span style={{ color: "#4ade80" }}>
            Live in broadcast: OBS filter “SpawniX Effects” on scene “{apply.scene}” ({apply.at}). Other scenes are unaffected.
          </span>
        )}
        {outOfSync && <span style={{ color: "#fbbf24" }}>Changes not applied to the broadcast yet.</span>}
        {apply.kind === "error" && <span style={{ color: "#fbbf24" }}>{apply.message}</span>}
        {saveError && <span style={{ color: "#fbbf24" }}>{saveError}</span>}
      </div>

      <ObsConnectControl purpose="Effects reach viewers by adding an OBS Color Correction filter to your current scene." />
      <p style={{ fontSize: "0.62rem", color: "var(--label-tertiary)", margin: 0 }}>
        Blur, sharpen and vignette need OBS shader plugins and aren't offered yet.
      </p>
    </section>
  );
}
