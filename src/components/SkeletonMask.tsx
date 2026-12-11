import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

interface Props {
  /** While true, the content is drawn as a skeleton and cannot be reached. */
  active: boolean;
  /** Spacing for the wrapped children, matching the parent's (e.g. "space-y-4"). */
  className?: string;
  children: ReactNode;
}

/**
 * Draws real content as a loading skeleton: text and icons turn into shimmering
 * blocks, while every box keeps its exact size, so nothing moves when the data
 * arrives and the mask comes off. The wrapper is a plain block in both states
 * (so the parent's `space-y-*` spaces it like any child) and stays mounted, so the
 * content is not re-created either. Styles: `.skeleton-mask` in styles/glass.css.
 */
export function SkeletonMask({ active, className, children }: Props) {
  return (
    <div
      className={cn(active && "skeleton-mask", className)}
      aria-busy={active || undefined}
      aria-hidden={active || undefined}
      // `inert` keeps placeholder buttons out of focus and clicks; React 18 has no typed prop.
      {...(active ? { inert: "" } : {})}
    >
      {children}
    </div>
  );
}
