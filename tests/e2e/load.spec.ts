import { execFile } from "node:child_process";
import { writeFileSync } from "node:fs";
import { promisify } from "node:util";
import { expect, test, type BrowserContext, type Page } from "@playwright/test";

/**
 * Phase 10 load tests, run by hand with HF_LOAD=1 (commands and results: PERFORMANCE.md).
 * - Full meeting: on the LAN build with its own LiveKit server. Twelve people behind one internet
 *   connection lose packets on the way to LiveKit Cloud, which says nothing about HowdyFace.
 * - Broadcast: on LiveKit Cloud. Uses about 80 LiveKit minutes and never more than 63 of the free
 *   plan's 100 connections, so live calls keep working.
 */
test.skip(!process.env.HF_LOAD, "load test only (HF_LOAD=1)");

const run = promisify(execFile);

async function debugPage(ctx: BrowserContext): Promise<Page> {
  await ctx.addInitScript(() => localStorage.setItem("hf:debug", "1"));
  return ctx.newPage();
}

async function joinAs(page: Page, name: string) {
  await page.getByLabel("Your name").fill(name);
  const t = Date.now();
  await page.getByRole("button", { name: "Join now" }).click();
  await expect(page.locator('[data-connection="connected"]')).toBeVisible({ timeout: 30_000 });
  return Date.now() - t;
}

function guestLink(hostUrl: string) {
  const url = new URL(hostUrl);
  const f = new URLSearchParams(url.hash.slice(1));
  return `${url.origin}/${f.get("i")!.replace(/(.{4})(?=.)/g, "$1-")}#k=${f.get("k")}`;
}

interface Seen {
  id: string;
  frames: number;
  sound: number;
  lost: number;
  packets: number;
  width: number;
}

/** Decoded picture and sound per other person, as this page really received it. */
const seen = (page: Page): Promise<Seen[]> =>
  page.evaluate(async () => {
    type Pub = { track?: { receiver?: RTCRtpReceiver } };
    type Room = { remoteParticipants: Map<string, { identity: string; trackPublications: Map<string, Pub> }> };
    const out = [];
    for (const p of (window as unknown as { hfRoom: Room }).hfRoom.remoteParticipants.values()) {
      const one = { id: p.identity, frames: 0, sound: 0, lost: 0, packets: 0, width: 0 };
      for (const pub of p.trackPublications.values())
        (await pub.track?.receiver?.getStats())?.forEach((s) => {
          if (s.type !== "inbound-rtp") return;
          one.lost += s.packetsLost ?? 0;
          one.packets += s.packetsReceived ?? 0;
          if (s.kind === "video") {
            one.frames += s.framesDecoded ?? 0;
            one.width = s.frameWidth ?? 0;
          } else one.sound += s.totalAudioEnergy ?? 0;
        });
      out.push(one);
    }
    return out;
  });

/**
 * A tiny moving picture (160×120, 10 fps) as everyone's camera. Twelve browsers sending 720p need
 * more computer than one PC has, and would measure the PC instead of the call.
 */
function smallCamera(path: string) {
  const [w, h, frames] = [160, 120, 10];
  const parts: Buffer[] = [Buffer.from(`YUV4MPEG2 W${w} H${h} F10:1 Ip A1:1 C420jpeg\n`)];
  for (let f = 0; f < frames; f++) {
    const y = Buffer.alloc(w * h);
    for (let i = 0; i < y.length; i++) y[i] = ((i % w) + f * 16) % 256;
    parts.push(Buffer.from("FRAME\n"), y, Buffer.alloc((w * h) / 2, 128));
  }
  writeFileSync(path, Buffer.concat(parts));
  return path;
}

async function endCall(host: Page) {
  await host.mouse.move(300, 300);
  await host.getByRole("button", { name: "More" }).click();
  await host.getByRole("menuitem", { name: "End call for everyone" }).click();
  await host.getByRole("button", { name: "End for everyone" }).click();
  await expect(host.getByRole("heading", { name: "This call has ended" })).toBeVisible({ timeout: 20_000 });
}

