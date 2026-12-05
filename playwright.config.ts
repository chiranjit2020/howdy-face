import { defineConfig, devices } from "@playwright/test";

// Two targets:
//   npm run test:e2e        the LAN build (https://localhost:3443, self-hosted LiveKit)
//   npm run test:e2e:cloud  the internet setup (LiveKit Cloud + Upstash, keys from .env.cloud.local)
const cloud = !!process.env.LIVEKIT_URL;
const baseURL = cloud ? "http://localhost:3000" : "https://localhost:3443";

export default defineConfig({
  testDir: "tests/e2e",
  timeout: 90_000,
  workers: 1,
  use: {
    baseURL,
    ignoreHTTPSErrors: !cloud, // self-signed LAN certificate
    permissions: ["camera", "microphone"],
    launchOptions: { args: ["--use-fake-ui-for-media-stream", "--use-fake-device-for-media-stream"] },
  },
  projects: [{ name: "chromium", use: { ...devices["Desktop Chrome"] } }],
  webServer: {
    command: cloud ? "node node_modules/next/dist/bin/next start -p 3000" : "node server.mjs",
    url: baseURL,
    ignoreHTTPSErrors: !cloud,
    reuseExistingServer: true,
    timeout: 60_000,
  },
});
