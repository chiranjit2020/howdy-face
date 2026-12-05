"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { Button } from "@/components/ui/Button";
import { pathFromInviteLink } from "@/lib/fragment";
import type { RoomMode } from "@/lib/validation";
import { Brand } from "./Brand";

export function Landing() {
  const router = useRouter();
  const [mode, setMode] = useState<RoomMode>("meeting");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [link, setLink] = useState("");
  const [linkError, setLinkError] = useState<string | null>(null);

  async function createRoom() {
    setBusy(true);
    setError(null);
    try {
      const res = await fetch("/api/rooms", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ mode }),
      });
      if (res.status === 429) throw new Error("You've created a lot of rooms. Try again in a while.");
      if (res.status === 503) throw new Error("HowdyFace is busy right now. Try again in a few minutes.");
      if (!res.ok) throw new Error("Couldn't create a room. Try again.");
      const data = (await res.json()) as { roomId: string; inviteSecret: string; hostSecret: string };
      router.push(`/r/${data.roomId}#h=${data.hostSecret}&i=${data.inviteSecret}&m=${mode === "broadcast" ? "b" : "m"}`);
    } catch (e) {
      setError((e as Error).message);
      setBusy(false);
    }
  }

  function join(e: React.FormEvent) {
    e.preventDefault();
    const path = pathFromInviteLink(link, window.location.origin);
    if (!path) return setLinkError("That doesn't look like a complete invite link.");
    router.push(path);
  }

  return (
    <main className="app-shell flex flex-col">
      <header className="px-6 py-5">
        <Brand />
      </header>

      <section className="mx-auto flex w-full max-w-md flex-1 flex-col justify-center gap-10 px-6 pb-16">
        <div>
          <h1 className="text-4xl font-bold leading-tight tracking-tight">
            Face-to-face, <span className="text-brand">then gone.</span>
          </h1>
          <p className="mt-3 text-muted">
            Start a temporary video room and share the link. When the call ends, the room is deleted.
          </p>
        </div>

        <div className="flex flex-col gap-4">
          <fieldset className="grid grid-cols-2 gap-1 rounded-xl bg-surface p-1" aria-label="Room type">
            {(["meeting", "broadcast"] as const).map((m) => (
              <label
                key={m}
                className={`cursor-pointer rounded-lg px-3 py-2.5 text-center text-sm font-semibold transition-colors has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-brand ${
                  mode === m ? "bg-brand text-white" : "text-muted hover:text-white"
                }`}
              >
                <input type="radio" name="mode" value={m} checked={mode === m} onChange={() => setMode(m)} className="sr-only" />
                {m === "meeting" ? "Meeting" : "Broadcast"}
              </label>
            ))}
          </fieldset>
          <p className="-mt-2 text-xs font-medium text-muted">
            {mode === "meeting" ? "Everyone can talk and share video." : "Only you share video; others watch."}
          </p>
          <Button variant="primary" className="h-14 text-lg" onClick={createRoom} disabled={busy}>
            {busy ? "Creating…" : "Create room"}
          </Button>
          {error && <p role="alert" className="text-sm text-red-400">{error}</p>}
        </div>

        <form onSubmit={join} className="flex flex-col gap-2">
          <label htmlFor="invite" className="text-sm font-semibold">
            Have an invite link?
          </label>
          <div className="flex gap-2">
            <input
              id="invite"
              value={link}
              onChange={(e) => {
                setLink(e.target.value);
                setLinkError(null);
              }}
              placeholder="Paste link"
              autoComplete="off"
              className="min-w-0 flex-1 rounded-lg bg-surface-2 px-3 text-sm outline-none ring-brand focus:ring-2"
            />
            <Button type="submit" variant="secondary" disabled={!link.trim()}>
              Join
            </Button>
          </div>
          {linkError && <p role="alert" className="text-sm text-red-400">{linkError}</p>}
        </form>

        <p className="text-xs font-medium leading-relaxed text-muted">
          No accounts, no recordings, no chat history. Rooms close after everyone leaves, or at most 4 hours. Media is
          encrypted in transit (not end-to-end).
        </p>
      </section>
    </main>
  );
}
