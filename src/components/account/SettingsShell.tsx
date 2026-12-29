"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  User,
  KeyRound,
  Shield,
  BookOpen,
  Bell,
  Database,
  Sliders,
} from "lucide-react";
import { cn } from "@/lib/utils";

const ITEMS = [
  { href: "/settings", label: "General", icon: Sliders },
  { href: "/settings/profile", label: "Profile", icon: User },
  { href: "/settings/account", label: "Account", icon: KeyRound },
  { href: "/settings/security", label: "Security", icon: Shield },
  { href: "/settings/reading", label: "Reading", icon: BookOpen },
  { href: "/settings/notifications", label: "Notifications", icon: Bell },
  { href: "/settings/data", label: "Data & Exports", icon: Database },
];

export function SettingsShell({
  title,
  description,
  children,
}: {
  title: string;
  description: string;
  children: React.ReactNode;
}) {
  const pathname = usePathname();

  return (
    <div className="container-archive py-10 sm:py-14 space-y-8">
      <div className="max-w-2xl">
        <p className="font-mono text-[11px] font-medium uppercase tracking-[0.2em] text-cyan mb-2 flex items-center gap-2">
          <span className="inline-block h-1.5 w-1.5 rounded-full bg-cyan" />
          Account &amp; Preferences
        </p>
        <h1 className="font-display text-3xl sm:text-4xl font-semibold tracking-tight text-text-primary">
          {title}
        </h1>
        <p className="text-sm text-text-secondary mt-1.5 leading-relaxed">{description}</p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-[240px_1fr] gap-6 lg:gap-8 items-start">
        {/* Sidebar / Mobile Scroll Tabs */}
        <nav
          aria-label="Settings sections"
          className="flex lg:flex-col gap-1.5 overflow-x-auto lg:overflow-visible scrollbar-none panel p-2 lg:sticky lg:top-24"
        >
          {ITEMS.map((item) => {
            const Icon = item.icon;
            const active = pathname === item.href;
            return (
              <Link
                key={item.href}
                href={item.href}
                className={cn(
                  "flex items-center gap-2.5 px-3.5 py-2.5 rounded-xl text-sm font-medium whitespace-nowrap transition-colors shrink-0",
                  active
                    ? "bg-cyan/12 text-cyan border border-cyan/30"
                    : "text-text-secondary hover:text-text-primary hover:bg-surface-2 border border-transparent"
                )}
              >
                <Icon size={15} />
                {item.label}
              </Link>
            );
          })}
        </nav>

        <div className="min-w-0 space-y-6">{children}</div>
      </div>
    </div>
  );
}
