import { cn } from "@/lib/utils";

export function Badge({
  children,
  tone = "neutral",
  className,
}: {
  children: React.ReactNode;
  tone?: "neutral" | "arcane" | "cyan" | "ember" | "gold" | "success" | "danger";
  className?: string;
}) {
  const tones: Record<string, string> = {
    neutral: "bg-surface-2 text-text-secondary border-border-glass",
    arcane: "bg-arcane/12 text-arcane-soft border-arcane/30",
    cyan: "bg-cyan/12 text-cyan border-cyan/30",
    ember: "bg-ember/12 text-ember border-ember/30",
    gold: "bg-gold/12 text-gold border-gold/30",
    success: "bg-success/12 text-success border-success/30",
    danger: "bg-danger/12 text-danger border-danger/30",
  };
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-[11px] font-medium font-mono tracking-wide uppercase leading-none whitespace-nowrap",
        tones[tone],
        className
      )}
    >
      {children}
    </span>
  );
}
