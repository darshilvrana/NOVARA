"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { BookOpen, ExternalLink, Sparkles, ArrowRight } from "lucide-react";
import type { PublicSharedNovelView } from "@/lib/catalog/types";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { SectionHeading } from "@/components/ui/SectionHeading";
import { timeAgo } from "@/lib/utils";

export function SharedDiscoverySection({
  compact = false,
  kind = "all",
}: {
  compact?: boolean;
  kind?: "all" | "original" | "authorized_import" | "external_discovery";
}) {
  const [novels, setNovels] = useState<PublicSharedNovelView[]>([]);
  const [loaded, setLoaded] = useState(false);

  useEffect(() => {
    let active = true;
    fetch(`/api/catalog?kind=${kind}&sort=recent`)
      .then((r) => (r.ok ? r.json() : { novels: [] }))
      .then((d: { novels: PublicSharedNovelView[] }) => {
        if (!active) return;
        setNovels(d.novels);
        setLoaded(true);
      })
      .catch(() => {
        if (active) setLoaded(true);
      });
    return () => {
      active = false;
    };
  }, [kind]);

  if (!loaded || novels.length === 0) return null;

  return (
    <section className="space-y-6">
      {!compact && (
        <SectionHeading
          eyebrow="Hybrid Public Catalog · Shared Index"
          title="Recently Discovered & Published"
          description="Live external discovery listings (metadata only) and community-published original or authorized novels."
          href="/archiver"
          hrefLabel="Open Archiver"
        />
      )}

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
        {novels.map((n) => (
          <div
            key={n.id}
            className="panel p-5 flex flex-col justify-between gap-4 hover:border-cyan/45 transition-colors"
          >
            <div className="flex items-start gap-4 min-w-0">
              <div className="h-24 w-16 rounded-xl bg-gradient-to-br from-arcane/35 to-cyan/25 border border-white/10 grid place-items-center shrink-0 overflow-hidden">
                {n.coverUrl ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={n.coverUrl} alt={n.title} className="h-full w-full object-cover" />
                ) : (
                  <BookOpen size={22} className="text-cyan" />
                )}
              </div>
              <div className="min-w-0 flex-1 space-y-1.5">
                <div className="flex flex-wrap items-center gap-1.5">
                  <Badge
                    tone={
                      n.kind === "original"
                        ? "arcane"
                        : n.kind === "authorized_import"
                        ? "success"
                        : "cyan"
                    }
                  >
                    {n.badge}
                  </Badge>
                  {!n.readableOnNovara && <Badge tone="neutral">Metadata Only</Badge>}
                </div>
                <Link
                  href={`/catalog/${n.slug}`}
                  className="font-display text-base font-semibold text-text-primary hover:text-cyan line-clamp-2 leading-snug block"
                >
                  {n.title}
                </Link>
                <p className="text-xs text-text-secondary truncate">{n.author}</p>
                <p className="text-[11px] font-mono text-text-muted">
                  {n.totalIndexedChapters} indexed ch · {n.primarySourceName || "External"} · {timeAgo(n.updatedAt)}
                </p>
              </div>
            </div>

            <div className="flex items-center gap-2 pt-3 border-t border-border-glass">
              <Link href={`/catalog/${n.slug}`} className="flex-1">
                <Button size="sm" variant={n.readableOnNovara ? "primary" : "glass"} className="w-full">
                  {n.readableOnNovara ? (
                    <>
                      <Sparkles size={13} /> Read on NOVARA
                    </>
                  ) : (
                    <>
                      Details <ArrowRight size={13} />
                    </>
                  )}
                </Button>
              </Link>
              {!n.readableOnNovara && n.primarySourceUrl && (
                <a href={n.primarySourceUrl} target="_blank" rel="noopener noreferrer">
                  <Button size="sm" variant="outline" title="Open original source">
                    <ExternalLink size={13} /> Source
                  </Button>
                </a>
              )}
            </div>
          </div>
        ))}
      </div>
    </section>
  );
}
