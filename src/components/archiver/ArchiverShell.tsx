"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Archive, PlusCircle, Radar, ListChecks, History, Sliders } from "lucide-react";
import { cn } from "@/lib/utils";

const NAV = [
  { href: "/archiver", label: "Overview", icon: Archive },
  { href: "/archiver/new", label: "New Archive", icon: PlusCircle },
  { href: "/archiver/detect", label: "Source Detect", icon: Radar },
  { href: "/archiver/jobs", label: "Jobs", icon: ListChecks },
  { href: "/archiver/history", label: "History", icon: History },
  { href: "/archiver/settings", label: "Settings", icon: Sliders },
];

export function ArchiverShell({
  title,
  description,
  actions,
  children,
}: {
  title: string;
  description: string;
  actions?: React.ReactNode;
  children: React.ReactNode;
}) {
  const pathname = usePathname();

  return (
    <div className="container-archive py-10 sm:py-14 space-y-8">
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-5">
        <div className="max-w-2xl">
          <p className="font-mono text-[11px] font-medium uppercase tracking-[0.2em] text-cyan mb-2 flex items-center gap-2">
            <span className="inline-block h-1.5 w-1.5 rounded-full bg-cyan" />
            Universal Novel Archiver · SSRF-Protected
          </p>
          <h1 className="font-display text-3xl sm:text-5xl font-semibold tracking-tight text-text-primary">
            {title}
          </h1>
          <p className="text-sm sm:text-base text-text-secondary mt-2 leading-relaxed">
            {description}
          </p>
        </div>
        {actions && <div className="flex flex-wrap items-center gap-2.5">{actions}</div>}
      </div>

      {/* Section Navigation */}
      <nav
        aria-label="Universal Archiver sections"
        className="flex items-center gap-1.5 p-1.5 rounded-2xl panel overflow-x-auto scrollbar-none w-fit max-w-full"
      >
        {NAV.map((item) => {
          const Icon = item.icon;
          const active =
            item.href === "/archiver"
              ? pathname === "/archiver"
              : pathname?.startsWith(item.href);
          return (
            <Link
              key={item.href}
              href={item.href}
              className={cn(
                "flex items-center gap-2 px-4 py-2 rounded-xl text-sm font-medium whitespace-nowrap transition-colors shrink-0",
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

      {children}
    </div>
  );
}
