// scripts/lint.mjs
// Syntax-check every source file.
//
// Copyright (c) 2025 Raja Debnath (https://github.com/Raja-Debnath)
// MIT License

import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const roots = ["src", "bin", "test", "scripts", "tools"];

const files = [];

const walk = (dir) => {
  let entries;
  try {
    entries = fs.readdirSync(dir, { withFileTypes: true });
  } catch {
    return;
  }

  for (const entry of entries) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      // A fixture is input for the scanner, not code of this project — it may
      // carry syntax Node does not know.
      if (entry.name === "fixtures") continue;
      walk(full);
    } else if (/\.(js|mjs)$/.test(entry.name)) {
      files.push(full);
    }
  }
};

for (const name of roots) walk(path.join(root, name));

let failed = 0;
for (const file of files) {
  try {
    execFileSync(process.execPath, ["--check", file], { stdio: "pipe" });
  } catch (error) {
    failed++;
    console.error(`✖ ${path.relative(root, file)}`);
    console.error(String(error.stderr ?? error.message).trim());
  }
}

console.log(`${files.length - failed}/${files.length} files parse`);
process.exit(failed ? 1 : 0);
