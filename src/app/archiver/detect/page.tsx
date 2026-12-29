"use client";

import { useState } from "react";
import Link from "next/link";
import { Radar, CheckCircle2, AlertTriangle, ArrowRight } from "lucide-react";
import { ArchiverShell } from "@/components/archiver/ArchiverShell";
import { Button } from "@/components/ui/Button";
import { Badge } from "@/components/ui/Badge";
import type { AdapterInfo } from "@/lib/scraper/types";
import type { PublicSharedNovelView } from "@/lib/catalog/types";

export default function ArchiverDetectPage() {
  const [url, setUrl] = useState("");
  const [loading, setLoading] = useState(false);
  const [result, setResult] = useState<{
    adapter: AdapterInfo;
    matched: boolean;
    matchedBy?: string;
    novel?: PublicSharedNovelView;
  } | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function detect() {
    if (!url.trim()) return;
    setLoading(true);
    setError(null);
    setResult(null);
    try {
      const detRes = await fetch("/api/archive/detect", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ url: url.trim() }),
      });
      const detJson = await detRes.json();
      if (!detRes.ok) {
        setError(detJson.error || "URL blocked or invalid.");
        return;
      }

      const matchRes = await fetch("/api/catalog/match", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ url: detJson.url }),
      });
      const matchJson = await matchRes.json();
      setResult({
        adapter: detJson.adapter,
        matched: Boolean(matchJson.matched),
        matchedBy: matchJson.matchedBy,
        novel: matchJson.novel,
      });
    } catch {
      setError("Network error while detecting source.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <ArchiverShell
      title="Source & URL Detection"
      description="Validate a URL against SSRF rules, inspect which adapter matches, and check if NOVARA has already indexed the novel."
    >
      <div className="panel p-6 space-y-5 max-w-3xl">
        <div className="flex flex-col sm:flex-row gap-3">
          <input
            type="url"
            value={url}
            onChange={(e) => setUrl(e.target.value)}
            onKeyDown={(e) => e.key === "Enter" && detect()}
            placeholder="https://www.wuxiabox.com/novel/..."
            className="flex-1 h-12 bg-bg border border-border-glass focus:border-cyan/60 rounded-xl px-4 font-mono text-sm text-text-primary outline-none"
          />
          <Button size="lg" disabled={!url.trim() || loading} onClick={detect}>
            <Radar size={16} /> {loading ? "Checking…" : "Detect Source"}
          </Button>
        </div>

        {error && (
          <div className="rounded-xl bg-danger/10 border border-danger/30 px-4 py-3 text-sm text-danger flex items-center gap-2">
            <AlertTriangle size={16} /> {error}
          </div>
        )}

        {result && (
          <div className="space-y-4 pt-2 border-t border-border-glass">
            <div className="rounded-xl bg-bg border border-border-glass p-5 space-y-2.5">
              <div className="flex flex-wrap items-center gap-2">
                <CheckCircle2 size={16} className="text-success" />
                <span className="font-display text-lg font-semibold text-text-primary">
                  {result.adapter.name}
                </span>
                <Badge tone={result.adapter.isGeneric ? "gold" : "cyan"}>
                  {result.adapter.isGeneric ? "Heuristic Fallback" : "Dedicated Adapter"}
                </Badge>
              </div>
              <p className="text-sm text-text-secondary">{result.adapter.description}</p>
              <div className="flex flex-wrap gap-2 text-[11px] font-mono">
                <Badge tone={result.adapter.capabilities.metadata ? "success" : "neutral"}>Metadata</Badge>
                <Badge tone={result.adapter.capabilities.chapters ? "success" : "neutral"}>Chapters</Badge>
                <Badge tone={result.adapter.capabilities.pagination ? "arcane" : "neutral"}>
                  {result.adapter.capabilities.pagination ? "Paginated TOC" : "Single-page TOC"}
                </Badge>
                {result.adapter.capabilities.requiresBrowserFallback && (
                  <Badge tone="gold">May require JS worker</Badge>
                )}
              </div>
            </div>

            {result.matched && result.novel && (
              <div className="rounded-xl bg-cyan/8 border border-cyan/35 p-5 space-y-2">
                <p className="font-mono text-[11px] uppercase tracking-wider text-cyan">
                  NOVARA has already indexed this novel (matched by {result.matchedBy})
                </p>
                <h3 className="font-display text-xl font-semibold text-text-primary">
                  {result.novel.title}
                </h3>
                <p className="text-xs text-text-secondary">
                  {result.novel.author} · {result.novel.totalIndexedChapters} indexed chapter(s)
                </p>
                <div className="flex flex-wrap gap-2 pt-2">
                  <Link href={`/catalog/${result.novel.slug}`}>
                    <Button size="sm" variant="glass">View Public Listing <ArrowRight size={13} /></Button>
                  </Link>
                  <Link href={`/archiver/new?url=${encodeURIComponent(url.trim())}`}>
                    <Button size="sm">Archive Missing Chapters</Button>
                  </Link>
                </div>
              </div>
            )}
          </div>
        )}
      </div>
    </ArchiverShell>
  );
}
