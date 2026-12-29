"use client";

import { useState } from "react";
import { CheckCircle2, ShieldCheck } from "lucide-react";
import { ArchiverShell } from "@/components/archiver/ArchiverShell";
import { ToggleSwitch } from "@/components/ui/Toggle";
import { NumberStepper } from "@/components/ui/NumberStepper";
import { Select } from "@/components/ui/Select";
import { Button } from "@/components/ui/Button";
import type { TypographyPreset } from "@/lib/archive/epub-generator";

const KEY = "novara-archiver-settings";

interface ArchiverPrefs {
  autoRegisterDiscovery: boolean;
  incrementalDefault: boolean;
  autoSplitTextImports: boolean;
  delayMinMs: number;
  maxRetries: number;
  defaultEpubPreset: TypographyPreset;
  defaultVolumeSize: number;
}

const DEFAULTS: ArchiverPrefs = {
  autoRegisterDiscovery: true,
  incrementalDefault: true,
  autoSplitTextImports: true,
  delayMinMs: 1200,
  maxRetries: 2,
  defaultEpubPreset: "editorial",
  defaultVolumeSize: 0,
};

function loadPrefs(): ArchiverPrefs {
  if (typeof window === "undefined") return DEFAULTS;
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) return { ...DEFAULTS, ...JSON.parse(raw) };
  } catch {}
  return DEFAULTS;
}

export default function ArchiverSettingsPage() {
  const [prefs, setPrefs] = useState<ArchiverPrefs>(loadPrefs);
  const [saved, setSaved] = useState(false);

  function save() {
    try {
      localStorage.setItem(KEY, JSON.stringify(prefs));
      setSaved(true);
      setTimeout(() => setSaved(false), 2000);
    } catch {}
  }

  return (
    <ArchiverShell
      title="Archiver & EPUB Settings"
      description="Configure default incremental archiving, text chapter splitting, polite request delays, and EPUB 3 export defaults."
    >
      <div className="panel p-6 space-y-6 max-w-3xl">
        <ToggleSwitch
          checked={prefs.autoRegisterDiscovery}
          onChange={(v) => setPrefs({ ...prefs, autoRegisterDiscovery: v })}
          label="Register public metadata discovery listing"
          description="Automatically create or update an External Source (metadata-only) listing when importing. Private chapter text is never made public."
        />
        <ToggleSwitch
          checked={prefs.incrementalDefault}
          onChange={(v) => setPrefs({ ...prefs, incrementalDefault: v })}
          label="Skip already archived chapters by default"
          description="Compare discovered URLs and SHA-256 content hashes before saving chapters."
        />
        <ToggleSwitch
          checked={prefs.autoSplitTextImports}
          onChange={(v) => setPrefs({ ...prefs, autoSplitTextImports: v })}
          label="Auto-split chapters in TXT / Markdown / pasted imports"
          description="Detect Chapter N, Prologue, Epilogue, and 第N章 headings automatically."
        />

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-3 border-t border-border-glass">
          <NumberStepper
            label="Minimum polite delay (ms)"
            min={500}
            max={10000}
            step={100}
            value={prefs.delayMinMs}
            onChange={(v) => setPrefs({ ...prefs, delayMinMs: v })}
          />
          <NumberStepper
            label="Max retries per chapter"
            min={1}
            max={5}
            value={prefs.maxRetries}
            onChange={(v) => setPrefs({ ...prefs, maxRetries: v })}
          />
          <div className="space-y-1.5">
            <label className="text-xs font-mono uppercase tracking-wider text-text-muted">Default EPUB 3 Preset</label>
            <Select
              ariaLabel="Default EPUB preset"
              value={prefs.defaultEpubPreset}
              onChange={(v) => setPrefs({ ...prefs, defaultEpubPreset: v as TypographyPreset })}
              options={[
                { value: "editorial", label: "Editorial Serif" },
                { value: "modern-sans", label: "Modern Sans" },
                { value: "compact", label: "Compact (E-Ink)" },
                { value: "wide", label: "Wide Airy" },
              ]}
            />
          </div>
          <div className="space-y-1.5">
            <label className="text-xs font-mono uppercase tracking-wider text-text-muted">Default Volume Grouping</label>
            <Select
              ariaLabel="Default volume grouping"
              value={String(prefs.defaultVolumeSize)}
              onChange={(v) => setPrefs({ ...prefs, defaultVolumeSize: Number(v) })}
              options={[
                { value: "0", label: "Flat TOC (No volumes)" },
                { value: "25", label: "25 chapters per Volume" },
                { value: "50", label: "50 chapters per Volume" },
                { value: "100", label: "100 chapters per Volume" },
              ]}
            />
          </div>
        </div>

        <div className="rounded-xl bg-bg border border-border-glass p-4 flex items-start gap-3 text-xs text-text-secondary">
          <ShieldCheck size={16} className="text-cyan shrink-0 mt-0.5" />
          <p className="leading-relaxed">
            Personal archive chapters and exported EPUB files stay strictly local in your browser&apos;s IndexedDB. Cloud object storage is disabled (<code className="font-mono">STORAGE_PROVIDER=disabled</code>), and NOVARA never collects external website passwords or session cookies.
          </p>
        </div>

        <div className="flex items-center gap-3">
          <Button onClick={save}>Save Archiver Preferences</Button>
          {saved && (
            <span className="text-xs font-mono text-success flex items-center gap-1">
              <CheckCircle2 size={14} /> Saved
            </span>
          )}
        </div>
      </div>
    </ArchiverShell>
  );
}
