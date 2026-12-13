// Writes public/licenses.txt: the notices of the open-source packages HowdyFace runs on (MIT and
// Apache-2.0 ask for their text to travel with copies). Run `npm run licenses` after changing a
// dependency; tests/licenses.test.ts fails when the file is out of date.
import { existsSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";

const root = path.resolve(import.meta.dirname, "..");

/** Runtime packages from the lockfile, so every computer produces the same list. */
export function runtimePackages() {
  const { packages } = JSON.parse(readFileSync(path.join(root, "package-lock.json"), "utf8"));
  return Object.entries(packages)
    // Optional ones are per-platform binaries for the build machine; they never reach a browser.
    .filter(([dir, p]) => dir && !p.dev && !p.optional && !p.devOptional && !p.peer)
    .map(([dir, p]) => ({ dir, name: dir.split("node_modules/").pop(), version: p.version, license: p.license ?? "see text" }))
    .sort((a, b) => (a.name + a.version < b.name + b.version ? -1 : 1));
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const blocks = runtimePackages().map((p) => {
    const dir = path.join(root, p.dir);
    const files = existsSync(dir) ? readdirSync(dir).filter((f) => /^(licen[cs]e|notice|copying)/i.test(f)).sort() : [];
    const text = files.map((f) => readFileSync(path.join(dir, f), "utf8").replace(/\r\n/g, "\n").trim()).join("\n\n");
    return `${p.name} ${p.version} (${p.license})\n\n${text || "The package ships no licence file; its licence is the one named above."}`;
  });
  const rule = `\n\n${"-".repeat(72)}\n\n`;
  writeFileSync(path.join(root, "public/licenses.txt"), ["Open-source software used by HowdyFace", ...blocks].join(rule) + "\n");
  console.log(`${blocks.length} packages`);
}
