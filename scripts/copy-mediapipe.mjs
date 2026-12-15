// Copies MediaPipe's WebAssembly runtime (used by the call's "Touch up" effect) into
// public/mediapipe/wasm, so browsers load it from this site instead of a CDN. Runs after
// `npm install`; the copied files are not committed (they come from the lockfile's version).
import { cpSync, existsSync } from "node:fs";
import path from "node:path";

const root = path.resolve(import.meta.dirname, "..");
const from = path.join(root, "node_modules/@mediapipe/tasks-vision/wasm");
const to = path.join(root, "public/mediapipe/wasm");

if (existsSync(from)) {
  cpSync(from, to, { recursive: true });
  console.log("MediaPipe wasm copied to public/mediapipe/wasm");
} else {
  console.warn("MediaPipe wasm not found; the Touch up effect will be unavailable");
}
