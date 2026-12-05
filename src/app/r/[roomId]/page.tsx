import { notFound } from "next/navigation";
import { roomIdSchema } from "@/lib/validation";
import { RoomFlow } from "@/components/room/RoomFlow";
import { publicLiveKitUrl } from "@/server/livekit";

export default async function RoomPage({ params }: { params: Promise<{ roomId: string }> }) {
  const { roomId } = await params;
  if (!roomIdSchema.safeParse(roomId).success) notFound();
  // Known up front so the join page can warm up the connection (DNS, TLS) while the person types their name.
  return <RoomFlow roomId={roomId} livekitUrl={livekitUrlOrNull()} />;
}

function livekitUrlOrNull(): string | null {
  try {
    return publicLiveKitUrl() ?? null;
  } catch {
    return null; // misconfigured server: the join request reports it
  }
}
