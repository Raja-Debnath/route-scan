// tools/corpus/diff-project.mjs
// Compare the scanner against the ground truth of one project.
//
//   node tools/corpus/diff-project.mjs /path/to/project
//
// Copyright (c) 2025 Raja Debnath (https://github.com/Raja-Debnath)
// MIT License

import path from "node:path";

import { scanProjectReport } from "../../src/index.js";
import { groundTruth } from "./lib.mjs";

const dir = path.resolve(process.argv[2] ?? ".");

const truth = groundTruth(dir);
const report = await scanProjectReport(dir, { includeBodies: false });

const found = new Set(report.routes.map(r => `${path.join(dir, r.file)}:${r.line}`));
const truthKeys = new Set(truth.map(t => `${path.join(dir, t.file)}:${t.line}`));

const missing = truth.filter(t => !found.has(`${path.join(dir, t.file)}:${t.line}`));
const extra = report.routes.filter(r => !truthKeys.has(`${path.join(dir, r.file)}:${r.line}`));

console.log(`${dir}`);
console.log(`  handlers in the source : ${truth.length}`);
console.log(`  routes from the scanner: ${report.routes.length}`);
console.log(`  matched                : ${truth.length - missing.length}`);
console.log(`  missed                 : ${missing.length}`);
console.log(`  reported, not a handler: ${extra.length}`);

if (missing.length) {
  console.log("\nmissed");
  for (const item of missing) {
    console.log(`  ${item.verb.padEnd(6)} ${item.cls.padEnd(28)} ${item.file}:${item.line}`);
  }
}

if (extra.length) {
  console.log("\nreported but not a decorated handler");
  for (const route of extra.slice(0, 25)) {
    console.log(`  ${route.method.padEnd(6)} ${route.fullPath.padEnd(50)} ${route.file}:${route.line}`);
  }
}

if (report.parseErrors.length) {
  console.log(`\nparse errors: ${report.parseErrors.length}`);
  for (const file of report.parseErrors.slice(0, 10)) console.log(`  ${file}`);
}
