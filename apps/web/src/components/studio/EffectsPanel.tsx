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

