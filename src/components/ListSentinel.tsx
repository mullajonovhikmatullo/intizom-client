import { Loader2 } from "lucide-react";

interface Props {
  /** From useInfiniteList: reaching this element loads the next page. */
  sentinelRef: (node: Element | null) => void;
  hasMore: boolean;
  loadingMore: boolean;
}

/** Sits after the last row of an infinite list; shows a spinner while the next page loads. */
export function ListSentinel({ sentinelRef, hasMore, loadingMore }: Props) {
  if (!hasMore && !loadingMore) return null;
  return (
    <div ref={sentinelRef} className="flex h-12 items-center justify-center" aria-live="polite">
      {loadingMore && (
        <span className="inline-flex items-center gap-2 text-xs text-muted-foreground">
          <Loader2 className="h-4 w-4 animate-spin" aria-hidden />
          Yuklanmoqda...
        </span>
      )}
    </div>
  );
}
