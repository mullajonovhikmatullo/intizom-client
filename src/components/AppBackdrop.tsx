/**
 * The scene behind every page: a sun rising over layered hills, with a soft trail
 * winding up towards it ("one step a day, towards the goal"). Static, low in
 * contrast and made only of large soft shapes, so it never competes with the
 * content and leaves no stray specks in the gaps between cards; the shapes give
 * the glass cards something to frost, which a plain gradient cannot.
 *
 * Fixed behind the page (z-index -1 above the <html> colour mesh). Colours are the
 * --bd-* variables in styles/glass.css, so light and dark themes each get their own.
 * The 1440x900 scene is cropped from the bottom centre, keeping sun, summit and
 * trail in view on a narrow phone as on a wide desktop.
 */
export function AppBackdrop() {
  return (
    <div aria-hidden="true" className="pointer-events-none fixed inset-0 -z-10 overflow-hidden">
      <svg
        className="h-full w-full"
        viewBox="0 0 1440 900"
        preserveAspectRatio="xMidYMax slice"
        focusable="false"
      >
        <defs>
          <radialGradient id="bd-sun" cx="0.5" cy="0.5" r="0.5">
            <stop offset="0" stopColor="var(--bd-sun-core)" />
            <stop offset="0.55" stopColor="var(--bd-sun-core)" />
            <stop offset="1" stopColor="var(--bd-sun-edge)" />
          </radialGradient>
          <radialGradient id="bd-halo" cx="0.5" cy="0.5" r="0.5">
            <stop offset="0" stopColor="var(--bd-halo)" />
            <stop offset="1" stopColor="var(--bd-sun-edge)" />
          </radialGradient>
        </defs>

        {/* Night sky only: the stars are transparent in the light theme. */}
        <g fill="var(--bd-star)">
          <circle cx="540" cy="150" r="2" />
          <circle cx="610" cy="300" r="1.5" />
          <circle cx="880" cy="120" r="2.5" />
          <circle cx="960" cy="260" r="1.5" />
          <circle cx="690" cy="80" r="1.5" />
          <circle cx="800" cy="210" r="1.5" />
          <circle cx="380" cy="240" r="2" />
          <circle cx="1080" cy="170" r="2" />
          <circle cx="250" cy="110" r="1.5" />
          <circle cx="1220" cy="90" r="1.5" />
        </g>

        <circle cx="720" cy="560" r="330" fill="url(#bd-halo)" />
        <circle cx="720" cy="560" r="150" fill="url(#bd-sun)" />

        {/* Far range, its summit a little right of centre. */}
        <path
          fill="var(--bd-ridge-1)"
          d="M0 640C160 600 300 560 420 585S640 520 760 500S900 560 1020 575S1300 540 1440 600V900H0Z"
        />
        <path
          fill="var(--bd-ridge-2)"
          d="M0 720C180 660 320 690 470 650S700 700 820 690S1100 640 1240 670S1400 690 1440 700V900H0Z"
        />
        <path fill="var(--bd-ridge-3)" d="M0 800C240 760 480 800 720 790S1200 760 1440 800V900H0Z" />

        {/* The trail from the foot of the hills up to the summit, narrowing with distance. */}
        <path
          fill="none"
          stroke="var(--bd-path)"
          strokeWidth="26"
          strokeLinecap="round"
          d="M700 900C600 860 820 830 760 790S640 740 720 700"
        />
        <path
          fill="none"
          stroke="var(--bd-path)"
          strokeWidth="14"
          strokeLinecap="round"
          d="M720 700S840 650 780 610S720 540 760 505"
        />
      </svg>
    </div>
  );
}
