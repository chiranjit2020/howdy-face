"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { Button } from "@/components/ui/Button";
import { CamIcon, ClockIcon, LeaveIcon, MicIcon, MoreIcon, NoAccountIcon, NoRecordIcon, Sparks } from "@/components/ui/icons";
import { newCallKey } from "@/lib/e2ee-key";
import { inviteFragment, pathFromInviteLink } from "@/lib/fragment";
import type { RoomMode } from "@/lib/validation";
import { LegalLinks } from "@/components/legal/LegalPage";
import { Brand } from "./Brand";

export function Landing() {
  const router = useRouter();
  const [mode, setMode] = useState<RoomMode>("meeting");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [link, setLink] = useState("");
  const [linkError, setLinkError] = useState<string | null>(null);
  const [joinOpen, setJoinOpen] = useState(false);

  async function createRoom() {
    setBusy(true);
    setError(null);
    try {
      const res = await fetch("/api/rooms", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ mode }),
      });
      if (res.status === 429) throw new Error("You've started a lot of calls. Try again in a while");
      if (res.status === 503) throw new Error("HowdyFace is busy right now. Try again in a few minutes");
      if (!res.ok) throw new Error("Couldn't start a call. Try again");
      const data = (await res.json()) as { roomId: string; inviteSecret: string; hostSecret: string };
      // The end-to-end key is made here, in the host's browser, and never sent to a server.
      router.push(`/r/${data.roomId}#h=${data.hostSecret}${inviteFragment(data.inviteSecret, mode, newCallKey()).replace("#", "&")}`);
    } catch (e) {
      setError((e as Error).message);
      setBusy(false);
    }
  }

  function join(e: React.FormEvent) {
    e.preventDefault();
    const path = pathFromInviteLink(link, window.location.origin);
    if (!path) return setLinkError("That doesn't look like an invite link or code");
    router.push(path);
  }

  return (
    <main className="app-shell flex flex-col bg-sky text-white">
      <header className="mx-auto flex h-20 w-full max-w-6xl items-center px-6">
        <Brand />
      </header>

      <section className="mx-auto grid w-full max-w-6xl flex-1 items-center gap-12 px-6 pb-16 pt-4 lg:grid-cols-[1fr_1.05fr] lg:pt-0">
        <div className="appear flex max-w-xl flex-col">
          <p className="w-fit rounded-full bg-sky-deep px-3.5 py-1.5 text-sm font-medium">Video calls from Howdy</p>

          <h1 className="mt-6 font-display text-[2.75rem] font-semibold leading-[1.05] tracking-[-0.02em] sm:text-6xl">
            <span className="whitespace-nowrap font-sans">Face-to-face,</span>
            <br />
            <span className="font-serif font-medium italic">then gone.</span>
          </h1>
          <p className="mt-4 max-w-md text-lg leading-relaxed text-white/90">
            Start a call, share the link, talk. When the call ends, the room is deleted.
          </p>

          {/* One group: what kind of call, start it, or join one you were sent */}
          <div className="mt-8 flex flex-col gap-3">
            <div className="flex w-full flex-wrap items-center gap-1.5 rounded-[30px] bg-white/15 p-1.5 shadow-[inset_0_0_0_1px_rgb(255_255_255/0.25)] backdrop-blur-md sm:w-fit sm:flex-nowrap">
              <fieldset className="flex flex-1 gap-1 sm:flex-none" aria-label="Who can talk">
                {(["meeting", "broadcast"] as const).map((m) => (
                  <label
                    key={m}
                    className={`flex h-12 flex-1 cursor-pointer items-center justify-center rounded-full px-4 text-sm font-semibold transition-colors duration-100 has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-white sm:flex-none ${
                      mode === m ? "bg-white text-sky-ink" : "text-white/85 hover:text-white"
                    }`}
                  >
                    <input type="radio" name="mode" value={m} checked={mode === m} onChange={() => setMode(m)} className="sr-only" />
                    {m === "meeting" ? "Meeting" : "Broadcast"}
                  </label>
                ))}
              </fieldset>
              <Button
                variant="primary"
                className="h-12 w-full px-7 text-base sm:w-auto"
                onClick={() => !busy && void createRoom()}
                aria-busy={busy}
              >
                Start a call
              </Button>
            </div>
            <p className="pl-4 text-sm text-white/80">
              {mode === "meeting" ? "Everyone can talk and share video" : "Only you share video, others watch"}
            </p>

            {!joinOpen ? (
              <button
                type="button"
                onClick={() => setJoinOpen(true)}
                className="w-fit pl-4 text-sm font-semibold text-white underline decoration-white/40 underline-offset-4 transition-colors duration-100 hover:decoration-white"
              >
                Someone sent you a link?
              </button>
            ) : (
              <form onSubmit={join} className="appear flex max-w-md flex-col gap-2">
                <label htmlFor="invite" className="pl-4 text-sm font-semibold">
                  Paste the link or code you got
                </label>
                <div className="flex h-14 items-center rounded-full bg-white pl-5 pr-1.5">
                  <input
                    id="invite"
                    autoFocus
                    value={link}
                    onChange={(e) => {
                      setLink(e.target.value);
                      setLinkError(null);
                    }}
                    placeholder={`${window.location.host}/abcd-efgh-jkmn`}
                    autoComplete="off"
                    className="min-w-0 flex-1 bg-transparent text-base text-text outline-none placeholder:text-muted"
                  />
                  <button type="submit" disabled={!link.trim()} className="btn btn-primary h-11 shrink-0 px-5">
                    Join
                  </button>
                </div>
                <p className="pl-4 text-sm text-white/80">Or just tap the link itself, it opens the call</p>
              </form>
            )}
            {(error || linkError) && (
              <p role="alert" className="appear w-fit rounded-full bg-white px-4 py-2 text-sm font-medium text-danger">
                {error ?? linkError}
              </p>
            )}
          </div>

          {/* One group: why it's safe */}
          <div className="mt-10 border-t border-white/20 pt-5">
            <ul className="flex flex-wrap gap-x-5 gap-y-2 text-sm font-medium">
              {[
                [NoAccountIcon, "No account"],
                [NoRecordIcon, "Nothing recorded"],
                [ClockIcon, "Gone in 4 hours at most"],
              ].map(([Icon, text]) => {
                const I = Icon as typeof ClockIcon;
                return (
                  <li key={text as string} className="flex items-center gap-2">
                    <I className="size-[18px] text-white/80" />
                    {text as string}
                  </li>
                );
              })}
            </ul>
            <p className="mt-2 text-xs text-white/70">Calls are end-to-end encrypted</p>
          </div>
        </div>

        <CallPreview />
      </section>
      <footer className="mx-auto w-full max-w-6xl px-6 pb-[max(1.25rem,env(safe-area-inset-bottom))]">
        <LegalLinks className="text-white/75 [&_a:hover]:text-white" />
      </footer>
    </main>
  );
}

