import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { RoomFlow } from "@/components/room/RoomFlow";
import { formatCode, normalizeCode } from "@/lib/invite-code";
import { shareMetadata } from "@/lib/share-card";
import { livekitUrlOrNull } from "@/server/livekit";

// What a link shows when pasted into WhatsApp, Telegram, iMessage and the like. The same
// for every call: nothing about the call or the person sharing it is revealed.
export async function generateMetadata({ params }: { params: Promise<{ code: string }> }): Promise<Metadata> {
  const code = normalizeCode(decodeURIComponent((await params).code));
  return shareMetadata(
    "Join my video call on HowdyFace",
    "No account, no app. The link ends when the call does.",
    code ? `/${formatCode(code)}` : "/",
  );
}

/**
 * A guest link: /kmtp-wqrs-bhdz. The page itself never looks the code up (that would let
 * anyone test codes outside the join rate limit); the join request does.
 */
export default async function CodePage({ params }: { params: Promise<{ code: string }> }) {
  const { code: raw } = await params;
  const code = normalizeCode(decodeURIComponent(raw));
  if (!code) notFound();
  // Typed as "KMTPWQRSBHDZ" or without dashes: show the tidy form.
  if (raw !== formatCode(code)) redirect(`/${formatCode(code)}`);
  return <RoomFlow code={code} livekitUrl={livekitUrlOrNull()} />;
}
