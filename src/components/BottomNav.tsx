import { startTransition, useLayoutEffect, useRef, useState, type MouseEvent } from "react";
import { NavLink, matchPath, useLocation, useNavigate } from "react-router-dom";
import { CalendarCheck, HandCoins, ListTodo, Plus, Wallet } from "lucide-react";
import { cn } from "@/lib/utils";
import { requestCreateItem } from "@/lib/ui-events";
import { BOTTOM_NAV_HEIGHT, createBottomNavPath } from "@/lib/bottom-nav-shape";

const items = [
  { to: "/", label: "Odatlar", icon: CalendarCheck, end: true, column: "col-start-1" },
  { to: "/expenses", label: "Xarajatlar", icon: Wallet, column: "col-start-2" },
  { to: "/todos", label: "Rejalar", icon: ListTodo, column: "col-start-4" },
  { to: "/debts", label: "Qarzlar", icon: HandCoins, column: "col-start-5" },
];

const NAV_CLIP_ID = "bottom-nav-glass-clip";

// Tab geometry, in CSS px. The tab pill and its icon must land on whole device
// pixels: an icon at a fractional x is drawn on its own layer while it animates and
// snaps to the pixel grid when the animation ends, a visible ~1px jump sideways.
const ROW_MAX_WIDTH = 576; // max-w-xl
const ROW_PADDING = 6; // px-1.5
const CENTER_COLUMN = 88; // 5.5rem, the slot under the add button
const PILL_WIDTH = 48; // w-12
const PILL_HEIGHT = 36; // h-9
const ICON_SIZE = 26;
const PILL_TOP = 15; // where the pill starts in the 84px tab: 4px pt + (80 - 36 - 6 - 16) / 2

interface RowLayout {
  left: number;
  width: number;
  padding: number;
  columns: string;
  pillWidth: number;
  pillHeight: number;
  pillTop: number;
  iconSize: number;
}

/** Splits the bar into five columns whose edges and pill centres sit on device pixels. */
function layoutRow(surfaceWidth: number): RowLayout | null {
  if (surfaceWidth <= 0) return null;
  const dpr = window.devicePixelRatio || 1;
  const device = (css: number) => Math.round(css * dpr);
  const rowWidth = Math.min(surfaceWidth, ROW_MAX_WIDTH);
  const left = device((surfaceWidth - rowWidth) / 2);
  const width = Math.floor(rowWidth * dpr);
  const padding = device(ROW_PADDING);
  // Sizes in device pixels whose differences split evenly, so the icon is centred
  // in the pill, and the pill in its column, on whole device pixels.
  const pillHeight = device(PILL_HEIGHT);
  let icon = device(ICON_SIZE);
  if ((pillHeight - icon) % 2 !== 0) icon -= 1;
  let pill = device(PILL_WIDTH);
  if ((pill - icon) % 2 !== 0) pill -= 1;
  let column = Math.floor((width - 2 * padding - device(CENTER_COLUMN)) / 4);
  // The pill is centred in its column: the spare room must split evenly.
  if ((column - pill) % 2 !== 0) column -= 1;
  const center = width - 2 * padding - 4 * column;
  const css = (px: number) => `${px / dpr}px`;
  return {
    left: left / dpr,
    width: width / dpr,
    padding: padding / dpr,
    columns: [column, column, center, column, column].map(css).join(" "),
    pillWidth: pill / dpr,
    pillHeight: pillHeight / dpr,
    pillTop: device(PILL_TOP) / dpr,
    iconSize: icon / dpr,
  };
}

