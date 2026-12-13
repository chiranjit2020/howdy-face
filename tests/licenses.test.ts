import { readFileSync } from "node:fs";
import { expect, it } from "vitest";
// @ts-expect-error -- a plain script without type declarations
import { runtimePackages as list } from "../scripts/licenses.mjs";

const runtimePackages = list as () => { name: string; version: string }[];

it("lists every runtime package's licence (run `npm run licenses` if this fails)", () => {
  const text = readFileSync("public/licenses.txt", "utf8");
  const missing = runtimePackages().filter((p) => !text.includes(`\n${p.name} ${p.version} (`));
  expect(missing.map((p) => `${p.name} ${p.version}`)).toEqual([]);
});
