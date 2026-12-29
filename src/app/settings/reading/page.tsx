"use client";

import { useState } from "react";
import { CheckCircle2 } from "lucide-react";
import { SettingsShell } from "@/components/account/SettingsShell";
import { useReaderSettings, type ReaderBg, type ReaderFont } from "@/store/reader-settings";
import { useAccountStore } from "@/store/account";
import { Button } from "@/components/ui/Button";
import { ToggleSwitch } from "@/components/ui/Toggle";
import { cn } from "@/lib/utils";

export default function ReadingSettingsPage() {
  const rs = useReaderSettings();
  const { user, setUser } = useAccountStore();
  const [saved, setSaved] = useState(false);

  async function saveToAccount() {
    if (!user) return;
    const res = await fetch("/api/account/preferences", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        reading: {
          fontFamily: rs.fontFamily,
          fontSize: rs.fontSize,
          lineHeight: rs.lineHeight,
          contentWidth: rs.contentWidth,
          background: rs.background,
          autoScrollSpeed: rs.autoScrollSpeed,
          smartQuotes: rs.smartQuotes,
        },
      }),
    });
    if (res.ok) {
      const d = await res.json();
      setUser(d.user);
      setSaved(true);
      setTimeout(() => setSaved(false), 2500);
    }
  }

  return (
    <SettingsShell
      title="Reading Preferences"
      description="Changes apply immediately to Novara's reader. Sign in to sync defaults across sessions."
    >
      <div className="panel p-6 space-y-6">
        <div className="space-y-2.5">
          <p className="font-mono text-[11px] uppercase tracking-wider text-text-muted">Default Font</p>
          <div className="grid grid-cols-3 gap-2.5">
            {(["serif", "sans", "dyslexic-friendly"] as ReaderFont[]).map((f) => (
              <button
                key={f}
                type="button"
                onClick={() => rs.setFontFamily(f)}
                className={cn(
                  "py-2.5 rounded-xl border text-sm capitalize cursor-pointer transition-colors",
                  rs.fontFamily === f
                    ? "border-cyan/60 bg-cyan/12 text-cyan font-medium"
                    : "border-border-glass bg-bg text-text-secondary hover:bg-surface-2"
                )}
              >
                {f.replace("-", " ")}
              </button>
            ))}
          </div>
        </div>

        <div className="space-y-2">
          <div className="flex justify-between text-xs font-mono">
            <span className="text-text-muted uppercase">Font Size</span>
            <span className="text-cyan">{rs.fontSize}px</span>
          </div>
          <input
            type="range"
            min={14}
            max={28}
            value={rs.fontSize}
            onChange={(e) => rs.setFontSize(Number(e.target.value))}
            className="w-full accent-[var(--cy)]"
          />
        </div>

        <div className="space-y-2">
          <div className="flex justify-between text-xs font-mono">
            <span className="text-text-muted uppercase">Line Height</span>
            <span className="text-cyan">{rs.lineHeight.toFixed(2)}</span>
          </div>
          <input
            type="range"
            min={1.3}
            max={2.4}
            step={0.05}
            value={rs.lineHeight}
            onChange={(e) => rs.setLineHeight(Number(e.target.value))}
            className="w-full accent-[var(--cy)]"
          />
        </div>

        <div className="space-y-2">
          <div className="flex justify-between text-xs font-mono">
            <span className="text-text-muted uppercase">Reading Width</span>
            <span className="text-cyan">{rs.contentWidth}px</span>
          </div>
          <input
            type="range"
            min={480}
            max={920}
            step={20}
            value={rs.contentWidth}
            onChange={(e) => rs.setContentWidth(Number(e.target.value))}
            className="w-full accent-[var(--cy)]"
          />
        </div>

        <div className="space-y-2.5">
          <p className="font-mono text-[11px] uppercase tracking-wider text-text-muted">Reading Surface</p>
          <div className="grid grid-cols-4 gap-2.5">
            {(
              [
                { id: "void", label: "Void", bg: "#080c14", fg: "#f1f5f9" },
                { id: "midnight", label: "Midnight", bg: "#0d1626", fg: "#dce8f5" },
                { id: "sepia", label: "Sepia", bg: "#f4ead5", fg: "#332819" },
                { id: "paper", label: "Paper", bg: "#fbfaf7", fg: "#1e1c18" },
              ] as { id: ReaderBg; label: string; bg: string; fg: string }[]
            ).map((b) => (
              <button
                key={b.id}
                type="button"
                onClick={() => rs.setBackground(b.id)}
                className={cn(
                  "rounded-xl border-2 p-3 flex flex-col items-center gap-1 cursor-pointer",
                  rs.background === b.id ? "border-cyan" : "border-border-glass"
                )}
                style={{ background: b.bg, color: b.fg }}
              >
                <span className="font-serif text-lg">Aa</span>
                <span className="font-mono text-[10px] uppercase">{b.label}</span>
              </button>
            ))}
          </div>
        </div>

        <div className="py-3 px-4 rounded-xl bg-bg border border-border-glass">
          <ToggleSwitch
            checked={rs.smartQuotes}
            onChange={() => rs.toggleSmartQuotes()}
            label="Typographic smart quotes"
            description="Automatically format straight quotes as literary curly quotes."
          />
        </div>

        {user && (
          <div className="pt-4 border-t border-border-glass flex items-center gap-3">
            <Button onClick={saveToAccount}>Save Defaults to Account</Button>
            {saved && (
              <span className="text-xs font-mono text-success flex items-center gap-1">
                <CheckCircle2 size={14} /> Saved
              </span>
            )}
          </div>
        )}
      </div>
    </SettingsShell>
  );
}
