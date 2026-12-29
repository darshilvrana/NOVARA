import Link from "next/link";
import { ArrowUpRight } from "lucide-react";

export function SectionHeading({
  eyebrow,
  title,
  description,
  href,
  hrefLabel = "View all",
}: {
  eyebrow: string;
  title: string;
  description?: string;
  href?: string;
  hrefLabel?: string;
}) {
  return (
    <div className="relative flex flex-col sm:flex-row sm:items-end justify-between gap-3 mb-6">
      <div className="relative min-w-0">
        <p className="font-mono text-[11px] font-medium tracking-[0.2em] uppercase text-cyan mb-1.5 flex items-center gap-2">
          <span className="inline-block h-1.5 w-1.5 rounded-full bg-cyan shadow-[0_0_8px_var(--cy)]" />
          {eyebrow}
        </p>
        <h2 className="font-display text-2xl sm:text-3xl font-semibold tracking-tight text-text-primary leading-tight">
          {title}
        </h2>
        {description && (
          <p className="text-sm text-text-secondary mt-1.5 max-w-2xl leading-relaxed">
            {description}
          </p>
        )}
      </div>
      {href && (
        <Link
          href={href}
          className="group inline-flex items-center gap-1 font-mono text-xs uppercase tracking-wider text-text-secondary hover:text-cyan transition-colors shrink-0 pb-0.5 whitespace-nowrap"
        >
          {hrefLabel}
          <ArrowUpRight
            size={14}
            className="transition-transform group-hover:translate-x-0.5 group-hover:-translate-y-0.5"
          />
        </Link>
      )}
    </div>
  );
}
