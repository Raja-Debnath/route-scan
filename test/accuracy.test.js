// test/accuracy.test.js
// Copyright (c) 2025 Raja Debnath (https://github.com/Raja-Debnath)
// MIT License

import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { scanProject } from "../src/parsers/express.js";
import { compareRoutes, pct } from "./helpers/compare.js";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const FIXTURES_DIR = path.join(HERE, "fixtures");

const MIN_PRECISION = 0.95;
const MIN_RECALL = 0.90;

function fixtureCases() {
  return fs.readdirSync(FIXTURES_DIR, { withFileTypes: true })
    .filter(entry => entry.isDirectory())
    .map(entry => entry.name)
    .sort();
}

async function scanFixture(name) {
  const dir = path.join(FIXTURES_DIR, name);
  const expected = JSON.parse(fs.readFileSync(path.join(dir, "expected.json"), "utf-8"));
  const routes = await scanProject(dir);
  return { expected, routes, result: compareRoutes(routes, expected) };
}

for (const name of fixtureCases()) {
  test(`fixture: ${name}`, async () => {
    const { expected, routes, result } = await scanFixture(name);

    assert.deepEqual(
      result.fp,
      [],
      `false positives in ${name}:\n  ${result.fp.join("\n  ")}\nscanned:\n  ${routes.map(r => `${r.method} ${r.fullPath}`).join("\n  ")}`
    );

    assert.deepEqual(
      result.fn,
      [],
      `missed routes in ${name}:\n  ${result.fn.join("\n  ")}\nscanned:\n  ${routes.map(r => `${r.method} ${r.fullPath}`).join("\n  ")}`
    );

    // Routes that no mount reaches are reported, but flagged.
    const unmounted = new Set((expected.unmounted ?? []).map(e => `${e.method} ${e.path}`));
    const unregistered = new Set((expected.unregistered ?? []).map(e => `${e.method} ${e.path}`));

    for (const route of routes) {
      const key = `${route.method} ${route.fullPath}`;
      assert.equal(
        Boolean(route.unmounted),
        unmounted.has(key),
        `unmounted flag wrong in ${name}: ${key}${unmounted.has(key) ? " should be flagged" : " should not be flagged"}`
      );
    }

    // The auth a route asks for.
    for (const expectation of expected.auth ?? []) {
      const key = `${expectation.method} ${expectation.path}`;
      const route = routes.find(r => `${r.method} ${r.fullPath}` === key);
      assert.ok(route, `no route for ${key} in ${name}`);
      assert.equal(
        route.auth?.required,
        expectation.required,
        `auth wrong in ${name}: ${key} is ${route.auth?.required}, expected ${expectation.required}`
      );
    }

    // The query params and the headers a route reads.
    for (const expectation of expected.params ?? []) {
      const key = `${expectation.method} ${expectation.path}`;
      const route = routes.find(r => `${r.method} ${r.fullPath}` === key);
      assert.ok(route, `no route for ${key} in ${name}`);

      assert.deepEqual(
        (route.query ?? []).map(q => q.name).sort(),
        (expectation.query ?? []).slice().sort(),
        `query params wrong in ${name}: ${key}`
      );
      assert.deepEqual(
        (route.headers ?? []).map(h => h.name).sort(),
        (expectation.headers ?? []).slice().sort(),
        `headers wrong in ${name}: ${key}`
      );
    }

    for (const route of routes) {
      const key = `${route.method} ${route.fullPath}`;
      assert.equal(
        Boolean(route.unregistered),
        unregistered.has(key),
        `unregistered flag wrong in ${name}: ${key}${unregistered.has(key) ? " should be flagged" : " should not be flagged"}`
      );
    }
  });
}

test("aggregate accuracy meets the publish threshold", async () => {
  let tp = 0, fp = 0, fn = 0;

  for (const name of fixtureCases()) {
    const { result } = await scanFixture(name);
    tp += result.tp.length;
    fp += result.fp.length;
    fn += result.fn.length;
  }

  const precision = tp + fp > 0 ? tp / (tp + fp) : 1;
  const recall = tp + fn > 0 ? tp / (tp + fn) : 1;

  assert.ok(
    precision >= MIN_PRECISION,
    `precision ${pct(precision)}% is below the ${pct(MIN_PRECISION)}% threshold`
  );
  assert.ok(
    recall >= MIN_RECALL,
    `recall ${pct(recall)}% is below the ${pct(MIN_RECALL)}% threshold`
  );
});

test("scan is deterministic", async () => {
  for (const name of fixtureCases()) {
    const dir = path.join(FIXTURES_DIR, name);
    const first = await scanProject(dir);
    const second = await scanProject(dir);
    assert.deepEqual(
      first.map(r => `${r.method} ${r.fullPath}`),
      second.map(r => `${r.method} ${r.fullPath}`),
      `scan of ${name} is not deterministic`
    );
  }
});
