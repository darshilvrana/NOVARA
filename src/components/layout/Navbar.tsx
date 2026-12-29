"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { motion, AnimatePresence } from "framer-motion";
import { Menu, X, Compass, Trophy, Archive, PenTool, FolderHeart, BookMarked } from "lucide-react";
import { ThemeToggle } from "./ThemeToggle";
import { SearchBar } from "./SearchBar";
import { NotificationsMenu } from "./NotificationsMenu";
import { ProfileMenu } from "./ProfileMenu";
import { cn } from "@/lib/utils";

const LINKS = [
  { href: "/browse", label: "Browse", icon: Compass },
  { href: "/rankings", label: "Rankings", icon: Trophy },
  { href: "/archiver", label: "Archiver", icon: Archive },
  { href: "/publish", label: "Publish", icon: PenTool },
  { href: "/library", label: "Library", icon: FolderHeart },
];

export function Navbar() {
  const pathname = usePathname();
  const [scrolled, setScrolled] = useState(false);
  const [openForPath, setOpenForPath] = useState<string | null>(null);
  const mobileOpen = openForPath === pathname;
  const setMobileOpen = (value: boolean | ((prev: boolean) => boolean)) => {
    setOpenForPath((prev) => {
      const current = prev === pathname;
      const next = typeof value === "function" ? value(current) : value;
      return next ? pathname : null;
    });
  };

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 16);
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  function isActive(href: string) {
    if (href === "/") return pathname === "/";
    return pathname === href || pathname?.startsWith(`${href}/`);
  }

  return (
    <header
      className={cn(
        "sticky top-0 z-50 w-full transition-all duration-300",
        scrolled
          ? "glass-strong border-b border-border-glass shadow-[0_8px_30px_rgba(0,0,0,0.28)]"
          : "bg-bg/75 backdrop-blur-md border-b border-border-glass/60"
      )}
    >
      <div className="container-archive h-16 flex items-center gap-3 lg:gap-6">
        {/* Brand */}
        <Link href="/" className="flex items-center gap-2.5 shrink-0 group focus-visible:outline-none">
          <span className="relative h-8 w-8 grid place-items-center shrink-0">
            <span className="absolute inset-0 rounded-full border border-arcane-soft/60 group-hover:border-cyan transition-colors group-hover:animate-spin-slow" />
            <span className="absolute inset-1.5 rounded-full border border-cyan/45" />
            <span className="h-2 w-2 rounded-full bg-[image:var(--grad-arcane)] shadow-[0_0_10px_rgba(34,211,238,0.65)]" />
          </span>
          <span className="font-display text-xl font-semibold tracking-tight text-text-primary">
            Novara
          </span>
        </Link>

        {/* Primary nav */}
        <nav aria-label="Primary" className="hidden lg:flex items-center gap-1">
          {LINKS.map((l) => {
            const active = isActive(l.href);
            return (
              <Link
                key={l.href}
                href={l.href}
                className={cn(
                  "relative px-3.5 py-2 rounded-lg text-sm font-medium transition-colors whitespace-nowrap",
                  active
                    ? "text-text-primary bg-surface-2/90"
                    : "text-text-secondary hover:text-text-primary hover:bg-surface-2/60"
                )}
              >
                {l.label}
                {active && (
                  <motion.span
                    layoutId="nav-active-indicator"
                    className="absolute inset-x-3 -bottom-[1px] h-[2px] rounded-full bg-[image:var(--grad-arcane)]"
                    transition={{ type: "spring", stiffness: 380, damping: 32 }}
                  />
                )}
              </Link>
            );
          })}
        </nav>

        {/* Search */}
        <div className="hidden md:block flex-1 max-w-xs xl:max-w-sm ml-auto min-w-0">
          <SearchBar variant="nav" />
        </div>

        {/* Utility actions */}
        <div className="hidden md:flex items-center gap-2 shrink-0">
          <NotificationsMenu />
          <Link
            href="/library"
            aria-label="Library"
            title="Library"
            className={cn(
              "h-9 w-9 rounded-full glass flex items-center justify-center text-text-secondary hover:text-text-primary hover:border-cyan/50 transition-colors",
              isActive("/library") && "border-cyan/60 text-cyan"
            )}
          >
            <BookMarked size={16} />
          </Link>
          <ThemeToggle />
          <ProfileMenu />
        </div>

        {/* Mobile controls */}
        <div className="flex lg:hidden items-center gap-2 ml-auto">
          <div className="md:hidden">
            <NotificationsMenu />
          </div>
          <div className="md:hidden">
            <ThemeToggle />
          </div>
          <div className="md:hidden">
            <ProfileMenu />
          </div>
          <button
            type="button"
            className="h-9 w-9 grid place-items-center rounded-full glass text-text-primary hover:border-cyan/50 transition-colors cursor-pointer"
            onClick={() => setMobileOpen((v) => !v)}
            aria-label="Toggle menu"
            aria-expanded={mobileOpen}
          >
            {mobileOpen ? <X size={17} /> : <Menu size={17} />}
          </button>
        </div>
      </div>

      {/* Mobile / Tablet Drawer */}
      <AnimatePresence>
        {mobileOpen && (
          <motion.div
            initial={{ height: 0, opacity: 0 }}
            animate={{ height: "auto", opacity: 1 }}
            exit={{ height: 0, opacity: 0 }}
            transition={{ duration: 0.22, ease: "easeOut" }}
            className="lg:hidden overflow-hidden glass-strong border-t border-border-glass"
          >
            <div className="container-archive py-4 space-y-4">
              <div className="md:hidden">
                <SearchBar variant="nav" />
              </div>
              <nav aria-label="Mobile" className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                {LINKS.map((l) => {
                  const Icon = l.icon;
                  const active = isActive(l.href);
                  return (
                    <Link
                      key={l.href}
                      href={l.href}
                      onClick={() => setMobileOpen(false)}
                      className={cn(
                        "flex items-center gap-2.5 px-3.5 py-2.5 rounded-xl text-sm font-medium transition-colors",
                        active
                          ? "bg-surface-2 text-cyan border border-cyan/25"
                          : "text-text-secondary hover:text-text-primary hover:bg-surface-2"
                      )}
                    >
                      <Icon size={16} />
                      {l.label}
                    </Link>
                  );
                })}
              </nav>
              <div className="flex flex-wrap items-center gap-2 pt-3 border-t border-border-glass md:hidden">
                <Link
                  href="/archiver"
                  onClick={() => setMobileOpen(false)}
                  className="flex-1 min-w-[100px] flex items-center justify-center gap-2 px-3.5 py-2.5 rounded-xl glass text-sm font-medium text-text-primary"
                >
                  <Archive size={15} /> Archiver
                </Link>
                <Link
                  href="/epub"
                  onClick={() => setMobileOpen(false)}
                  className="flex-1 min-w-[100px] flex items-center justify-center gap-2 px-3.5 py-2.5 rounded-xl glass text-sm font-medium text-text-primary"
                >
                  <BookMarked size={15} /> EPUB Studio
                </Link>
              </div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </header>
  );
}
