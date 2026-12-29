"use client";

import { useState } from "react";
import { ThumbsUp, MessageCircle, PenSquare } from "lucide-react";
import { Novel, Review } from "@/types/novel";
import { RatingStars } from "@/components/ui/RatingStars";
import { Button } from "@/components/ui/Button";
import { timeAgo } from "@/lib/utils";

function ReviewRow({ review }: { review: Review }) {
  const [liked, setLiked] = useState(false);
  const [likes, setLikes] = useState(review.likes);

  return (
    <div className="py-5 border-b border-border-glass/70 last:border-0">
      <div className="flex items-start gap-3.5">
        <span
          className="h-9 w-9 rounded-full shrink-0 grid place-items-center text-xs font-semibold text-white shadow-sm"
          style={{ background: review.avatarColor }}
        >
          {review.user.slice(0, 1).toUpperCase()}
        </span>
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1">
            <span className="text-sm font-medium text-text-primary">{review.user}</span>
            <RatingStars rating={review.rating} size={11} />
            <span className="text-xs text-text-muted font-mono">{timeAgo(review.createdAt)}</span>
          </div>
          <p className="text-sm text-text-secondary mt-1.5 leading-relaxed">
            {review.body}
          </p>
          <div className="flex items-center gap-4 mt-3">
            <button
              type="button"
              onClick={() => {
                setLiked((v) => !v);
                setLikes((n) => n + (liked ? -1 : 1));
              }}
              className={`inline-flex items-center gap-1.5 text-xs font-mono transition-colors cursor-pointer ${
                liked ? "text-cyan" : "text-text-muted hover:text-text-primary"
              }`}
            >
              <ThumbsUp size={13} className={liked ? "fill-cyan/30" : ""} /> {likes}
            </button>
            <span className="inline-flex items-center gap-1.5 text-xs font-mono text-text-muted">
              <MessageCircle size={13} /> {review.replies} replies
            </span>
          </div>
        </div>
      </div>
    </div>
  );
}

export function ReviewSection({ novel }: { novel: Novel }) {
  const [showForm, setShowForm] = useState(false);
  const dist = [5, 4, 3, 2, 1].map((star) => ({
    star,
    pct:
      Math.round(
        (novel.reviews.filter((r) => Math.round(r.rating) === star).length /
          Math.max(novel.reviews.length, 1)) *
          100
      ) || 0,
  }));

  return (
    <section className="panel p-5 sm:p-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 mb-6">
        <h3 className="font-display text-2xl font-semibold text-text-primary">
          Reviews &amp; Ratings
        </h3>
        <Button size="sm" variant="glass" onClick={() => setShowForm((v) => !v)}>
          <PenSquare size={14} /> Write a review
        </Button>
      </div>

      <div className="grid sm:grid-cols-[auto_1fr] gap-6 mb-8 pb-6 border-b border-border-glass">
        <div className="text-center sm:border-r sm:border-border-glass sm:pr-8 flex flex-col items-center justify-center">
          <p className="font-display text-5xl font-semibold text-gradient-arcane tabular-nums">
            {novel.rating.toFixed(1)}
          </p>
          <div className="mt-1">
            <RatingStars rating={novel.rating} size={14} />
          </div>
          <p className="text-xs text-text-muted mt-1.5 font-mono">
            {novel.ratingCount.toLocaleString()} ratings
          </p>
        </div>
        <div className="flex-1 space-y-2 self-center">
          {dist.map((d) => (
            <div key={d.star} className="flex items-center gap-3 text-xs">
              <span className="w-7 text-text-muted font-mono">{d.star}★</span>
              <div className="flex-1 h-2 rounded-full bg-surface-2 overflow-hidden">
                <div
                  className="h-full rounded-full bg-[image:var(--grad-arcane)]"
                  style={{ width: `${d.pct}%` }}
                />
              </div>
              <span className="w-9 text-text-muted font-mono text-right">{d.pct}%</span>
            </div>
          ))}
        </div>
      </div>

      {showForm && (
        <div className="mb-6 p-4 rounded-xl bg-bg border border-border-glass space-y-3">
          <textarea
            placeholder="Share what worked (or didn't) — please keep it spoiler-free."
            className="w-full bg-transparent outline-none text-sm text-text-primary placeholder:text-text-muted resize-none h-24 leading-relaxed"
          />
          <div className="flex justify-end gap-2">
            <Button size="sm" variant="ghost" onClick={() => setShowForm(false)}>
              Cancel
            </Button>
            <Button size="sm" onClick={() => setShowForm(false)}>
              Close draft
            </Button>
          </div>
        </div>
      )}

      <div>
        {novel.reviews.map((r) => (
          <ReviewRow key={r.id} review={r} />
        ))}
      </div>
    </section>
  );
}
