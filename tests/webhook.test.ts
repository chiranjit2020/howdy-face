import { createHash } from "node:crypto";
import { AccessToken } from "livekit-server-sdk";
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
const deleteRoom = vi.fn(async (_room: string) => {});
vi.mock("@/server/livekit", () => ({ roomService: () => ({ deleteRoom }) }));

const key = "APItest";
const secret = "s".repeat(40);
Object.assign(process.env, { LIVEKIT_API_KEY: key, LIVEKIT_API_SECRET: secret });
delete process.env.UPSTASH_REDIS_REST_URL;
delete process.env.UPSTASH_REDIS_REST_TOKEN;

const { POST } = await import("@/app/api/livekit/webhook/route");
const { store } = await import("@/server/store");
const { createRoom } = await import("@/server/rooms");

/** An event the way LiveKit sends it: signed over the body's hash. */
async function send(event: string, room: string, signWith = secret) {
  const body = JSON.stringify({ event, room: { name: room } });
  const at = new AccessToken(key, signWith);
  at.sha256 = createHash("sha256").update(body).digest("base64");
  return POST(
    new Request("https://face.test/api/livekit/webhook", { method: "POST", body, headers: { Authorization: await at.toJwt() } }),
  );
}

describe("LiveKit room events", () => {
  beforeEach(() => deleteRoom.mockClear());

  it("leave a room alone when it starts for the first time", async () => {
    const { roomId } = await createRoom("meeting");
    expect((await send("room_started", roomId)).status).toBe(200);
    expect(deleteRoom).not.toHaveBeenCalled();
    expect(await store().get(roomId)).toBeTruthy();
  });

  it("delete an ended room that someone reconnecting has recreated", async () => {
    const { roomId } = await createRoom("meeting");
    await send("room_finished", roomId);
    expect(await store().isEnded(roomId)).toBe(true);
    expect((await send("room_started", roomId)).status).toBe(200);
    expect(deleteRoom).toHaveBeenCalledExactlyOnceWith(roomId);
  });

  it("do nothing when the signature is wrong", async () => {
    const { roomId } = await createRoom("meeting");
    expect((await send("room_finished", roomId, "x".repeat(40))).status).toBe(401);
    expect(await store().isEnded(roomId)).toBe(false);
  });
});
