"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { MessageSquare, ThumbsUp, Trash2, Flag, PenSquare } from "lucide-react";
import { NOVELS, getNovelBySlug } from "@/lib/data/novels";
import { useAccountStore } from "@/store/account";
import { Button } from "@/components/ui/Button";
import { Badge } from "@/components/ui/Badge";
import { EmptyState } from "@/components/ui/EmptyState";
import { Select } from "@/components/ui/Select";
import { Checkbox } from "@/components/ui/Toggle";
import { timeAgo } from "@/lib/utils";

interface ReviewFeedItem {
  id: string;
  novelSlug: string;
  rating: number;
  title: string;
  body: string;
  hasSpoilers: boolean;
  helpfulCount: number;
  viewerLiked: boolean;
  isOwner: boolean;
  authorUsername: string;
  authorDisplayName: string;
  authorAvatarColor: string;
  createdAt: string;
}

export default function ReviewsPage() {
  const { user, openAuthModal } = useAccountStore();
  const [sort, setSort] = useState<"recent" | "helpful" | "rating">("recent");
  const [reviews, setReviews] = useState<ReviewFeedItem[]>([]);
  const [showForm, setShowForm] = useState(false);
  const [novelSlug, setNovelSlug] = useState(NOVELS[0]?.slug || "");
  const [title, setTitle] = useState("");
  const [body, setBody] = useState("");
  const [rating, setRating] = useState(5);
  const [hasSpoilers, setHasSpoilers] = useState(false);
  const [revealedSpoilers, setRevealedSpoilers] = useState<Set<string>>(new Set());
  const [msg, setMsg] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    fetch(`/api/account/reviews?sort=${sort}`)
      .then((r) => (r.ok ? r.json() : { reviews: [] }))
      .then((d: { reviews: ReviewFeedItem[] }) => {
        if (active) setReviews(d.reviews);
      });
    return () => {
      active = false;
    };
  }, [sort]);

  async function submitReview(e: React.FormEvent) {
    e.preventDefault();
    setMsg(null);
    const res = await fetch("/api/account/reviews", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ novelSlug, title, body, rating, hasSpoilers }),
    });
    const d = await res.json();
    if (!res.ok) {
      setMsg(d.error || "Could not post review");
      return;
    }
    setTitle("");
    setBody("");
    setShowForm(false);
    const listRes = await fetch(`/api/account/reviews?sort=${sort}`);
    if (listRes.ok) {
      const ld = (await listRes.json()) as { reviews: ReviewFeedItem[] };
      setReviews(ld.reviews);
    }
  }

  async function react(id: string, action: "helpful" | "report") {
    if (!user) {
      openAuthModal("login");
      return;
    }
    const res = await fetch(`/api/account/reviews/${encodeURIComponent(id)}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action }),
    });
    if (!res.ok) return;
    if (action === "report") {
      setMsg("Review reported.");
      return;
    }
    const d = (await res.json()) as { helpfulCount: number; liked: boolean };
    setReviews((prev) =>
      prev.map((r) =>
        r.id === id ? { ...r, helpfulCount: d.helpfulCount, viewerLiked: d.liked } : r
      )
    );
  }

  async function remove(id: string) {
    const res = await fetch(`/api/account/reviews/${encodeURIComponent(id)}`, { method: "DELETE" });
    if (res.ok) setReviews((prev) => prev.filter((r) => r.id !== id));
  }

  return (
    <div className="container-archive py-10 sm:py-14 space-y-8 max-w-4xl">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <p className="font-mono text-[11px] font-medium uppercase tracking-[0.2em] text-cyan mb-2">
            Community Voices
          </p>
          <h1 className="font-display text-3xl sm:text-5xl font-semibold text-text-primary">
            Reviews
          </h1>
        </div>
        <div className="flex items-center gap-2">
          <Select
            ariaLabel="Sort reviews"
            labelPrefix="Sort"
            value={sort}
            onChange={(val) => setSort(val as "recent" | "helpful" | "rating")}
            options={[
              { value: "recent", label: "Most recent" },
              { value: "helpful", label: "Most helpful" },
              { value: "rating", label: "Highest rated" },
            ]}
            menuAlign="right"
            className="w-[185px]"
          />
          <Button
            size="sm"
            onClick={() => (user ? setShowForm((v) => !v) : openAuthModal("login"))}
          >
            <PenSquare size={14} /> Write Review
          </Button>
        </div>
      </div>

      {msg && (
        <p className="rounded-xl bg-cyan/10 border border-cyan/30 px-4 py-2.5 text-xs font-mono text-cyan">
          {msg}
        </p>
      )}

      {showForm && user && (
        <form onSubmit={submitReview} className="panel p-6 space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-[1fr_140px] gap-4">
            <Select
              ariaLabel="Select novel"
              searchable
              value={novelSlug}
              onChange={setNovelSlug}
              options={NOVELS.map((n) => ({ value: n.slug, label: n.title, description: n.author }))}
            />
            <Select
              ariaLabel="Select rating"
              value={String(rating)}
              onChange={(val) => setRating(Number(val))}
              options={[5, 4, 3, 2, 1].map((n) => ({ value: String(n), label: `${n} Stars` }))}
            />
          </div>
          <input
            required
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="Review headline"
            className="w-full h-10 bg-bg border border-border-glass rounded-xl px-3.5 text-sm text-text-primary outline-none"
          />
          <textarea
            required
            rows={4}
            value={body}
            onChange={(e) => setBody(e.target.value)}
            placeholder="Share your honest thoughts (min 10 characters)…"
            className="w-full bg-bg border border-border-glass rounded-xl p-3.5 text-sm text-text-primary outline-none"
          />
          <Checkbox
            checked={hasSpoilers}
            onChange={setHasSpoilers}
            label="Contains spoilers"
          />
          <div className="flex gap-2">
            <Button type="submit" size="sm">Publish Review</Button>
            <Button type="button" size="sm" variant="ghost" onClick={() => setShowForm(false)}>Cancel</Button>
          </div>
        </form>
      )}

      {reviews.length === 0 ? (
        <EmptyState
          icon={MessageSquare}
          tone="cyan"
          title="No community reviews yet"
          description="Be the first reader to publish an honest review and earn the First Critique achievement."
          action={
            <Button onClick={() => (user ? setShowForm(true) : openAuthModal("login"))}>
              Write the First Review
            </Button>
          }
        />
      ) : (
        <div className="space-y-4">
          {reviews.map((r) => {
            const novel = getNovelBySlug(r.novelSlug);
            const hiddenSpoiler = r.hasSpoilers && !revealedSpoilers.has(r.id);
            return (
              <article key={r.id} className="panel p-5 sm:p-6 space-y-3">
                <div className="flex items-start justify-between gap-3">
                  <div className="flex items-center gap-3">
                    <div
                      className="h-9 w-9 rounded-full grid place-items-center text-white text-xs font-semibold shrink-0"
                      style={{ background: r.authorAvatarColor }}
                    >
                      {r.authorDisplayName.slice(0, 1).toUpperCase()}
                    </div>
                    <div>
                      <Link href={`/profile/${r.authorUsername}`} className="text-sm font-medium text-text-primary hover:text-cyan">
                        {r.authorDisplayName}
                      </Link>
                      <p className="text-[11px] font-mono text-text-muted">
                        @{r.authorUsername} · {timeAgo(r.createdAt)}
                      </p>
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    <Badge tone="gold">{r.rating}★</Badge>
                    {r.hasSpoilers && <Badge tone="danger">Spoilers</Badge>}
                  </div>
                </div>

                <div>
                  <Link href={`/novel/${r.novelSlug}`} className="text-xs font-mono text-cyan hover:underline">
                    {novel?.title ?? r.novelSlug}
                  </Link>
                  <h2 className="font-display text-lg font-semibold text-text-primary mt-0.5">{r.title}</h2>
                </div>

                {hiddenSpoiler ? (
                  <button
                    type="button"
                    onClick={() =>
                      setRevealedSpoilers((prev) => new Set(prev).add(r.id))
                    }
                    className="w-full py-3 rounded-xl bg-surface-2 border border-dashed border-danger/35 text-xs font-mono text-danger cursor-pointer hover:bg-danger/10"
                  >
                    Spoiler warning — click to reveal review
                  </button>
                ) : (
                  <p className="text-sm text-text-secondary leading-relaxed">{r.body}</p>
                )}

                <div className="flex items-center justify-between pt-2 border-t border-border-glass/60">
                  <button
                    type="button"
                    onClick={() => react(r.id, "helpful")}
                    className={`inline-flex items-center gap-1.5 text-xs font-mono cursor-pointer transition-colors ${
                      r.viewerLiked ? "text-cyan" : "text-text-muted hover:text-text-primary"
                    }`}
                  >
                    <ThumbsUp size={13} /> Helpful ({r.helpfulCount})
                  </button>
                  <div className="flex items-center gap-3">
                    {!r.isOwner && (
                      <button
                        type="button"
                        onClick={() => react(r.id, "report")}
                        className="inline-flex items-center gap-1 text-xs text-text-muted hover:text-danger cursor-pointer"
                      >
                        <Flag size={12} /> Report
                      </button>
                    )}
                    {r.isOwner && (
                      <button
                        type="button"
                        onClick={() => remove(r.id)}
                        className="inline-flex items-center gap-1 text-xs text-danger hover:underline cursor-pointer"
                      >
                        <Trash2 size={12} /> Delete
                      </button>
                    )}
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
}
