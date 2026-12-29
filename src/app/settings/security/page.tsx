"use client";

import { useEffect, useState } from "react";
import { Monitor, LogOut, ShieldCheck } from "lucide-react";
import { SettingsShell } from "@/components/account/SettingsShell";
import { AuthRequiredCard } from "@/components/account/AuthModal";
import { useAccountStore } from "@/store/account";
import type { SafeSession } from "@/lib/account/types";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { timeAgo } from "@/lib/utils";

export default function SecuritySettingsPage() {
  const { user, hydrated } = useAccountStore();
  const [sessions, setSessions] = useState<SafeSession[]>([]);
  const [msg, setMsg] = useState<string | null>(null);

  useEffect(() => {
    if (!user) return;
    let active = true;
    fetch("/api/account/sessions")
      .then((r) => (r.ok ? r.json() : { sessions: [] }))
      .then((d: { sessions: SafeSession[] }) => {
        if (active) setSessions(d.sessions);
      });
    return () => {
      active = false;
    };
  }, [user]);

  async function revoke(id: string) {
    const res = await fetch(`/api/account/sessions?id=${encodeURIComponent(id)}`, { method: "DELETE" });
    if (res.ok) {
      setSessions((prev) => prev.filter((s) => s.id !== id));
      setMsg("Session revoked.");
    }
  }

  async function revokeAllOthers() {
    const res = await fetch("/api/account/sessions?all=true", { method: "DELETE" });
    if (res.ok) {
      const d = (await res.json()) as { removed: number };
      setSessions((prev) => prev.filter((s) => s.current));
      setMsg(`Signed out of ${d.removed} other device(s).`);
    }
  }

  return (
    <SettingsShell
      title="Security & Sessions"
      description="Inspect active sessions, revoke devices, and review security activity."
    >
      {!hydrated ? (
        <div className="text-sm text-text-muted">Loading…</div>
      ) : !user ? (
        <AuthRequiredCard />
      ) : (
        <div className="panel p-6 space-y-5">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-border-glass">
            <div className="flex items-center gap-2.5">
              <ShieldCheck size={18} className="text-cyan" />
              <h2 className="font-display text-lg font-semibold text-text-primary">
                Active Sessions ({sessions.length})
              </h2>
            </div>
            <Button
              size="sm"
              variant="danger"
              disabled={sessions.length <= 1}
              onClick={revokeAllOthers}
            >
              <LogOut size={13} /> Sign out other devices
            </Button>
          </div>

          {msg && <p className="text-xs font-mono text-success">{msg}</p>}

          <div className="divide-y divide-border-glass">
            {sessions.map((s) => (
              <div key={s.id} className="py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="flex items-start gap-3 min-w-0">
                  <div className="h-9 w-9 rounded-xl bg-surface-2 border border-border-glass grid place-items-center text-cyan shrink-0">
                    <Monitor size={16} />
                  </div>
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <p className="text-sm font-medium text-text-primary">{s.deviceLabel}</p>
                      {s.current && <Badge tone="success">Current</Badge>}
                    </div>
                    <p className="text-xs font-mono text-text-muted mt-0.5">
                      Last active {timeAgo(s.lastActiveAt)} · Created {timeAgo(s.createdAt)}
                    </p>
                  </div>
                </div>
                {!s.current && (
                  <Button size="sm" variant="outline" onClick={() => revoke(s.id)}>
                    Revoke
                  </Button>
                )}
              </div>
            ))}
          </div>
        </div>
      )}
    </SettingsShell>
  );
}
