// LAN prototype server.
//   node server.mjs        production build (run `next build` first; `npm run lan` does both)
//   node server.mjs --dev  development mode with hot reload
//
// One HTTPS origin serves the Next.js app AND proxies LiveKit signaling (/rtc),
// because browsers only allow camera/mic on secure origins and an https page
// may not open a plain ws:// connection. Media itself flows over UDP directly
// between browsers and the LiveKit process (DTLS-SRTP), not through this proxy.
import { spawn } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import https from "node:https";
import http from "node:http";
import net from "node:net";
import path from "node:path";
import next from "next";

const root = import.meta.dirname;
const dev = process.argv.includes("--dev");
const lanDir = path.join(root, ".lan");

// Minimal .env.local reader for the values this file needs (Next loads it for app code).
const envFile = path.join(root, ".env.local");
if (!existsSync(envFile) || !existsSync(path.join(lanDir, "cert.pem"))) {
  console.error("Missing .env.local or certificate. Run `npm run setup:lan` first.");
  process.exit(1);
}
for (const line of readFileSync(envFile, "utf8").split(/\r?\n/)) {
  const m = line.match(/^([A-Z0-9_]+)=(.*)$/);
  if (m && process.env[m[1]] === undefined) process.env[m[1]] = m[2];
}
const port = Number(process.env.PORT ?? 3443);
const lanHost = process.env.LAN_HOST ?? "localhost";
const LIVEKIT_HOST = "127.0.0.1";
const LIVEKIT_PORT = 7880;

// ---------- Start LiveKit as a child process ----------
const exe = path.join(lanDir, "livekit", process.platform === "win32" ? "livekit-server.exe" : "livekit-server");
const livekit = spawn(exe, ["--config", path.join(lanDir, "livekit.yaml")], { stdio: ["ignore", "pipe", "pipe"] });
const prefix = (chunk) => chunk.toString().split(/\r?\n/).filter(Boolean).map((l) => `[livekit] ${l}`).join("\n");
livekit.stdout.on("data", (c) => console.log(prefix(c)));
livekit.stderr.on("data", (c) => console.log(prefix(c)));
livekit.on("exit", (code) => {
  console.error(`[livekit] exited with code ${code}`);
  process.exit(1);
});
const shutdown = () => {
  livekit.kill();
  process.exit(0);
};
process.on("SIGINT", shutdown);
process.on("SIGTERM", shutdown);

// ---------- Next.js ----------
const app = next({ dev, dir: root, hostname: lanHost, port });
await app.prepare();
const handle = app.getRequestHandler();
const nextUpgrade = typeof app.getUpgradeHandler === "function" ? app.getUpgradeHandler() : null;

const isLiveKitPath = (url = "") => url === "/rtc" || url.startsWith("/rtc/") || url.startsWith("/rtc?");

function proxyHttp(req, res) {
  const upstream = http.request(
    { host: LIVEKIT_HOST, port: LIVEKIT_PORT, method: req.method, path: req.url, headers: req.headers },
    (up) => {
      res.writeHead(up.statusCode ?? 502, up.headers);
      up.pipe(res);
    },
  );
  upstream.on("error", () => {
    if (!res.headersSent) res.writeHead(502);
    res.end();
  });
  req.pipe(upstream);
}

// Raw TCP passthrough of the WebSocket upgrade: replay the request head, then pipe both ways.
function proxyUpgrade(req, socket, head) {
  const upstream = net.connect(LIVEKIT_PORT, LIVEKIT_HOST, () => {
    const lines = [`${req.method} ${req.url} HTTP/1.1`];
    for (let i = 0; i < req.rawHeaders.length; i += 2) lines.push(`${req.rawHeaders[i]}: ${req.rawHeaders[i + 1]}`);
    upstream.write(lines.join("\r\n") + "\r\n\r\n");
    if (head?.length) upstream.write(head);
    upstream.pipe(socket);
    socket.pipe(upstream);
  });
  const close = () => {
    upstream.destroy();
    socket.destroy();
  };
  upstream.on("error", close);
  socket.on("error", close);
}

const server = https.createServer(
  { cert: readFileSync(path.join(lanDir, "cert.pem")), key: readFileSync(path.join(lanDir, "key.pem")) },
  (req, res) => {
    if (isLiveKitPath(req.url)) return proxyHttp(req, res);
    // Overwrite (never append) so clients cannot spoof the address used for rate limiting.
    req.headers["x-forwarded-for"] = req.socket.remoteAddress ?? "unknown";
    handle(req, res);
  },
);
server.on("upgrade", (req, socket, head) => {
  if (isLiveKitPath(req.url)) return proxyUpgrade(req, socket, head);
  if (nextUpgrade) return nextUpgrade(req, socket, head);
  socket.destroy();
});

server.listen(port, "0.0.0.0", () => {
  console.log(`\nHowdy Face LAN prototype (${dev ? "dev" : "production"} mode)`);
  console.log(`  This computer: https://localhost:${port}`);
  console.log(`  Other devices: https://${lanHost}:${port}`);
  console.log("  Expect a certificate warning on first visit (self-signed). Accept it once per device.\n");
});
