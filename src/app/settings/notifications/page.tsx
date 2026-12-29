"use client";

import { useState } from "react";
import { CheckCircle2 } from "lucide-react";
import { SettingsShell } from "@/components/account/SettingsShell";
import { AuthRequiredCard } from "@/components/account/AuthModal";
import { useAccountStore } from "@/store/account";
import { ToggleSwitch } from "@/components/ui/Toggle";
import type { NotificationPreferences } from "@/lib/account/types";

export default function NotificationSettingsPage() {
  const { user, hydrated, setUser } = useAccountStore();
  const [saved, setSaved] = useState(false);

  async function toggle(key: keyof NotificationPreferences, value: boolean) {
    if (!user) return;
    const res = await fetch("/api/account/preferences", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ notifications: { [key]: value } }),
    });
    if (res.ok) {
      const d = await res.json();
      setUser(d.user);
      setSaved(true);
      setTimeout(() => setSaved(false), 1800);
    }
  }

  return (
    <SettingsShell
      title="Notification Preferences"
      description="Control which real platform events generate notifications in your Notification Center."
    >
      {!hydrated ? (
        <div className="text-sm text-text-muted">Loading…</div>
      ) : !user ? (
        <AuthRequiredCard />
      ) : (
        <div className="panel p-6 space-y-5">
          {[
            {
              key: "enabled" as const,
              title: "Master Notification Switch",
              desc: "Enable or pause all in-app notifications.",
            },
            {
              key: "novelUpdates" as const,
              title: "Novel Updates",
              desc: "Updates when new chapters are detected for followed novels.",
            },
            {
              key: "readingReminders" as const,
              title: "Reading Goals & Achievements",
              desc: "Alerts when you hit daily goals or unlock new achievements.",
            },
            {
              key: "community" as const,
              title: "Community & Reviews",
              desc: "Reactions and helpful votes on your published reviews.",
            },
            {
              key: "account" as const,
              title: "Account & Security",
              desc: "New sign-ins, email updates, password changes, and revoked sessions.",
            },
            {
              key: "announcements" as const,
              title: "Platform Announcements",
              desc: "Important platform notices and feature updates.",
            },
          ].map((item) => (
            <div
              key={item.key}
              className="py-3 border-b border-border-glass/60 last:border-0"
            >
              <ToggleSwitch
                checked={Boolean(user.preferences.notifications[item.key])}
                onChange={(val) => toggle(item.key, val)}
                label={item.title}
                description={item.desc}
              />
            </div>
          ))}

          <p className="text-xs font-mono text-text-muted pt-2">
            Email &amp; Web Push delivery are disabled because no external SMTP/push provider is configured in this workspace.
          </p>

          {saved && (
            <p className="text-xs font-mono text-success flex items-center gap-1.5">
              <CheckCircle2 size={13} /> Saved
            </p>
          )}
        </div>
      )}
    </SettingsShell>
  );
}
