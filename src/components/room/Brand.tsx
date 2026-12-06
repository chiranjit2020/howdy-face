import Link from "next/link";

/** The HowdyFace logo in its sky version (Sunflower bubble), as on Howdy's own blue bar. */
export function Brand() {
  return (
    <Link href="/" aria-label="HowdyFace home" className="inline-flex rounded-lg focus-visible:outline-2 focus-visible:outline-white">
      {/* eslint-disable-next-line @next/next/no-img-element -- small static logo; next/image adds nothing here */}
      <img src="/brand/howdyface-logo-on-sky.png" alt="HowdyFace" width={128} height={36} className="h-9 w-auto" />
    </Link>
  );
}

/** Howdy's sky-blue top bar, for the light pages (join, ended, errors). */
export function TopBar() {
  return (
    // The page (.app-shell) already leaves room for the phone's status bar; pull the bar up into
    // that room so the blue reaches the top edge instead of leaving a pale strip above it.
    <header className="bg-sky" style={{ marginTop: "calc(-1 * env(safe-area-inset-top))", paddingTop: "env(safe-area-inset-top)" }}>
      <div className="mx-auto flex h-16 max-w-5xl items-center px-5">
        <Brand />
      </div>
    </header>
  );
}