export function BottomNav() {
  const surfaceRef = useRef<HTMLDivElement>(null);
  const [surfaceWidth, setSurfaceWidth] = useState(576);
  const [row, setRow] = useState<RowLayout | null>(null);

  useLayoutEffect(() => {
    const surface = surfaceRef.current;
    if (!surface) return;

    const updateWidth = () => {
      const { width, height } = surface.getBoundingClientRect();
      if (height > 0) setSurfaceWidth(width * BOTTOM_NAV_HEIGHT / height);
      setRow(layoutRow(width));
    };

    updateWidth();
    const observer = new ResizeObserver(updateWidth);
    observer.observe(surface);
    // Browser zoom changes the device pixel ratio without always resizing the bar.
    const zoom = window.matchMedia(`(resolution: ${window.devicePixelRatio}dppx)`);
    zoom.addEventListener("change", updateWidth);
    return () => {
      observer.disconnect();
      zoom.removeEventListener("change", updateWidth);
    };
  }, []);

  const navPath = createBottomNavPath(surfaceWidth);

  // A tap marks its tab active at once, in a tiny render, and the page itself is
  // rendered as a transition: React splits that work and lets the browser paint
  // between the pieces, so the tab's animation never stalls behind a heavy page.
  const location = useLocation();
  const navigate = useNavigate();
  const [pending, setPending] = useState<{ to: string; from: string } | null>(null);
  // Once the location has moved on (or the tap was to the current page), the
  // router is again the one source of truth.
  const pendingTo = pending && pending.from === location.pathname ? pending.to : null;
  const isActiveTab = (to: string, end?: boolean) =>
    pendingTo !== null ? pendingTo === to : matchPath({ path: to, end: !!end }, location.pathname) !== null;

  const go = (event: MouseEvent<HTMLAnchorElement>, to: string) => {
    // Leave new-tab and other modified clicks to the browser.
    if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    if (matchPath({ path: to, end: true }, location.pathname)) return;
    setPending({ to, from: location.pathname });
    startTransition(() => navigate(to));
  };

  return (
    <nav
      aria-label="Asosiy navigatsiya"
      className="pointer-events-none fixed inset-x-0 bottom-0 z-40"
    >
      {/* Docked to the sides and bottom: the bar spans the screen, the items stay centred. */}
      <div ref={surfaceRef} className="relative h-[5.25rem]">
        {/* Glass: blur what is behind the bar, clipped to the bar's cradle shape. */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 [-webkit-backdrop-filter:blur(20px)_saturate(1.15)] [backdrop-filter:blur(20px)_saturate(1.15)]"
          style={{ clipPath: `url(#${NAV_CLIP_ID})` }}
        />
        <svg
          aria-hidden="true"
          focusable="false"
          viewBox={`0 0 ${surfaceWidth} ${BOTTOM_NAV_HEIGHT}`}
          className="pointer-events-none absolute inset-0 h-full w-full overflow-visible drop-shadow-[0_-2px_12px_hsl(240_15%_12%/0.08)] dark:drop-shadow-[0_-2px_12px_hsl(0_0%_0%/0.45)]"
        >
          <defs>
            <clipPath id={NAV_CLIP_ID} clipPathUnits="objectBoundingBox">
              <path d={navPath} transform={`scale(${1 / surfaceWidth} ${1 / BOTTOM_NAV_HEIGHT})`} />
            </clipPath>
          </defs>
          <path
            d={navPath}
            fill="var(--gl-nav)"
            stroke="var(--gl-panel-border)"
            strokeWidth={1}
            vectorEffect="non-scaling-stroke"
          />
        </svg>

        <ul
          className="relative mx-auto grid h-full max-w-xl grid-cols-[minmax(0,1fr)_minmax(0,1fr)_5.5rem_minmax(0,1fr)_minmax(0,1fr)] items-stretch px-1.5"
          style={row ? {
            marginLeft: row.left,
            width: row.width,
            paddingLeft: row.padding,
            paddingRight: row.padding,
            gridTemplateColumns: row.columns,
          } : undefined}
        >
          {items.map(({ to, label, icon: Icon, end, column }) => (
            <li key={to} className={column}>
              <NavLink
                to={to}
                end={end}
                onClick={(e) => go(e, to)}
                style={row ? { paddingTop: row.pillTop } : undefined}
                className={() =>
                  cn(
                    "pointer-events-auto flex h-full min-w-0 flex-col items-center justify-start gap-1.5 rounded-lg px-0.5 pt-[15px] text-[10px] font-semibold leading-4 transition-colors duration-200 focus-visible:outline focus-visible:outline-2 focus-visible:outline-primary sm:px-1 sm:text-xs",
                    isActiveTab(to, end) ? "text-primary" : "text-muted-foreground hover:text-foreground"
                  )
                }
              >
                {() => {
                  const isActive = isActiveTab(to, end);
                  return (
                  <>
                    <span
                      className={cn(
                        "flex h-9 w-12 shrink-0 items-center justify-center rounded-lg transition-[background-color,box-shadow] duration-200",
                        isActive && "bg-primary/10 shadow-sm"
                      )}
                      style={row ? { width: row.pillWidth, height: row.pillHeight } : undefined}
                    >
                      {/* Sits on whole device pixels (see layoutRow) and always on its own
                          compositor layer, so the pop animation ends exactly where it began.
                          No press-to-shrink on the tab either: that transform, ending with the
                          pop, made the icon snap ~1px sideways. */}
                      <Icon
                        className={cn("h-[26px] w-[26px] shrink-0 [backface-visibility:hidden] [will-change:transform]", isActive && "animate-pop")}
                        style={row ? { width: row.iconSize, height: row.iconSize } : undefined}
                        strokeWidth={isActive ? 2.5 : 2}
                      />
                    </span>
                    <span className="max-w-full truncate">{label}</span>
                  </>
                  );
                }}
              </NavLink>
            </li>
          ))}
        </ul>

        <button
          type="button"
          onClick={requestCreateItem}
          className="pointer-events-auto absolute left-1/2 top-4 z-10 flex h-16 w-16 -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-[9999px] gradient-primary text-primary-foreground shadow-[0_3px_8px_hsl(var(--primary)/0.2)] transition-bounce tap-scale hover:scale-105 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
          aria-label="Yangi ma'lumot qo'shish"
        >
          <Plus className="h-7 w-7" strokeWidth={2.75} />
        </button>
      </div>
      {/* Home-indicator area on notched phones: same glass, so the bar reaches the edge. */}
      <div
        aria-hidden="true"
        className="h-[env(safe-area-inset-bottom)] [-webkit-backdrop-filter:blur(20px)_saturate(1.15)] [backdrop-filter:blur(20px)_saturate(1.15)]"
        style={{ background: "var(--gl-nav)" }}
      />
    </nav>
  );
}