test("a full meeting: 12 people see and hear each other, the 13th is told it is full", async ({ playwright }) => {
  test.skip(!!process.env.LIVEKIT_URL, "runs on the LAN build");
  test.setTimeout(420_000);
  const camera = smallCamera(test.info().outputPath("camera.y4m"));
  const browser = await playwright.chromium.launch({
    args: ["--use-fake-ui-for-media-stream", "--use-fake-device-for-media-stream", `--use-file-for-fake-video-capture=${camera}`],
  });
  const FULL = 12;
  const pages: Page[] = [];
  const joinMs: number[] = [];
  let link = "/";
  for (let i = 0; i < FULL; i++) {
    const page = await debugPage(await browser.newContext({ viewport: { width: 640, height: 480 } }));
    await page.goto(link);
    if (i === 0) await page.getByRole("button", { name: "Start a call" }).click();
    joinMs.push(await joinAs(page, `Person ${i + 1}`));
    if (i === 0) link = guestLink(page.url());
    pages.push(page);
  }
  for (const p of pages) await expect(p.getByLabel(`${FULL} people`)).toBeVisible({ timeout: 30_000 });

  const late = await (await browser.newContext()).newPage();
  await late.goto(link);
  await late.getByLabel("Your name").fill("Thirteenth");
  await late.getByRole("button", { name: "Join now" }).click();
  await expect(late.getByText("This call is full")).toBeVisible({ timeout: 30_000 });
  await late.close();

  await pages[0]!.waitForTimeout(15_000); // let the picture sizes settle
  const before = await Promise.all(pages.map(seen));
  const seconds = 20;
  await pages[0]!.waitForTimeout(seconds * 1000);
  const after = await Promise.all(pages.map(seen));

  const fps: number[] = [];
  let heard = 0;
  let lost = 0;
  let packets = 0;
  after.forEach((list, i) =>
    list.forEach((x) => {
      const a = before[i]!.find((y) => y.id === x.id);
      if (!a) return;
      fps.push((x.frames - a.frames) / seconds);
      if (x.sound > a.sound) heard++;
      lost += x.lost - a.lost;
      packets += x.packets - a.packets;
    }),
  );
  fps.sort((a, b) => a - b);
  joinMs.sort((a, b) => a - b);
  const pairs = FULL * (FULL - 1);
  const mid = (l: number[]) => l[Math.floor(l.length / 2)]!;
  console.log(
    [
      "",
      `Full meeting, ${FULL} browsers on one PC`,
      `Join time: median ${mid(joinMs)} ms, slowest ${joinMs.at(-1)} ms`,
      `Picture moving: ${fps.filter((f) => f > 0.5).length} of ${pairs} pairs; median ${mid(fps).toFixed(1)} fps, lowest ${fps[0]!.toFixed(1)} fps`,
      `Sound decoded: ${heard} of ${pairs} pairs`,
      `Packets lost: ${((100 * lost) / Math.max(1, lost + packets)).toFixed(2)}%`,
      `Picture widths received: ${[...new Set(after.flat().map((x) => x.width))].sort((a, b) => a - b).join(", ")}`,
      "",
    ].join("\n"),
  );
  await endCall(pages[0]!);
  for (const p of pages.slice(1)) await expect(p.getByRole("heading", { name: "This call has ended" })).toBeVisible({ timeout: 20_000 });

  await browser.close();

  expect(heard).toBe(pairs);
  expect(fps.filter((f) => f > 0.5).length).toBe(pairs);
});

test("a broadcast keeps running for real viewers while simulated viewers pile in", async ({ browser }) => {
  // LiveKit's own command line tool (github.com/livekit/livekit-cli) plays the crowd.
  const lk = process.env.HF_LK;
  test.skip(!process.env.LIVEKIT_URL, "runs on LiveKit Cloud");
  test.skip(!lk, "set HF_LK to the path of LiveKit's lk tool");
  test.setTimeout(300_000);
  const CROWD = Math.min(Number(process.env.HF_CROWD ?? 45), 60);

  const host = await debugPage(await browser.newContext({ viewport: { width: 1280, height: 720 } }));
  await host.goto("/");
  await host.getByText("Broadcast", { exact: true }).click();
  await host.getByRole("button", { name: "Start a call" }).click();
  await joinAs(host, "Hana Host");
  const link = guestLink(host.url());
  const viewers: Page[] = [];
  for (let i = 0; i < 2; i++) {
    const v = await debugPage(await browser.newContext({ viewport: { width: 1280, height: 720 } }));
    await v.goto(link);
    await joinAs(v, `Viewer ${i + 1}`);
    viewers.push(v);
  }
  await host.waitForTimeout(10_000);

  const roomId = /\/r\/([A-Za-z0-9_-]{22})/.exec(host.url())![1]!;
  // The 5x5 layout makes the crowd take the smallest picture: 45 full-size streams would fill
  // this PC's own internet connection. Keys come from the environment (LIVEKIT_URL, LIVEKIT_API_KEY, LIVEKIT_API_SECRET), never the command line.
  const crowd = run(lk!, ["perf", "load-test", "--room", roomId, "--subscribers", String(CROWD), "--num-per-second", "5", "--layout", "5x5", "--duration", "60s", "--yes"], {
    env: { ...process.env, LIVEKIT_LEGACY_AUTH: "1", NO_COLOR: "1" },
    maxBuffer: 16 * 1024 * 1024,
  }).then(
    (r) => r.stdout + r.stderr,
    (e: Error & { stdout?: string; stderr?: string }) => `FAILED ${e.message}\n${e.stdout}${e.stderr}`,
  );

  await expect(host.getByLabel(`${CROWD + 3} people`)).toBeVisible({ timeout: 45_000 });
  const before = await Promise.all(viewers.map(seen));
  await host.waitForTimeout(20_000);
  const after = await Promise.all(viewers.map(seen));
  const hostId = (x: Seen) => x.id.startsWith("host_");
  const rates = after.map((l, i) => {
    const b = l.find(hostId)!;
    const a = before[i]!.find(hostId)!;
    return { fps: (b.frames - a.frames) / 20, width: b.width, lost: b.lost - a.lost, heard: b.sound > a.sound };
  });
  // Keep the summary, not a line per subscribed track.
  const report = (await crowd).split("\n").filter((l) => !l.startsWith("subscribed to track")).join("\n");
  console.log(`\nBroadcast with ${CROWD} simulated and 2 real viewers\nReal viewers: ${JSON.stringify(rates)}\n${report}`);
  await endCall(host);

  for (const r of rates) {
    expect(r.heard).toBe(true);
    expect(r.fps).toBeGreaterThan(5);
  }
  expect(report).not.toContain("FAILED");
});
