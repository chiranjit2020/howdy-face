import { expect, test, type APIRequestContext } from "@playwright/test";
import { RoomServiceClient } from "livekit-server-sdk";

/**
 * Phase 9: the real HTTP routes, called the way an attacker would: with the wrong room's
 * secret, with a guest's code instead of the host secret, with extra fields. Two rooms only,
 * to stay under the per-IP room limit.
 */

/** Same-origin, as the app's own pages send it (state changes need a matching Origin: CSRF defence). */
const post = (r: APIRequestContext, url: string, data: unknown, method: "POST" | "DELETE" | "PATCH" = "POST", origin?: string) =>
  r.fetch(url, { method, data, headers: { "Content-Type": "application/json", Origin: origin ?? new URL(test.info().project.use.baseURL!).origin } });

async function newRoom(r: APIRequestContext) {
  const res = await post(r, "/api/rooms", { mode: "meeting" });
  expect(res.status()).toBe(201);
  return (await res.json()) as { roomId: string; inviteSecret: string; hostSecret: string };
}

test("host actions accept only that room's host secret", async ({ request }) => {
  const a = await newRoom(request);
  const b = await newRoom(request);
  const fake = "x".repeat(43);

  // Every host route, each tried with room B's host secret, a made-up secret, and the guest's code.
  const routes: [string, "POST" | "DELETE" | "PATCH", Record<string, unknown>][] = [
    [`/api/rooms/${a.roomId}`, "DELETE", {}],
    [`/api/rooms/${a.roomId}`, "PATCH", { askToJoin: true }],
    [`/api/rooms/${a.roomId}/invite`, "POST", {}],
    [`/api/rooms/${a.roomId}/requests`, "POST", {}],
    [`/api/rooms/${a.roomId}/requests/${"r".repeat(22)}`, "PATCH", { admit: true }],
    [`/api/rooms/${a.roomId}/participants/guest_abcdefghijkl`, "DELETE", {}],
  ];
  for (const [url, method, extra] of routes) {
    const other = await post(request, url, { hostSecret: b.hostSecret, ...extra }, method);
    const made = await post(request, url, { hostSecret: fake, ...extra }, method);
    const guest = await post(request, url, { hostSecret: a.inviteSecret, ...extra }, method);
    // Another room's secret and a made-up one look exactly alike: no hint which rooms exist.
    expect(other.status(), `${method} ${url} with room B's secret`).toBe(404);
    expect(made.status(), `${method} ${url} with a made-up secret`).toBe(404);
    expect(await other.text()).toBe(await made.text());
    // The guest's short code isn't even shaped like a host secret.
    expect(guest.status(), `${method} ${url} with the guest code`).toBe(400);
  }

  // Another website can't act for a visitor: a foreign Origin is refused even with the right secret.
  const csrf = await post(request, `/api/rooms/${a.roomId}`, { hostSecret: a.hostSecret }, "DELETE", "https://evil.example");
  expect(csrf.status()).toBe(400);

  // Unknown fields are refused, so nothing can sneak a role or a flag in.
  expect((await post(request, `/api/rooms/${a.roomId}/invite`, { hostSecret: a.hostSecret, admin: true })).status()).toBe(400);
  expect((await post(request, "/api/join", { code: a.inviteSecret, displayName: "G", role: "host" })).status()).toBe(400);

  // A guest code joins its own room as a guest, never as host; the host can't be removed.
  const g = await post(request, "/api/join", { code: a.inviteSecret, displayName: "Gus" });
  expect(g.status()).toBe(200);
  const joined = (await g.json()) as { role: string; roomId: string; e2ee: boolean };
  expect(joined).toMatchObject({ role: "participant", roomId: a.roomId, e2ee: true });
  expect(JSON.stringify(joined)).not.toMatch(/"k"|key/i); // the server never has the call key
  const removeHost = await post(request, `/api/rooms/${a.roomId}/participants/host_abcdefghijkl`, { hostSecret: a.hostSecret }, "DELETE");
  expect(removeHost.status()).toBe(400);

  // Room B is untouched by all of the above, and its own host still controls it.
  expect((await post(request, `/api/rooms/${b.roomId}`, { hostSecret: b.hostSecret, askToJoin: true }, "PATCH")).status()).toBe(200);

  // Ending a room deletes it everywhere: our record (the code says "ended") and LiveKit's room.
  for (const r of [a, b]) expect((await post(request, `/api/rooms/${r.roomId}`, { hostSecret: r.hostSecret }, "DELETE")).status()).toBe(200);
  expect((await post(request, "/api/join", { code: a.inviteSecret, displayName: "Late" })).status()).toBe(410);
  expect((await post(request, `/api/rooms/${a.roomId}/join`, { secret: a.hostSecret, displayName: "Host" })).status()).toBe(410);
  const url = process.env.LIVEKIT_URL;
  if (url && process.env.LIVEKIT_API_KEY && process.env.LIVEKIT_API_SECRET) {
    const lk = new RoomServiceClient(url.replace(/^ws/, "http"), process.env.LIVEKIT_API_KEY, process.env.LIVEKIT_API_SECRET);
    await expect.poll(async () => (await lk.listRooms([a.roomId, b.roomId])).length, { timeout: 10_000 }).toBe(0);
  }
});

test("no server secret ever reaches the browser", async ({ page }) => {
  const secrets = ["LIVEKIT_API_SECRET", "UPSTASH_REDIS_REST_TOKEN", "RATE_LIMIT_HMAC_KEY"]
    .map((k) => process.env[k])
    .filter((v): v is string => !!v && v.length >= 16);
  test.skip(secrets.length === 0, "needs the server's environment (run with the cloud env file)");

  const bodies: string[] = [];
  page.on("response", async (r) => {
    if (r.url().startsWith(new URL(page.url() || "http://x").origin) || r.url().includes("/_next/")) bodies.push(await r.text().catch(() => ""));
  });
  await page.goto("/");
  await page.goto("/abcd-efgh-jkmn");
  await page.waitForLoadState("networkidle");
  bodies.push(await page.content());
  expect(bodies.length).toBeGreaterThan(3);
  const all = bodies.join("\n");
  for (const s of secrets) expect(all.includes(s)).toBe(false);
});
