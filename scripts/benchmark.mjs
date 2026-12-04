#!/usr/bin/env node
// scripts/benchmark.mjs
// Copyright (c) 2025 Raja Debnath (https://github.com/Raja-Debnath)
// MIT License
//
// Prints route accuracy per fixture and the aggregate.
// Exits non-zero when the aggregate falls below the publish thresholds,
// so CI fails on a regression instead of publishing a worse number.

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { scanProject } from "../src/parsers/express.js";
import { compareRoutes, pct } from "../test/helpers/compare.js";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const FIXTURES_DIR = path.join(HERE, "..", "test", "fixtures");

const MIN_PRECISION = 0.95;
const MIN_RECALL = 0.90;

const args = process.argv.slice(2);
const asJson = args.includes("--json");

function fixtureNames() {
  return fs.readdirSync(FIXTURES_DIR, { withFileTypes: true })
    .filter(entry => entry.isDirectory())
    .map(entry => entry.name)
    .sort();
}

const rows = [];
let tp = 0, fp = 0, fn = 0;
let totalMs = 0;

for (const name of fixtureNames()) {
  const dir = path.join(FIXTURES_DIR, name);
  const expected = JSON.parse(fs.readFileSync(path.join(dir, "expected.json"), "utf-8"));

  const started = process.hrtime.bigint();
  const routes = await scanProject(dir);
  const ms = Number(process.hrtime.bigint() - started) / 1e6;
  totalMs += ms;

  const result = compareRoutes(routes, expected);
  tp += result.tp.length;
  fp += result.fp.length;
  fn += result.fn.length;

  rows.push({
    fixture: name,
    expected: expected.routes?.length ?? 0,
    tp: result.tp.length,
    fp: result.fp.length,
    fn: result.fn.length,
    precision: result.precision,
    recall: result.recall,
    ms: Math.round(ms * 100) / 100,
    falsePositives: result.fp,
    missed: result.fn,
  });
}

const precision = tp + fp > 0 ? tp / (tp + fp) : 1;
const recall = tp + fn > 0 ? tp / (tp + fn) : 1;

if (asJson) {
  console.log(JSON.stringify({
    fixtures: rows,
    aggregate: { tp, fp, fn, precision, recall },
    thresholds: { precision: MIN_PRECISION, recall: MIN_RECALL },
  }, null, 2));
} else {
  console.log("");
  console.log("  route-scan accuracy benchmark");
  console.log("  " + "─".repeat(72));
  console.log(
    "  " + "fixture".padEnd(24) +
    "exp".padStart(5) +
    "tp".padStart(5) +
    "fp".padStart(5) +
    "fn".padStart(5) +
    "prec".padStart(8) +
    "rec".padStart(8) +
    "ms".padStart(8)
  );

  for (const row of rows) {
    console.log(
      "  " + row.fixture.padEnd(24) +
      String(row.expected).padStart(5) +
      String(row.tp).padStart(5) +
      String(row.fp).padStart(5) +
      String(row.fn).padStart(5) +
      `${pct(row.precision)}%`.padStart(8) +
      `${pct(row.recall)}%`.padStart(8) +
      String(row.ms).padStart(8)
    );

    for (const key of row.falsePositives) console.log(`      ✗ false positive: ${key}`);
    for (const key of row.missed) console.log(`      ✗ missed:         ${key}`);
  }

  console.log("  " + "─".repeat(72));
  console.log(
    "  " + "AGGREGATE".padEnd(24) +
    String(tp + fn).padStart(5) +
    String(tp).padStart(5) +
    String(fp).padStart(5) +
    String(fn).padStart(5) +
    `${pct(precision)}%`.padStart(8) +
    `${pct(recall)}%`.padStart(8) +
    String(Math.round(totalMs)).padStart(8)
  );
  console.log("");
  console.log(`  thresholds: precision ≥ ${pct(MIN_PRECISION)}%, recall ≥ ${pct(MIN_RECALL)}%`);
  console.log("");
}

if (precision < MIN_PRECISION || recall < MIN_RECALL) {
  console.error(`  ✗ benchmark failed — precision ${pct(precision)}%, recall ${pct(recall)}%\n`);
  process.exit(1);
}
