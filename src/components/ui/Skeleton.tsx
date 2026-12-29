import { cn } from "@/lib/utils";

export function Skeleton({ className }: { className?: string }) {
  return (
    <div
      className={cn(
        "animate-pulse rounded-xl bg-surface-2/80 border border-border-glass/60",
        className
      )}
      aria-hidden
    />
  );
}

export function NovelCardSkeleton() {
  return (
    <div className="space-y-2.5">
      <Skeleton className="aspect-[3/4.2] w-full rounded-2xl" />
      <Skeleton className="h-4 w-4/5 rounded-md" />
      <Skeleton className="h-3 w-1/2 rounded-md" />
    </div>
  );
}
