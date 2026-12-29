"use client";

import { useState } from "react";
import { CheckCircle2 } from "lucide-react";
import { ArchiverShell } from "@/components/archiver/ArchiverShell";
import { ToggleSwitch } from "@/components/ui/Toggle";
import { NumberStepper } from "@/components/ui/NumberStepper";
import { Button } from "@/components/ui/Button";

const KEY = "novara-archiver-settings";

interface ArchiverPrefs {
  autoRegisterDiscovery: boolean;
  incrementalDefault: boolean;
  delayMinMs: number;
  maxRetries: number;
}

function loadPrefs(): ArchiverPrefs {
  if (typeof window === "undefined") {
    return { autoRegisterDiscovery: true, incrementalDefault: true, delayMinMs: 1200, maxRetries: 2 };
  }
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) return { autoRegisterDiscovery: true, incrementalDefault: true, delayMinMs: 1200, maxRetries: 2, ...JSON.parse(raw) };
  } catch {}
  return { autoRegisterDiscovery: true, incrementalDefault: true, delayMinMs: 1200, maxRetries: 2 };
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
      title="Archiver Settings"
      description="Configure default incremental archiving, public discovery registration, polite request delays, and retry limits."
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
          description="Compare discovered URLs and SHA-256 content hashes before fetching chapter text."
        />
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-2 border-t border-border-glass">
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
