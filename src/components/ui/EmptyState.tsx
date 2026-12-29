import { LucideIcon } from "lucide-react";
import { cn } from "@/lib/utils";

export function EmptyState({
  icon: Icon,
  title,
  description,
  action,
  tone = "neutral",
  className,
}: {
  icon: LucideIcon;
  title: string;
  description: string;
  action?: React.ReactNode;
  tone?: "neutral" | "danger" | "cyan";
  className?: string;
}) {
  const iconTone =
    tone === "danger"
      ? "text-danger bg-danger/10 border-danger/25"
      : tone === "cyan"
      ? "text-cyan bg-cyan/10 border-cyan/25"
      : "text-text-secondary bg-surface-2 border-border-glass";

  return (
    <div
      className={cn(
        "flex flex-col items-center justify-center text-center px-6 py-12 rounded-2xl border border-dashed border-border-glass-strong bg-surface-1/50",
        className
      )}
    >
      <div
        className={cn(
          "h-12 w-12 rounded-2xl border grid place-items-center mb-4",
          iconTone
        )}
      >
        <Icon size={22} />
      </div>
      <h3 className="font-display text-lg font-semibold text-text-primary">
        {title}
      </h3>
      <p className="text-sm text-text-secondary mt-1.5 max-w-md leading-relaxed">
        {description}
      </p>
      {action && <div className="mt-5">{action}</div>}
    </div>
  );
}
