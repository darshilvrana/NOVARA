import Link from "next/link";

const COLUMNS = [
  {
    title: "Explore",
    links: [
      { href: "/browse", label: "Browse Archive" },
      { href: "/rankings", label: "Rankings" },
      { href: "/genres", label: "Genres" },
      { href: "/search", label: "Search" },
    ],
  },
  {
    title: "Archive & Create",
    links: [
      { href: "/archiver", label: "Universal Archiver" },
      { href: "/archiver/detect", label: "Source Detection" },
      { href: "/publish", label: "Community Publishing" },
      { href: "/epub", label: "EPUB 3 Studio" },
    ],
  },
  {
    title: "Account",
    links: [
      { href: "/library", label: "My Library" },
      { href: "/history", label: "Reading History" },
      { href: "/collections", label: "Collections" },
      { href: "/statistics", label: "Statistics" },
      { href: "/goals", label: "Goals & Achievements" },
      { href: "/notifications", label: "Notifications" },
      { href: "/settings", label: "Settings" },
    ],
  },
];

export function Footer() {
  return (
    <footer className="relative mt-20 border-t border-border-glass bg-surface-1/50">
      <div className="absolute inset-x-0 top-0 h-px bg-[image:var(--grad-arcane)] opacity-45" />
      <div className="container-archive py-14 grid grid-cols-2 md:grid-cols-5 gap-10">
        <div className="col-span-2 space-y-4">
          <Link href="/" className="inline-flex items-center gap-2.5 group">
            <span className="relative h-7 w-7 grid place-items-center">
              <span className="absolute inset-0 rounded-full border border-arcane-soft/60 group-hover:border-cyan transition-colors" />
              <span className="h-1.5 w-1.5 rounded-full bg-[image:var(--grad-arcane)]" />
            </span>
            <span className="font-display text-lg font-semibold text-text-primary">
              Novara
            </span>
          </Link>
          <p className="text-sm text-text-secondary max-w-sm leading-relaxed">
            An archive of worlds still being translated. Cultivation epics,
            cyberpunk noir, and regression fantasy — read where the ink is still
            wet.
          </p>
        </div>

        {COLUMNS.map((col) => (
          <div key={col.title} className="space-y-3.5">
            <h4 className="font-mono text-[11px] font-medium uppercase tracking-[0.2em] text-text-muted">
              {col.title}
            </h4>
            <ul className="space-y-2.5">
              {col.links.map((l) => (
                <li key={l.href}>
                  <Link
                    href={l.href}
                    className="text-sm text-text-secondary hover:text-cyan transition-colors"
                  >
                    {l.label}
                  </Link>
                </li>
              ))}
            </ul>
          </div>
        ))}
      </div>

      <div className="border-t border-border-glass">
        <div className="container-archive py-5 flex flex-col sm:flex-row items-center justify-between gap-3 text-xs text-text-muted font-mono">
          <span>© {new Date().getFullYear()} Novara. The Digital Novel Archive.</span>
          <span>Built for readers who stay up for one more chapter.</span>
        </div>
      </div>
    </footer>
  );
}
