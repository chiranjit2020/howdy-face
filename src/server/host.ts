import "server-only";
import type { z } from "zod";
import { roomIdSchema } from "@/lib/validation";
import { badRequest, readJson, tooMany, unavailable } from "./http";
import { clientKey, limits } from "./rate-limit";
import { authorizeHost } from "./rooms";
import type { RoomRecord } from "./store";

/**
 * Common gate for host actions: rate limit, room id, body (with hostSecret), then the
 * host secret itself. A wrong secret and a missing room look the same.
 */
export async function asHost<T extends z.ZodType<{ hostSecret: string }>>(
  req: Request,
  roomId: string,
  schema: T,
  fn: (room: RoomRecord, body: z.infer<T>) => Promise<Response>,
): Promise<Response> {
  if (!(await limits().hostAction.take(clientKey(req)))) return tooMany();
  if (!roomIdSchema.safeParse(roomId).success) return unavailable();
  const body = await readJson(req, schema);
  if (!body) return badRequest();
  const room = await authorizeHost(roomId, body.hostSecret);
  if (!room) return unavailable();
  return fn(room, body);
}
