"use client";

import Link from "next/link";
import { Download, FileSpreadsheet, Archive } from "lucide-react";
import { SettingsShell } from "@/components/account/SettingsShell";
import { AuthRequiredCard } from "@/components/account/AuthModal";
import { useAccountStore } from "@/store/account";
import { Button } from "@/components/ui/Button";

export default function DataSettingsPage() {
  const { user, hydrated } = useAccountStore();

  return (
    <SettingsShell
      title="Data & Exports"
      description="Download portable exports of your personal Novara account data. Secrets and session tokens are never included."
    >
      {!hydrated ? (
        <div className="text-sm text-text-muted">Loading…</div>
      ) : !user ? (
        <AuthRequiredCard />
      ) : (
        <div className="space-y-5">
          <div className="panel p-6 space-y-4">
            <h2 className="font-display text-lg font-semibold text-text-primary">
              Export Account Data
            </h2>
            <p className="text-sm text-text-secondary leading-relaxed">
              Includes your safe profile, personal library, reading history, collections, reviews, reading goals, and unlocked achievements.
            </p>
            <div className="flex flex-wrap gap-3">
              <a href="/api/account/export?format=json">
                <Button>
                  <Download size={15} /> Download Full JSON
                </Button>
              </a>
              <a href="/api/account/export?format=csv">
                <Button variant="outline">
                  <FileSpreadsheet size={15} /> Export Library CSV
                </Button>
              </a>
            </div>
          </div>

          <div className="panel p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div>
              <h2 className="font-display text-lg font-semibold text-text-primary">
                Offline Archived Chapters
              </h2>
              <p className="text-sm text-text-secondary mt-0.5">
                Back up your IndexedDB archived chapters or generate EPUB 3 files.
              </p>
            </div>
            <Link href="/library">
              <Button variant="glass">
                <Archive size={15} /> Open Archive Library
              </Button>
            </Link>
          </div>
        </div>
      )}
    </SettingsShell>
  );
}
