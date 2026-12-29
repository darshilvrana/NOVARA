"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { FolderHeart, Plus, Lock, Globe } from "lucide-react";
import { useAccountStore } from "@/store/account";
import { Button } from "@/components/ui/Button";
import { Badge } from "@/components/ui/Badge";
import { EmptyState } from "@/components/ui/EmptyState";
import { Select } from "@/components/ui/Select";

interface CollectionSummary {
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

export default function CollectionsPage() {
  const { user, openAuthModal } = useAccountStore();
  const [scope, setScope] = useState<"public" | "mine">("public");
  const [collections, setCollections] = useState<CollectionSummary[]>([]);
  const [showCreate, setShowCreate] = useState(false);
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [visibility, setVisibility] = useState<"public" | "private">("public");
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    const target = scope === "mine" && user ? "mine" : "public";
    fetch(`/api/account/collections?scope=${target}`)
      .then((r) => (r.ok ? r.json() : { collections: [] }))
      .then((d: { collections: CollectionSummary[] }) => {
        if (active) setCollections(d.collections);
      });
    return () => {
      active = false;
    };
  }, [scope, user]);

  async function handleCreate(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    const res = await fetch("/api/account/collections", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name, description, visibility }),
    });
    const d = await res.json();
    if (!res.ok) {
      setError(d.error || "Failed to create collection");
      return;
    }
    setName("");
    setDescription("");
    setShowCreate(false);
    const listRes = await fetch(`/api/account/collections?scope=${scope}`);
    if (listRes.ok) {
      const ld = (await listRes.json()) as { collections: CollectionSummary[] };
      setCollections(ld.collections);
    }
  }

  return (
    <div className="container-archive py-10 sm:py-14 space-y-8">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <p className="font-mono text-[11px] font-medium uppercase tracking-[0.2em] text-cyan mb-2">
            Curated Lists
          </p>
          <h1 className="font-display text-3xl sm:text-5xl font-semibold text-text-primary">
            Collections
          </h1>
          <p className="text-sm text-text-secondary mt-2">
            Organize favorites into private shelves or shareable public lists.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex p-1 rounded-xl panel gap-1">
            <button
              type="button"
              onClick={() => setScope("public")}
              className={`px-3 py-1.5 rounded-lg text-xs font-medium cursor-pointer ${scope === "public" ? "bg-surface-2 text-cyan" : "text-text-secondary"}`}
            >
              Discover
            </button>
            {user && (
              <button
                type="button"
                onClick={() => setScope("mine")}
                className={`px-3 py-1.5 rounded-lg text-xs font-medium cursor-pointer ${scope === "mine" ? "bg-surface-2 text-cyan" : "text-text-secondary"}`}
              >
                Mine
              </button>
            )}
          </div>
          <Button
            size="sm"
            onClick={() => (user ? setShowCreate((v) => !v) : openAuthModal("login"))}
          >
            <Plus size={14} /> New Collection
          </Button>
        </div>
      </div>

      {showCreate && user && (
        <form onSubmit={handleCreate} className="panel p-6 space-y-4 max-w-2xl">
          <h2 className="font-display text-lg font-semibold text-text-primary">Create Collection</h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <input
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Collection title"
              className="h-10 bg-bg border border-border-glass rounded-xl px-3.5 text-sm text-text-primary outline-none"
            />
            <Select
              ariaLabel="Collection visibility"
              value={visibility}
              onChange={(val) => setVisibility(val as "public" | "private")}
              options={[
                { value: "public", label: "Public", description: "Shareable link" },
                { value: "private", label: "Private", description: "Only visible to you" },
              ]}
            />
          </div>
          <textarea
            rows={2}
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            placeholder="Short description (optional)"
            className="w-full bg-bg border border-border-glass rounded-xl p-3.5 text-sm text-text-primary outline-none"
          />
          {error && <p className="text-xs text-danger">{error}</p>}
          <div className="flex gap-2">
            <Button type="submit" size="sm">Create</Button>
            <Button type="button" size="sm" variant="ghost" onClick={() => setShowCreate(false)}>Cancel</Button>
          </div>
        </form>
      )}

      {collections.length === 0 ? (
        <EmptyState
          icon={FolderHeart}
          tone="cyan"
          title="No collections yet"
          description="Create your first collection to group cultivation epics, regression favorites, or your weekend reading list."
          action={
            <Button onClick={() => (user ? setShowCreate(true) : openAuthModal("login"))}>
              Create Collection
            </Button>
          }
        />
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
          {collections.map((c) => (
            <Link
              key={c.id}
              href={`/collections/${c.slug}`}
              className="panel overflow-hidden hover:border-cyan/45 transition-colors group"
            >
              <div
                className="h-24 w-full"
                style={{ background: `linear-gradient(135deg, ${c.coverGradient[0]}, ${c.coverGradient[1]})` }}
              />
              <div className="p-5 space-y-2">
                <div className="flex items-start justify-between gap-2">
                  <h2 className="font-display text-lg font-semibold text-text-primary group-hover:text-cyan truncate">
                    {c.name}
                  </h2>
                  <Badge tone={c.visibility === "public" ? "cyan" : "gold"}>
                    {c.visibility === "public" ? <Globe size={10} /> : <Lock size={10} />}
                    {c.visibility}
                  </Badge>
                </div>
                <p className="text-xs text-text-secondary line-clamp-2 min-h-[2rem]">
                  {c.description || "Curated reading list."}
                </p>
                <p className="text-[11px] font-mono text-text-muted">
                  by @{c.ownerUsername} · {c.novelSlugs.length} novel(s)
                </p>
              </div>
            </Link>
          ))}
        </div>
      )}
    </div>
  );
}
