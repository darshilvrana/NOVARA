"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { ArrowLeft, MessageSquare } from "lucide-react";
import { Badge } from "@/components/ui/Badge";
import { EmptyState } from "@/components/ui/EmptyState";
import { timeAgo } from "@/lib/utils";

interface ReviewItem {
  id: string;
  novelSlug: string;
  rating: number;
  title: string;
  body: string;
  hasSpoilers: boolean;
  helpfulCount: number;
  createdAt: string;
}

export default function ProfileReviewsPage() {
  const params = useParams<{ username: string }>();
  const username = params.username;
  const [reviews, setReviews] = useState<ReviewItem[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;
    fetch(`/api/account/reviews?username=${encodeURIComponent(username)}`)
      .then((r) => (r.ok ? r.json() : { reviews: [] }))
      .then((d: { reviews: ReviewItem[] }) => {
        if (!active) return;
        setReviews(d.reviews);
        setLoading(false);
      })
      .catch(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [username]);

  return (
    <div className="container-archive py-10 sm:py-14 space-y-6 max-w-4xl">
      <div>
        <Link
          href={`/profile/${username}`}
          className="inline-flex items-center gap-1.5 text-xs font-mono uppercase tracking-wider text-text-secondary hover:text-cyan mb-3"
        >
          <ArrowLeft size={13} /> Back to @{username}
        </Link>
        <h1 className="font-display text-3xl sm:text-4xl font-semibold text-text-primary">
          Reviews by @{username}
        </h1>
      </div>

      {loading ? (
        <div className="text-sm text-text-muted">Loading reviews…</div>
      ) : reviews.length === 0 ? (
        <EmptyState
          icon={MessageSquare}
          title="No reviews yet"
          description={`@${username} hasn't posted any public reviews yet.`}
        />
      ) : (
        <div className="panel divide-y divide-border-glass">
          {reviews.map((r) => (
            <div key={r.id} className="p-5 space-y-2">
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="font-display text-lg font-semibold text-text-primary">{r.title}</h2>
                <Badge tone="gold">{r.rating}★</Badge>
                {r.hasSpoilers && <Badge tone="danger">Spoilers</Badge>}
                <span className="text-xs font-mono text-text-muted">{timeAgo(r.createdAt)}</span>
              </div>
              <Link href={`/novel/${r.novelSlug}`} className="text-xs font-mono text-cyan hover:underline">
                {r.novelSlug}
              </Link>
              <p className="text-sm text-text-secondary leading-relaxed">{r.body}</p>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