/** What a call looks like, drawn in code: the same tiles, name pills and frosted controls as the real screen. */
function CallPreview() {
  return (
    <div aria-hidden className="relative hidden lg:block">
      <div className="absolute -bottom-5 -right-5 left-8 top-8 rounded-[28px] bg-sun" />
      <div className="relative -rotate-1 rounded-[28px] bg-page p-2.5 shadow-[0_24px_48px_rgb(0_45_90_/_0.25)]">
        <div className="grid aspect-[16/11] grid-cols-2 gap-2.5">
          <PreviewTile name="Asha" initials="A" tone="bg-peach" speaking />
          <PreviewTile name="Rohit" initials="R" tone="bg-mint" />
          <PreviewTile name="Meera" initials="M" tone="bg-lavender" />
          <PreviewTile name="You" initials="K" tone="bg-butter" />
        </div>
        <div className="glass absolute bottom-6 left-1/2 flex -translate-x-1/2 items-center gap-1.5 rounded-full p-1.5 text-text">
          {[MicIcon, CamIcon, MoreIcon].map((I, i) => (
            <span key={i} className="grid size-10 place-items-center rounded-full">
              <I />
            </span>
          ))}
          <span className="grid size-10 place-items-center rounded-full bg-danger text-white">
            <LeaveIcon />
          </span>
        </div>
      </div>
    </div>
  );
}

function PreviewTile({ name, initials, tone, speaking = false }: { name: string; initials: string; tone: string; speaking?: boolean }) {
  return (
    <div className={`relative grid place-items-center rounded-[20px] ${tone}`}>
      <span className="grid size-16 place-items-center rounded-full bg-white/70 font-display text-2xl font-semibold text-text">{initials}</span>
      <span className="glass absolute bottom-2.5 left-2.5 flex items-center gap-1 rounded-full px-2.5 py-1 text-xs font-semibold text-text">
        {name}
        {speaking && <Sparks className="text-sun-hover" />}
      </span>
    </div>
  );
}
