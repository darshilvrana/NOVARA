"use client";

import { useState } from "react";
import Link from "next/link";
import { Radar, CheckCircle2, AlertTriangle, ArrowRight, FileUp, ClipboardPaste, ShieldAlert } from "lucide-react";
import { ArchiverShell } from "@/components/archiver/ArchiverShell";
import { Button } from "@/components/ui/Button";
import { Badge } from "@/components/ui/Badge";
import type { AdapterInfo } from "@/lib/scraper/types";
import type { PublicSharedNovelView } from "@/lib/catalog/types";

function compatTone(state: AdapterInfo["compatibility"]["state"]): "success" | "danger" | "gold" | "cyan" | "neutral" {
  switch (state) {
    case "supported_accessible":
      return "success";
    case "supported_login_restricted":
    case "temporarily_unavailable":
      return "danger";
    case "partial_availability":
    case "layout_changed":
    case "metadata_only_chapters_unavailable":
      return "gold";
    default:
      return "neutral";
  }
}

export default function ArchiverDetectPage() {
  const [url, setUrl] = useState("");
  const [loading, setLoading] = useState(false);
  const [result, setResult] = useState<{
    adapter: AdapterInfo;
    normalizedUrl: string;
    executionMode?: string;
    browserFallbackAvailable?: boolean;
    browserFallbackReason?: string;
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
      }).catch(() => null);
      const matchJson = matchRes && matchRes.ok ? await matchRes.json() : {};
      setResult({
        adapter: detJson.adapter,
        normalizedUrl: detJson.url,
        executionMode: detJson.executionMode,
        browserFallbackAvailable: detJson.browserFallbackAvailable,
        browserFallbackReason: detJson.browserFallbackReason,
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

  const isRestricted =
    result?.adapter.compatibility.state === "supported_login_restricted" ||
    result?.adapter.compatibility.state === "temporarily_unavailable";

  return (
    <ArchiverShell
      title="Source & URL Detection"
      description="Validate a URL against SSRF rules, inspect adapter compatibility and access restrictions, and check if NOVARA has already indexed the novel."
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

        <div className="flex flex-wrap items-center gap-2 text-[11px] font-mono text-text-muted">
          <span>Quick test:</span>
          <button
            type="button"
            onClick={() => setUrl("https://www.wuxiabox.com/novel/")}
            className="text-cyan hover:underline cursor-pointer"
          >
            WuxiaBox
          </button>
          <span>·</span>
          <button
            type="button"
            onClick={() => setUrl("https://wtr-lab.com/en/novel/129339/ninja-world-starting-from-the-night-of-the-nine-tails-hes-gone-wild")}
            className="text-gold hover:underline cursor-pointer"
          >
            WTR-Lab (login-restricted example)
          </button>
          <span>·</span>
          <button
            type="button"
            onClick={() => setUrl("https://www.fanmtl.com/")}
            className="text-text-secondary hover:underline cursor-pointer"
          >
            FanMTL
          </button>
        </div>

        {error && (
          <div className="rounded-xl bg-danger/10 border border-danger/30 px-4 py-3 text-sm text-danger flex items-center gap-2">
            <AlertTriangle size={16} className="shrink-0" /> {error}
          </div>
        )}

        {result && (
          <div className="space-y-4 pt-2 border-t border-border-glass">
            <div className="rounded-xl bg-bg border border-border-glass p-5 space-y-3">
              <div className="flex flex-wrap items-center gap-2">
                {isRestricted ? (
                  <ShieldAlert size={17} className="text-danger" />
                ) : (
                  <CheckCircle2 size={16} className="text-success" />
                )}
                <span className="font-display text-lg font-semibold text-text-primary">
                  {result.adapter.name}
                </span>
                <Badge tone="neutral">v{result.adapter.version}</Badge>
                <Badge tone={compatTone(result.adapter.compatibility.state)}>
                  {result.adapter.compatibility.label}
                </Badge>
                <Badge tone={result.adapter.isGeneric ? "gold" : "cyan"}>
                  {result.adapter.isGeneric ? "Heuristic Fallback" : "Dedicated Adapter"}
                </Badge>
              </div>
              <p className="text-sm text-text-secondary">{result.adapter.compatibility.reason}</p>
              <div className="flex flex-wrap gap-2 text-[11px] font-mono">
                <Badge tone={result.adapter.capabilities.metadata ? "success" : "neutral"}>
                  {result.adapter.capabilities.metadata ? "Metadata OK" : "No Metadata"}
                </Badge>
                <Badge tone={result.adapter.capabilities.chapters ? "success" : "danger"}>
                  {result.adapter.capabilities.chapters ? "Chapters Accessible" : "Chapters Restricted"}
                </Badge>
                <Badge tone={result.adapter.capabilities.pagination ? "arcane" : "neutral"}>
                  {result.adapter.capabilities.pagination ? "Paginated TOC" : "Single-page TOC"}
                </Badge>
                <Badge tone={result.browserFallbackAvailable ? "success" : "neutral"}>
                  {result.browserFallbackAvailable ? "Local Browser Ready" : "HTTP + Cheerio (Serverless)"}
                </Badge>
              </div>
              {result.browserFallbackReason && (
                <p className="text-[11px] text-text-muted font-mono">
                  Execution mode: {result.browserFallbackReason}
                </p>
              )}

              {result.adapter.compatibility.alternatives.length > 0 && (
                <div className="rounded-xl bg-surface-2/60 border border-border-glass p-4 space-y-2.5">
                  <p className="font-mono text-[10px] uppercase tracking-wider text-cyan">
                    Recommended Alternatives (Authorized Content Only)
                  </p>
                  <ul className="list-disc list-inside text-xs text-text-secondary space-y-1">
                    {result.adapter.compatibility.alternatives.map((alt) => (
                      <li key={alt}>{alt}</li>
                    ))}
                  </ul>
                  <div className="flex flex-wrap gap-2 pt-1">
                    <Link href="/archiver/new?tab=file">
                      <Button size="sm" variant="glass">
                        <FileUp size={13} /> Import EPUB / HTML / TXT
                      </Button>
                    </Link>
                    <Link href="/archiver/new?tab=paste">
                      <Button size="sm" variant="outline">
                        <ClipboardPaste size={13} /> Paste Chapter Text
                      </Button>
                    </Link>
                  </div>
                </div>
              )}

              {!isRestricted && (
                <div className="pt-1">
                  <Link href={`/archiver/new?url=${encodeURIComponent(result.normalizedUrl)}`}>
                    <Button size="sm">
                      Open in Guided Import <ArrowRight size={13} />
                    </Button>
                  </Link>
                </div>
              )}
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
                <Link href={`/catalog/${result.novel.slug}`} className="inline-block pt-1">
                  <Button size="sm" variant="glass">
                    View Catalog Entry <ArrowRight size={13} />
                  </Button>
                </Link>
              </div>
            )}
          </div>
        )}
      </div>
    </ArchiverShell>
  );
}
