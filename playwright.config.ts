import { defineConfig, devices } from "@playwright/test";

// Three targets:
//   npm run test:e2e        the LAN build (https://localhost:3443, self-hosted LiveKit)
//   npm run test:e2e:cloud  the internet setup (LiveKit Cloud + Upstash, keys from .env.cloud.local)
//   npm run test:e2e:prod   the live site (https://face.chiranjitkarmakar.com, or HF_E2E_URL), no local server
const deployed =
  process.env.HF_E2E_URL ?? (process.env.npm_lifecycle_event === "test:e2e:prod" ? "https://face.chiranjitkarmakar.com" : undefined);
const cloud = !!process.env.LIVEKIT_URL;
const baseURL = deployed ?? (cloud ? "http://localhost:3000" : "https://localhost:3443");
const selfSigned = !deployed && !cloud; // only the LAN build uses a self-signed certificate

export default defineConfig({
  testDir: "tests/e2e",
  timeout: 90_000,
  workers: 1,
  use: {
    baseURL,
    ignoreHTTPSErrors: selfSigned,
    permissions: ["camera", "microphone"],
    launchOptions: { args: ["--use-fake-ui-for-media-stream", "--use-fake-device-for-media-stream"] },
  },
  projects: [{ name: "chromium", use: { ...devices["Desktop Chrome"] } }],
  webServer: deployed
    ? undefined
    : {
        command: cloud ? "node node_modules/next/dist/bin/next start -p 3000" : "node server.mjs",
        url: baseURL,
        ignoreHTTPSErrors: selfSigned,
        reuseExistingServer: true,
        timeout: 60_000,
      },
});
