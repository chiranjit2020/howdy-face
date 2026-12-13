// Operator tool for the live service (RUNBOOK.md). Needs the production keys in .env.cloud.local.
//   npm run ops                          live calls: how many people, how long, never who
//   npm run ops -- end kmtp-wqrs-bhdz    end one call and kill its link (a reported call)
import { createHash } from "node:crypto";
import { RoomServiceClient } from "livekit-server-sdk";

const { LIVEKIT_URL, LIVEKIT_API_KEY, LIVEKIT_API_SECRET, UPSTASH_REDIS_REST_URL, UPSTASH_REDIS_REST_TOKEN } = process.env;
if (!LIVEKIT_URL || !UPSTASH_REDIS_REST_URL) {
  console.error("Missing keys: fill .env.cloud.local (names in .env.example).");
  process.exit(1);
}
const livekit = new RoomServiceClient(LIVEKIT_URL.replace(/^wss:/, "https:"), LIVEKIT_API_KEY, LIVEKIT_API_SECRET);

async function redis(...command) {
  const res = await fetch(UPSTASH_REDIS_REST_URL, {
    method: "POST",
    headers: { Authorization: `Bearer ${UPSTASH_REDIS_REST_TOKEN}`, "Content-Type": "application/json" },
    body: JSON.stringify(command),
  });
  const out = await res.json();
  if (!res.ok || out.error) throw new Error(`Redis: ${out.error ?? res.status}`);
  return out.result;
}

async function status() {
  const rooms = await livekit.listRooms();
  console.log(`${rooms.length} live ${rooms.length === 1 ? "call" : "calls"} (limit 50)`);
  for (const r of rooms) {
    const minutes = Math.round((Date.now() / 1000 - Number(r.creationTime)) / 60);
    console.log(`  ${r.name}  ${r.numParticipants} of ${r.maxParticipants} people  ${minutes} min`);
  }
  console.log(`Redis answers: ${await redis("PING")}`);
}

async function end(input = "") {
  // Accepts a code or a whole link, and ignores the encryption key after the #.
  const code = input.split("#")[0].split("/").pop().toLowerCase().replace(/[\s-]/g, "");
  if (!/^[a-z]{12}$/.test(code)) throw new Error("Give the 12-letter code, like kmtp-wqrs-bhdz");
  // Same keys as src/server/store.ts: only hashes of codes are stored.
  const roomId = await redis("GET", `hf:code:${createHash("sha256").update(code).digest("hex")}`);
  if (!roomId) return console.log("No call has this code: it is over, or the host replaced the link.");
  if (await redis("EXISTS", `hf:ended:${roomId}`)) console.log("This call had already ended. Making sure it is closed.");
  // Mark it ended first, so nobody can join while it is being closed (kept 24 h, like the app does).
  await redis("SET", `hf:ended:${roomId}`, "1", "PX", 24 * 60 * 60 * 1000);
  await redis("DEL", `hf:room:${roomId}`);
  const open = (await livekit.listRooms([roomId])).length > 0;
  if (open) await livekit.deleteRoom(roomId);
  console.log(open ? "Ended. Everyone is out and the link is dead." : "Nobody was in it. The link is dead.");
}

const [command = "status", arg] = process.argv.slice(2);
try {
  if (command === "status") await status();
  else if (command === "end") await end(arg);
  else throw new Error("Commands: status, end <code>");
} catch (err) {
  console.error(err.message);
  process.exit(1);
}
