"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { ArrowLeft, Trash2, Plus, X, Lock, Share2, Check } from "lucide-react";
import { NOVELS, getNovelBySlug } from "@/lib/data/novels";
import { NovelCard } from "@/components/home/NovelCard";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { EmptyState } from "@/components/ui/EmptyState";
import { Select } from "@/components/ui/Select";

interface CollectionDetail {
  id: string;
  slug: string;
  name: string;
  description: string;
  visibility: "public" | "private";
  novelSlugs: string[];
  coverGradient: [string, string];
  ownerUsername: string;
  ownerDisplayName: string;
  isOwner: boolean;
}

export default function CollectionDetailPage() {
  const params = useParams<{ slug: string }>();
  const router = useRouter();
  const [col, setCol] = useState<CollectionDetail | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [addSlug, setAddSlug] = useState(NOVELS[0]?.slug || "");
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    let active = true;
    fetch(`/api/account/collections/${encodeURIComponent(params.slug)}`)
      .then(async (r) => {
        if (!r.ok) {
          const j = (await r.json().catch(() => ({}))) as { error?: string };
          throw new Error(j.error || "Collection not found");
        }
        return r.json();
      })
      .then((d: { collection: CollectionDetail }) => {
        if (active) setCol(d.collection);
      })
      .catch((err) => {
        if (active) setError(err instanceof Error ? err.message : "Failed to load collection");
      });
    return () => {
      active = false;
    };
  }, [params.slug]);

  async function saveSlugs(nextSlugs: string[]) {
    if (!col) return;
    const res = await fetch(`/api/account/collections/${encodeURIComponent(col.slug)}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ novelSlugs: nextSlugs }),
    });
    if (res.ok) setCol({ ...col, novelSlugs: nextSlugs });
  }

  async function removeCollection() {
    if (!col) return;
    const res = await fetch(`/api/account/collections/${encodeURIComponent(col.slug)}`, {
      method: "DELETE",
    });
    if (res.ok) router.push("/collections");
  }

  if (error) {
    return (
      <div className="container-archive py-14">
        <EmptyState
          icon={Lock}
          tone="danger"
          title="Collection unavailable"
          description={error}
          action={<Link href="/collections"><Button variant="outline">All Collections</Button></Link>}
        />
      </div>
    );
  }

  if (!col) return <div className="container-archive py-14 text-sm text-text-muted">Loading…</div>;

  return (
    <div className="container-archive py-10 sm:py-14 space-y-8">
      <div>
        <Link href="/collections" className="inline-flex items-center gap-1.5 text-xs font-mono uppercase tracking-wider text-text-secondary hover:text-cyan mb-4">
          <ArrowLeft size={13} /> All Collections
        </Link>
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
          <div className="space-y-2">
            <div className="flex items-center gap-2">
              <Badge tone={col.visibility === "public" ? "cyan" : "gold"}>{col.visibility}</Badge>
              <span className="text-xs font-mono text-text-muted">by @{col.ownerUsername}</span>
            </div>
            <h1 className="font-display text-3xl sm:text-5xl font-semibold text-text-primary">{col.name}</h1>
            {col.description && <p className="text-sm text-text-secondary max-w-2xl">{col.description}</p>}
          </div>
          <div className="flex flex-wrap gap-2">
            <Button
              size="sm"
              variant="glass"
              onClick={() => {
                navigator.clipboard?.writeText(window.location.href).catch(() => {});
                setCopied(true);
                setTimeout(() => setCopied(false), 1800);
              }}
            >
              {copied ? <Check size={14} className="text-success" /> : <Share2 size={14} />}
              {copied ? "Link Copied" : "Share"}
            </Button>
            {col.isOwner && (
              <Button size="sm" variant="danger" onClick={removeCollection}>
                <Trash2 size={14} /> Delete
              </Button>
            )}
          </div>
        </div>
      </div>

      {col.isOwner && (
        <div className="panel p-4 flex flex-col sm:flex-row gap-3 items-stretch sm:items-center max-w-xl">
          <Select
            ariaLabel="Add novel to collection"
            searchable
            value={addSlug}
            onChange={setAddSlug}
            options={NOVELS.map((n) => ({ value: n.slug, label: n.title, description: n.author }))}
            className="flex-1"
          />
          <Button
            size="sm"
            onClick={() => {
              if (!col.novelSlugs.includes(addSlug)) {
                saveSlugs([...col.novelSlugs, addSlug]);
              }
            }}
          >
            <Plus size={14} /> Add Novel
          </Button>
        </div>
      )}

      {col.novelSlugs.length === 0 ? (
        <EmptyState
          icon={Plus}
          title="This collection is empty"
          description={col.isOwner ? "Add novels using the picker above." : "No novels have been added yet."}
        />
      ) : (
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-5">
          {col.novelSlugs.map((slug) => {
            const novel = getNovelBySlug(slug);
            if (!novel) return null;
            return (
              <div key={slug} className="relative group">
                <NovelCard novel={novel} />
                {col.isOwner && (
                  <button
                    type="button"
                    onClick={() => saveSlugs(col.novelSlugs.filter((s) => s !== slug))}
                    aria-label={`Remove ${novel.title}`}
                    className="absolute top-2 left-2 z-20 h-7 w-7 rounded-full bg-black/70 border border-white/20 text-white grid place-items-center opacity-0 group-hover:opacity-100 transition-opacity cursor-pointer"
                  >
                    <X size={13} />
                  </button>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
