import { Skeleton } from "@/components/ui/skeleton";
import { cn } from "@/lib/utils";

interface ListLoadingProps {
  items?: number;
  className?: string;
  itemClassName?: string;
}

export function ListLoading({ items = 3, className, itemClassName }: ListLoadingProps) {
  return (
    <div className={cn("loading-enter space-y-2", className)} aria-label="Ma'lumotlar yuklanmoqda">
      {Array.from({ length: items }).map((_, index) => (
        <div
          key={index}
          className={cn("rounded-2xl border border-border/70 bg-card p-3 shadow-sm", itemClassName)}
        >
          <div className="flex items-center gap-3">
            <Skeleton className="h-10 w-10 shrink-0 rounded-xl" />
            <div className="min-w-0 flex-1 space-y-2">
              <Skeleton className="h-4 w-2/3" />
              <Skeleton className="h-3 w-1/2" />
            </div>
            <Skeleton className="h-8 w-8 shrink-0 rounded-lg" />
          </div>
        </div>
      ))}
    </div>
  );
}
