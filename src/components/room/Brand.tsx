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
    <header className="bg-sky" style={{ paddingTop: "env(safe-area-inset-top)" }}>
      <div className="mx-auto flex h-16 max-w-5xl items-center px-5">
        <Brand />
      </div>
    </header>
  );
}
