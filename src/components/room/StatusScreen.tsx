import Link from "next/link";
import { Brand } from "./Brand";
import { InstallOffer } from "./InstallOffer";

/**
 * Left, ended, removed, invalid link, lost connection. One calm centred block on Howdy's
 * sky blue, like the home page: logo, what happened, what to do next.
 */
export function StatusScreen({
  title,
  message,
  action,
  secondary,
  offerInstall = false,
}: {
  title: string;
  message: string;
  action?: React.ReactNode;
  /** Replaces the "Back to home" link (the waiting screen offers "Cancel" instead). */
  secondary?: React.ReactNode;
  /** After a call: offer to keep HowdyFace on the home screen. */
  offerInstall?: boolean;
}) {
  return (
    <main className="app-shell grid place-items-center bg-sky px-6 text-white">
      <section className="appear flex w-full max-w-sm flex-col items-center text-center">
        <Brand />
        <h1 className="mt-10 text-balance text-[1.75rem] font-semibold leading-tight tracking-[-0.01em]">
          {title}
        </h1>
        <p className="mt-2 text-balance text-white/85">{message}</p>
        <div className="mt-8 flex w-full flex-col items-center gap-3">
          {action}
          {secondary ?? (
            <Link
              href="/"
              className="rounded-full px-4 py-2 text-sm font-semibold text-white/90 underline-offset-4 transition-colors duration-100 hover:text-white hover:underline focus-visible:outline-2 focus-visible:outline-white"
            >
              Back to home
            </Link>
          )}
        </div>
        {offerInstall && <InstallOffer />}
      </section>
    </main>
  );
}
