"use client";

import { loadSettings, saveSettings, type BoardTheme } from "@/lib/storage";

interface Props {
  value: BoardTheme;
  onChange: (theme: BoardTheme) => void;
}

const THEMES: { id: BoardTheme; label: string; light: string; dark: string }[] = [
  { id: "brown", label: "Brown", light: "#EDD6B0", dark: "#B88762" },
  { id: "green", label: "Green", light: "#EBECD0", dark: "#739552" },
];

export default function BoardThemePicker({ value, onChange }: Props) {
  function pick(theme: BoardTheme) {
    onChange(theme);
    const s = loadSettings();
    saveSettings({ ...s, boardTheme: theme });
  }
  return (
    <span className="og-row og-small" role="group" aria-label="Board theme" style={{ gap: 6 }}>
      <span className="og-muted">Board:</span>
      {THEMES.map((t) => (
        <button
          key={t.id}
          type="button"
          className="og-chip"
          aria-pressed={value === t.id}
          onClick={() => pick(t.id)}
          style={value === t.id ? { background: "var(--green)", color: "#fff", borderColor: "var(--green)" } : undefined}
          title={`${t.label} board — light ${t.light}, dark ${t.dark}`}
        >
          <span className="og-theme-swatch" aria-hidden>
            <span style={{ background: t.light }} />
            <span style={{ background: t.dark }} />
          </span>
          {t.label}
        </button>
      ))}
    </span>
  );
}
