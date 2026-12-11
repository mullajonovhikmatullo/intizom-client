import { cn } from "@/lib/utils";

const SIZES = {
  sm: { mark: "h-8 w-8", word: "text-lg" },
  lg: { mark: "h-14 w-14", word: "text-4xl" },
};

export function BrandLogo({ size = "sm", className }: { size?: keyof typeof SIZES; className?: string }) {
  const s = SIZES[size];
  return (
    <span className={cn("inline-flex shrink-0 items-center gap-2", className)} aria-label="discip.uz">
      {/* The mark draws its own rounded square; the radius here matches it (116 / 512)
          so the shadow follows the same corners. */}
      <img
        src="/brand/logo-mark.svg"
        alt=""
        width={512}
        height={512}
        decoding="async"
        className={cn("shrink-0 rounded-[22.66%] shadow-sm", s.mark)}
      />
      <span className={cn("font-bold leading-none tracking-tight text-foreground", s.word)} aria-hidden="true">
        Discip
      </span>
    </span>
  );
}
