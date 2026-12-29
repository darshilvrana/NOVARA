"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { CheckCircle2, AlertTriangle } from "lucide-react";
import { SettingsShell } from "@/components/account/SettingsShell";
import { AuthRequiredCard } from "@/components/account/AuthModal";
import { useAccountStore } from "@/store/account";
import { Button } from "@/components/ui/Button";
import { Badge } from "@/components/ui/Badge";

export default function AccountSettingsPage() {
  const { user, hydrated, setUser, logout } = useAccountStore();
  const router = useRouter();
  const [currentPassword, setCurrentPassword] = useState("");
  const [newEmail, setNewEmail] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [deletePassword, setDeletePassword] = useState("");
  const [msg, setMsg] = useState<{ text: string; ok: boolean } | null>(null);
  const [busy, setBusy] = useState(false);

  async function updateAccount(e: React.FormEvent) {
    e.preventDefault();
    setMsg(null);
    setBusy(true);
    try {
      const res = await fetch("/api/account/account", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          currentPassword,
          newEmail: newEmail.trim() || undefined,
          newPassword: newPassword || undefined,
        }),
      });
      const d = await res.json();
      if (!res.ok) {
        setMsg({ text: d.error || "Update failed", ok: false });
        return;
      }
      setUser(d.user);
      setCurrentPassword("");
      setNewEmail("");
      setNewPassword("");
      setMsg({ text: "Account credentials updated.", ok: true });
    } finally {
      setBusy(false);
    }
  }

  async function deleteAccount() {
    if (!deletePassword) {
      setMsg({ text: "Enter your password to confirm account deletion.", ok: false });
      return;
    }
    const res = await fetch("/api/account/account", {
      method: "DELETE",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ password: deletePassword }),
    });
    const d = await res.json();
    if (!res.ok) {
      setMsg({ text: d.error || "Could not delete account", ok: false });
      return;
    }
    await logout();
    router.push("/");
  }

  return (
    <SettingsShell
      title="Account Settings"
      description="Manage your email address, password, verification status, and account deletion."
    >
      {!hydrated ? (
        <div className="text-sm text-text-muted">Loading…</div>
      ) : !user ? (
        <AuthRequiredCard />
      ) : (
        <>
          <div className="panel p-6 space-y-3 text-sm">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-text-muted">Email</span>
              <div className="flex items-center gap-2">
                <span className="font-mono text-text-primary">{user.email}</span>
                <Badge tone={user.emailVerified ? "success" : "gold"}>
                  {user.emailVerified ? "Verified" : "Unverified (no SMTP)"}
                </Badge>
              </div>
            </div>
            <div className="flex items-center justify-between gap-2">
              <span className="text-text-muted">Username</span>
              <span className="font-mono text-text-primary">@{user.username}</span>
            </div>
            <div className="flex items-center justify-between gap-2">
              <span className="text-text-muted">Created</span>
              <span className="font-mono text-text-primary">
                {new Date(user.createdAt).toLocaleDateString()}
              </span>
            </div>
          </div>

          <form onSubmit={updateAccount} className="panel p-6 space-y-4">
            <h2 className="font-display text-lg font-semibold text-text-primary">
              Update Email or Password
            </h2>
            <label className="block space-y-1">
              <span className="text-xs font-mono uppercase tracking-wider text-text-muted">
                Current Password (required)
              </span>
              <input
                type="password"
                required
                value={currentPassword}
                onChange={(e) => setCurrentPassword(e.target.value)}
                className="w-full h-10 bg-bg border border-border-glass focus:border-cyan/60 rounded-xl px-3.5 text-sm text-text-primary outline-none"
              />
            </label>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <label className="space-y-1">
                <span className="text-xs font-mono uppercase tracking-wider text-text-muted">
                  New Email (optional)
                </span>
                <input
                  type="email"
                  value={newEmail}
                  onChange={(e) => setNewEmail(e.target.value)}
                  placeholder={user.email}
                  className="w-full h-10 bg-bg border border-border-glass focus:border-cyan/60 rounded-xl px-3.5 text-sm text-text-primary outline-none"
                />
              </label>
              <label className="space-y-1">
                <span className="text-xs font-mono uppercase tracking-wider text-text-muted">
                  New Password (optional)
                </span>
                <input
                  type="password"
                  minLength={8}
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  placeholder="Min 8 characters"
                  className="w-full h-10 bg-bg border border-border-glass focus:border-cyan/60 rounded-xl px-3.5 text-sm text-text-primary outline-none"
                />
              </label>
            </div>
            {msg && (
              <p className={`text-xs font-mono flex items-center gap-1.5 ${msg.ok ? "text-success" : "text-danger"}`}>
                {msg.ok ? <CheckCircle2 size={14} /> : <AlertTriangle size={14} />}
                {msg.text}
              </p>
            )}
            <Button type="submit" disabled={busy}>
              {busy ? "Updating…" : "Save Changes"}
            </Button>
          </form>

          <div className="panel border-danger/30 p-6 space-y-4">
            <div>
              <h2 className="font-display text-lg font-semibold text-danger">Delete Account</h2>
              <p className="text-xs text-text-secondary mt-1">
                Permanently removes your profile, sessions, library, reading history, collections, reviews, goals, achievements, and notifications.
              </p>
            </div>
            <div className="flex flex-col sm:flex-row gap-3">
              <input
                type="password"
                value={deletePassword}
                onChange={(e) => setDeletePassword(e.target.value)}
                placeholder="Confirm current password"
                className="flex-1 h-10 bg-bg border border-danger/30 rounded-xl px-3.5 text-sm text-text-primary outline-none"
              />
              <Button variant="danger" onClick={deleteAccount}>
                Delete Account Permanently
              </Button>
            </div>
          </div>
        </>
      )}
    </SettingsShell>
  );
}
