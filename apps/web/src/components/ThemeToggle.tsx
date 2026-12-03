"use client";

import React, { useEffect, useState } from "react";
import { Monitor, Moon, Sun } from "lucide-react";
import { applyThemePreference, readThemePreference, type ThemePreference } from "../lib/theme";

const NEXT: Record<ThemePreference, ThemePreference> = { system: "light", light: "dark", dark: "system" };
const LABEL: Record<ThemePreference, string> = { system: "Match system", light: "Light", dark: "Dark" };

/** Cycles System → Light → Dark. */
export function ThemeToggle() {
  const [pref, setPref] = useState<ThemePreference>("system");

  useEffect(() => setPref(readThemePreference()), []);

  const Icon = pref === "light" ? Sun : pref === "dark" ? Moon : Monitor;
  const next = NEXT[pref];

  return (
    <button
      type="button"
      className="btn-icon"
      aria-label={`Appearance: ${LABEL[pref]}. Switch to ${LABEL[next]}`}
      title={`Appearance: ${LABEL[pref]}`}
      onClick={() => {
        applyThemePreference(next);
        setPref(next);
      }}
    >
      <Icon size={16} aria-hidden />
    </button>
  );
}
