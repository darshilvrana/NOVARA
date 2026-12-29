"use client";

import { useState } from "react";
import Link from "next/link";
import { CheckCircle2, ExternalLink } from "lucide-react";
import { SettingsShell } from "@/components/account/SettingsShell";
import { AuthRequiredCard } from "@/components/account/AuthModal";
import { useAccountStore } from "@/store/account";
import { ALL_GENRES } from "@/lib/data/novels";
import type { SafeUser } from "@/lib/account/types";
import { Button } from "@/components/ui/Button";
import { Select } from "@/components/ui/Select";
import { ToggleSwitch } from "@/components/ui/Toggle";
import { cn } from "@/lib/utils";

const AVATAR_COLORS = ["#8b5cf6", "#06b6d4", "#ec4899", "#f59e0b", "#10b981", "#6366f1", "#ef4444"];

function ProfileForm({ user }: { user: SafeUser }) {
  const setUser = useAccountStore((s) => s.setUser);
  const [displayName, setDisplayName] = useState(user.displayName);
  const [username, setUsername] = useState(user.username);
  const [bio, setBio] = useState(user.bio);
  const [avatarUrl, setAvatarUrl] = useState(user.avatarUrl);
  const [avatarColor, setAvatarColor] = useState(user.avatarColor);
  const [favoriteGenres, setFavoriteGenres] = useState<string[]>(user.favoriteGenres);
  const [profileVisibility, setProfileVisibility] = useState<"public" | "private">(user.profileVisibility);
  const [activityPublic, setActivityPublic] = useState(user.activityPublic);
  const [saving, setSaving] = useState(false);
  const [msg, setMsg] = useState<{ text: string; ok: boolean } | null>(null);

  async function save(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    setMsg(null);
    try {
      const res = await fetch("/api/account/profile", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          displayName,
          username,
          bio,
          avatarUrl,
          avatarColor,
          favoriteGenres,
          profileVisibility,
          activityPublic,
        }),
      });
      const d = await res.json();
      if (!res.ok) {
        setMsg({ text: d.error || "Failed to update profile", ok: false });
        return;
      }
      setUser(d.user);
      setMsg({ text: "Profile updated successfully.", ok: true });
    } finally {
      setSaving(false);
    }
  }

  function toggleGenre(g: string) {
    setFavoriteGenres((prev) =>
      prev.includes(g) ? prev.filter((x) => x !== g) : prev.length < 8 ? [...prev, g] : prev
    );
  }

  return (
    <form onSubmit={save} className="panel p-6 space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4 pb-5 border-b border-border-glass">
        <div className="flex items-center gap-4">
          <div
            className="h-14 w-14 rounded-2xl grid place-items-center text-white font-display text-2xl font-semibold overflow-hidden"
            style={{ background: avatarColor }}
          >
            {avatarUrl ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={avatarUrl} alt={displayName} className="h-full w-full object-cover" />
            ) : (
              (displayName || user.username).slice(0, 1).toUpperCase()
            )}
          </div>
          <div>
            <p className="font-display font-semibold text-text-primary">{displayName || user.displayName}</p>
            <p className="font-mono text-xs text-text-muted">@{username || user.username}</p>
          </div>
        </div>
        <Link
          href={`/profile/${user.username}`}
          className="inline-flex items-center gap-1.5 text-xs font-mono text-cyan hover:underline"
        >
          View Profile <ExternalLink size={12} />
        </Link>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <label className="space-y-1.5">
          <span className="text-xs font-mono uppercase tracking-wider text-text-muted">Display Name</span>
          <input
            value={displayName}
            onChange={(e) => setDisplayName(e.target.value)}
            required
            className="w-full h-10 bg-bg border border-border-glass focus:border-cyan/60 rounded-xl px-3.5 text-sm text-text-primary outline-none"
          />
        </label>
        <label className="space-y-1.5">
          <span className="text-xs font-mono uppercase tracking-wider text-text-muted">Username</span>
          <input
            value={username}
            onChange={(e) => setUsername(e.target.value)}
            required
            className="w-full h-10 bg-bg border border-border-glass focus:border-cyan/60 rounded-xl px-3.5 text-sm font-mono text-text-primary outline-none"
          />
        </label>
      </div>

      <label className="block space-y-1.5">
        <span className="text-xs font-mono uppercase tracking-wider text-text-muted">Bio</span>
        <textarea
          rows={3}
          value={bio}
          onChange={(e) => setBio(e.target.value)}
          maxLength={400}
          placeholder="Tell other readers what worlds you love…"
          className="w-full bg-bg border border-border-glass focus:border-cyan/60 rounded-xl p-3.5 text-sm text-text-primary outline-none resize-y"
        />
      </label>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <label className="space-y-1.5">
          <span className="text-xs font-mono uppercase tracking-wider text-text-muted">
            Avatar Image URL (optional)
          </span>
          <input
            type="url"
            value={avatarUrl}
            onChange={(e) => setAvatarUrl(e.target.value)}
            placeholder="https://..."
            className="w-full h-10 bg-bg border border-border-glass focus:border-cyan/60 rounded-xl px-3.5 text-sm font-mono text-text-primary outline-none"
          />
        </label>
        <div className="space-y-1.5">
          <span className="text-xs font-mono uppercase tracking-wider text-text-muted block">
            Avatar Accent Color
          </span>
          <div className="flex items-center gap-2 pt-1.5">
            {AVATAR_COLORS.map((c) => (
              <button
                key={c}
                type="button"
                onClick={() => setAvatarColor(c)}
                className={cn(
                  "h-7 w-7 rounded-full cursor-pointer transition-transform",
                  avatarColor === c ? "ring-2 ring-white scale-110" : "opacity-75 hover:opacity-100"
                )}
                style={{ background: c }}
                aria-label={`Select color ${c}`}
              />
            ))}
          </div>
        </div>
      </div>

      <div className="space-y-2">
        <span className="text-xs font-mono uppercase tracking-wider text-text-muted block">
          Favorite Genres ({favoriteGenres.length}/8)
        </span>
        <div className="flex flex-wrap gap-2">
          {ALL_GENRES.map((g) => {
            const active = favoriteGenres.includes(g);
            return (
              <button
                key={g}
                type="button"
                onClick={() => toggleGenre(g)}
                className={cn(
                  "px-3 py-1.5 rounded-full text-xs font-medium border cursor-pointer transition-colors",
                  active
                    ? "bg-cyan/15 border-cyan/50 text-cyan"
                    : "bg-bg border-border-glass text-text-secondary hover:text-text-primary"
                )}
              >
                {g}
              </button>
            );
          })}
        </div>
      </div>

      <div className="pt-4 border-t border-border-glass space-y-4">
        <h3 className="font-mono text-[11px] uppercase tracking-[0.18em] text-cyan">Privacy</h3>
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 text-sm">
          <div>
            <p className="font-medium text-text-primary">Profile visibility</p>
            <p className="text-xs text-text-muted">Private profiles hide bio, stats, collections, and reviews from others.</p>
          </div>
          <Select
            ariaLabel="Profile visibility"
            value={profileVisibility}
            onChange={(val) => setProfileVisibility(val as "public" | "private")}
            options={[
              { value: "public", label: "Public" },
              { value: "private", label: "Private" },
            ]}
            menuAlign="right"
            className="w-full sm:w-[150px]"
          />
        </div>
        <ToggleSwitch
          checked={activityPublic}
          onChange={setActivityPublic}
          label="Show reading activity & stats"
          description="Allow visitors to view your chapters read and review history."
        />
      </div>

      {msg && (
        <p className={cn("text-xs font-mono flex items-center gap-1.5", msg.ok ? "text-success" : "text-danger")}>
          {msg.ok && <CheckCircle2 size={14} />}
          {msg.text}
        </p>
      )}

      <Button type="submit" disabled={saving}>
        {saving ? "Saving…" : "Save Profile Changes"}
      </Button>
    </form>
  );
}

export default function ProfileSettingsPage() {
  const { user, hydrated } = useAccountStore();

  return (
    <SettingsShell
      title="Profile Settings"
      description="Customize your public identity, bio, favorite genres, and profile privacy."
    >
      {!hydrated ? (
        <div className="text-sm text-text-muted">Loading…</div>
      ) : !user ? (
        <AuthRequiredCard />
      ) : (
        <ProfileForm key={user.updatedAt} user={user} />
      )}
    </SettingsShell>
  );
}
