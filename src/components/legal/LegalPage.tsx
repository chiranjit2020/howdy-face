import Link from "next/link";
import { TopBar } from "@/components/room/Brand";
import { formatLegalDate, LEGAL, LEGAL_PAGES } from "@/lib/legal";

/**
 * A legal page in Howdy's daylight look: the blue bar, then one readable white sheet on the pale
 * page. Plain headings and short paragraphs; nothing else competes with the words.
 */
export function LegalPage({ title, intro, children, current }: { title: string; intro: React.ReactNode; children: React.ReactNode; current: string }) {
  return (
    <div className="min-h-dvh bg-page">
      <TopBar />
      <main className="mx-auto max-w-2xl px-5 pb-16 pt-8 sm:pt-12">
        <article className="rounded-[28px] bg-surface px-6 py-8 shadow-[0_1px_2px_rgb(38_9_89/0.06)] sm:px-10 sm:py-10">
          <h1 className="font-display text-[2rem] font-semibold leading-tight tracking-[-0.01em]">{title}</h1>
          <p className="mt-2 text-sm text-muted">
            Version {LEGAL.version} · in effect from {formatLegalDate(LEGAL.effective)}
          </p>
          <div className="mt-6 text-[0.9375rem] leading-relaxed text-text-2 [&_a]:font-semibold [&_a]:text-sky-ink [&_a]:underline-offset-4 hover:[&_a]:underline">{intro}</div>
          <div className="mt-2 flex flex-col">{children}</div>
        </article>
        <LegalLinks current={current} className="mt-6 justify-center text-text-2" />
        <p className="mt-3 text-center text-xs text-muted">
          <a href="/licenses.txt" className="underline-offset-4 hover:underline">
            Open-source licences
          </a>
        </p>
      </main>
    </div>
  );
}

/** One section: a heading people can link to, then its text. */
export function Section({ id, title, children }: { id: string; title: string; children: React.ReactNode }) {
  return (
    <section id={id} aria-labelledby={`${id}-h`} className="scroll-mt-6 border-t border-line pt-6 mt-6 first:mt-4">
      <h2 id={`${id}-h`} className="font-display text-xl font-semibold text-text">
        {title}
      </h2>
      <div className="mt-3 flex flex-col gap-3 text-[0.9375rem] leading-relaxed text-text-2 [&_a]:font-semibold [&_a]:text-sky-ink [&_a]:underline-offset-4 hover:[&_a]:underline [&_li]:pl-1 [&_strong]:font-semibold [&_strong]:text-text [&_ul]:flex [&_ul]:list-disc [&_ul]:flex-col [&_ul]:gap-1.5 [&_ul]:pl-5">
        {children}
      </div>
    </section>
  );
}

/** Where a lawyer still has to confirm the words. The surrounding text is complete and true. */
export function ReviewNote({ children }: { children: React.ReactNode }) {
  return (
    <p className="rounded-[16px] bg-butter px-4 py-3 text-sm text-text">
      <strong>Needs legal review:</strong> {children}
    </p>
  );
}

export function Mail() {
  return (
    <a href={`mailto:${LEGAL.contactEmail}`} className="[overflow-wrap:anywhere]">
      {LEGAL.contactEmail}
    </a>
  );
}

/** Terms · Privacy · Contact, for the foot of pages. */
export function LegalLinks({ current, className = "" }: { current?: string; className?: string }) {
  return (
    <nav aria-label="Legal" className={`flex flex-wrap gap-x-5 gap-y-1 text-sm ${className}`}>
      {LEGAL_PAGES.map((p) => (
        <Link
          key={p.href}
          href={p.href}
          aria-current={current === p.href ? "page" : undefined}
          className="rounded-md font-medium underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-current aria-[current=page]:underline"
        >
          {p.label}
        </Link>
      ))}
    </nav>
  );
}
