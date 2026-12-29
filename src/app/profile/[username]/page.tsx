"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import {
  BookOpen,
  Edit3,
  FolderHeart,
  Lock,
  MessageSquare,
  Star,
  Trophy,
  BarChart3,
} from "lucide-react";
import type { PublicProfile } from "@/lib/account/types";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { EmptyState } from "@/components/ui/EmptyState";
import { timeAgo } from "@/lib/utils";

interface ProfileResponse {
  profile: PublicProfile;
  collections: {
    id: string;
    slug: string;
    name: string;
    description: string;
    visibility: "public" | "private";
    novelSlugs: string[];
    coverGradient: [string, string];
  }[];
  reviews: {
    id: string;
    novelSlug: string;
    rating: number;
    title: string;
    body: string;
    hasSpoilers: boolean;
    helpfulCount: number;
    createdAt: string;
  }[];
  isOwner: boolean;
}

export default function UserProfilePage() {
  const params = useParams<{ username: string }>();
  const username = params.username;
  const [data, setData] = useState<ProfileResponse | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    fetch(`/api/account/profiles/${encodeURIComponent(username)}`)
      .then(async (r) => {
        if (!r.ok) {
          const j = (await r.json().catch(() => ({}))) as { error?: string };
          throw new Error(j.error || "Profile not found");
        }
        return r.json();
      })
      .then((json: ProfileResponse) => {
        if (active) setData(json);
      })
      .catch((err) => {
        if (active) setError(err instanceof Error ? err.message : "Failed to load profile");
      });
    return () => {
      active = false;
    };
  }, [username]);

  if (error) {
    return (
      <div className="container-archive py-14">
        <EmptyState
          icon={Lock}
          tone="danger"
          title="Profile unavailable"
          description={error}
          action={
            <Link href="/">
              <Button variant="outline">Back to Home</Button>
            </Link>
          }
        />
      </div>
    );
  }

  if (!data) {
    return <div className="container-archive py-14 text-sm text-text-muted">Loading profile…</div>;
  }

  const { profile, collections, reviews, isOwner } = data;
  const [g1, g2] = profile.bannerGradient;

  return (
    <div className="w-full">
      {/* Banner */}
      <div
        className="h-44 sm:h-52 w-full border-b border-border-glass relative overflow-hidden"
        style={{ background: `linear-gradient(135deg, ${g1}, ${g2})` }}
      >
        <div className="absolute inset-0 bg-gradient-to-t from-bg via-bg/20 to-transparent" />
      </div>

      <div className="container-archive -mt-14 pb-16 space-y-10 relative">
        {/* Profile Header */}
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-5">
          <div className="flex items-end gap-5">
            <div
              className="h-24 w-24 sm:h-28 sm:w-28 rounded-3xl border-4 border-bg shadow-[var(--shadow-depth)] grid place-items-center text-white font-display text-4xl font-semibold overflow-hidden shrink-0"
              style={{ background: profile.avatarColor }}
            >
              {profile.avatarUrl ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={profile.avatarUrl} alt={profile.displayName} className="h-full w-full object-cover" />
              ) : (
                profile.displayName.slice(0, 1).toUpperCase()
              )}
            </div>
            <div className="pb-1 space-y-1">
              <div className="flex flex-wrap items-center gap-2">
                <h1 className="font-display text-2xl sm:text-4xl font-semibold text-text-primary">
                  {profile.displayName}
                </h1>
                {profile.profileVisibility === "private" && (
                  <Badge tone="gold">
                    <Lock size={10} /> Private
                  </Badge>
                )}
              </div>
              <p className="font-mono text-xs text-text-muted">
                @{profile.username} · Joined {new Date(profile.createdAt).toLocaleDateString()}
              </p>
            </div>
          </div>

          {isOwner && (
            <div className="flex flex-wrap gap-2">
              <Link href="/settings/profile">
                <Button size="sm" variant="glass">
                  <Edit3 size={14} /> Edit Profile
                </Button>
              </Link>
              <Link href="/statistics">
                <Button size="sm" variant="outline">
                  <BarChart3 size={14} /> Statistics
                </Button>
              </Link>
            </div>
          )}
        </div>

        {profile.profileVisibility === "private" && !isOwner ? (
          <EmptyState
            icon={Lock}
            title="This profile is private"
            description="The reader has hidden their bio, activity, collections, and reviews."
          />
        ) : (
          <>
            {profile.bio && (
              <p className="text-base text-text-secondary max-w-2xl leading-relaxed">
                {profile.bio}
              </p>
            )}

            {profile.favoriteGenres.length > 0 && (
              <div className="flex flex-wrap gap-2">
                {profile.favoriteGenres.map((g) => (
                  <Link key={g} href={`/genres/${encodeURIComponent(g.toLowerCase())}`}>
                    <Badge tone="arcane">{g}</Badge>
                  </Link>
                ))}
              </div>
            )}

            {profile.stats && (
              <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3.5">
                {[
                  { label: "In Library", value: profile.stats.novelsInLibrary, icon: BookOpen },
                  { label: "Completed", value: profile.stats.completedNovels, icon: Star },
                  { label: "Chapters Read", value: profile.stats.chaptersRead, icon: BookOpen },
                  { label: "Collections", value: profile.stats.collectionsCount, icon: FolderHeart },
                  { label: "Reviews", value: profile.stats.reviewsCount, icon: MessageSquare },
                  { label: "Achievements", value: profile.stats.achievementsUnlocked, icon: Trophy },
                ].map((s) => (
                  <div key={s.label} className="panel p-4">
                    <p className="text-[11px] font-mono uppercase tracking-wider text-text-muted">
                      {s.label}
                    </p>
                    <p className="font-display text-2xl font-semibold text-text-primary mt-1 tabular-nums">
                      {s.value}
                    </p>
                  </div>
                ))}
              </div>
            )}

            {/* Collections */}
            <section className="space-y-4">
              <div className="flex items-center justify-between">
                <h2 className="font-display text-2xl font-semibold text-text-primary">Collections</h2>
                {isOwner && (
                  <Link href="/collections" className="text-xs font-mono text-cyan hover:underline">
                    Manage →
                  </Link>
                )}
              </div>
              {collections.length === 0 ? (
                <p className="text-sm text-text-muted">No visible collections yet.</p>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                  {collections.map((c) => (
                    <Link
                      key={c.id}
                      href={`/collections/${c.slug}`}
                      className="panel p-5 hover:border-cyan/45 transition-colors space-y-2"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <h3 className="font-display text-lg font-semibold text-text-primary truncate">
                          {c.name}
                        </h3>
                        <Badge tone={c.visibility === "public" ? "cyan" : "gold"}>
                          {c.visibility}
                        </Badge>
                      </div>
                      <p className="text-xs text-text-secondary line-clamp-2">{c.description}</p>
                      <p className="text-[11px] font-mono text-text-muted">
                        {c.novelSlugs.length} novel(s)
                      </p>
                    </Link>
                  ))}
                </div>
              )}
            </section>

            {/* Reviews */}
            <section className="space-y-4">
              <div className="flex items-center justify-between">
                <h2 className="font-display text-2xl font-semibold text-text-primary">Reviews</h2>
                <Link
                  href={`/profile/${profile.username}/reviews`}
                  className="text-xs font-mono text-cyan hover:underline"
                >
                  All reviews →
                </Link>
              </div>
              {reviews.length === 0 ? (
                <p className="text-sm text-text-muted">No reviews published yet.</p>
              ) : (
                <div className="panel divide-y divide-border-glass">
                  {reviews.slice(0, 5).map((r) => (
                    <div key={r.id} className="p-5 space-y-1.5">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-medium text-sm text-text-primary">{r.title}</span>
                        <Badge tone="gold">{r.rating}★</Badge>
                        {r.hasSpoilers && <Badge tone="danger">Spoilers</Badge>}
                        <span className="text-xs font-mono text-text-muted">{timeAgo(r.createdAt)}</span>
                      </div>
                      <p className="text-sm text-text-secondary leading-relaxed">{r.body}</p>
                    </div>
                  ))}
                </div>
              )}
            </section>
          </>
        )}
      </div>
    </div>
  );
}
