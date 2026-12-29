"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { PenTool, BookText, PlusCircle, FileCheck2 } from "lucide-react";
import { cn } from "@/lib/utils";

const LINKS = [
  { href: "/publish", label: "Dashboard", icon: PenTool },
  { href: "/publish/works", label: "My Works", icon: BookText },
  { href: "/publish/new", label: "New Work", icon: PlusCircle },
  { href: "/publish/submissions", label: "Submissions", icon: FileCheck2 },
];

export function PublishShell({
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
          <p className="font-mono text-[11px] font-medium uppercase tracking-[0.2em] text-arcane-soft mb-2 flex items-center gap-2">
            <span className="inline-block h-1.5 w-1.5 rounded-full bg-arcane-soft" />
            Creator Studio · Original &amp; Authorized Works
          </p>
          <h1 className="font-display text-3xl sm:text-5xl font-semibold tracking-tight text-text-primary">
            {title}
          </h1>
          <p className="text-sm sm:text-base text-text-secondary mt-2 leading-relaxed">
            {description}
          </p>
        </div>
        {actions && <div className="flex flex-wrap gap-2.5">{actions}</div>}
      </div>

      <nav className="flex items-center gap-1.5 p-1.5 rounded-2xl panel overflow-x-auto scrollbar-none w-fit max-w-full">
        {LINKS.map((l) => {
          const Icon = l.icon;
          const active = l.href === "/publish" ? pathname === "/publish" : pathname?.startsWith(l.href);
          return (
            <Link
              key={l.href}
              href={l.href}
              className={cn(
                "flex items-center gap-2 px-4 py-2 rounded-xl text-sm font-medium whitespace-nowrap transition-colors shrink-0",
                active
                  ? "bg-arcane/18 text-arcane-soft border border-arcane/35"
                  : "text-text-secondary hover:text-text-primary hover:bg-surface-2 border border-transparent"
              )}
            >
              <Icon size={15} /> {l.label}
            </Link>
          );
        })}
      </nav>

      {children}
    </div>
  );
}
