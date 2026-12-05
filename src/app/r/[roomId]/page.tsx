import { notFound } from "next/navigation";
import { roomIdSchema } from "@/lib/validation";
import { RoomFlow } from "@/components/room/RoomFlow";

export default async function RoomPage({ params }: { params: Promise<{ roomId: string }> }) {
  const { roomId } = await params;
  if (!roomIdSchema.safeParse(roomId).success) notFound();
  return <RoomFlow roomId={roomId} />;
}
