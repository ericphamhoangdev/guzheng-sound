// SPDX-License-Identifier: MIT
// Copyright (c) 2026 ericphamhoangdev
//
// Writes a package.json into each build folder so Node treats the ESM build as
// ES modules and the CJS build as CommonJS, regardless of the root "type".
import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");

const targets = [
  ["dist/esm/package.json", { type: "module" }],
  ["dist/cjs/package.json", { type: "commonjs" }]
];

for (const [relPath, contents] of targets) {
  const absPath = resolve(root, relPath);
  mkdirSync(dirname(absPath), { recursive: true });
  writeFileSync(absPath, JSON.stringify(contents, null, 2) + "\n");
  console.log(`wrote ${relPath}`);
}
