// test/cli.test.js
// Copyright (c) 2025 Raja Debnath (https://github.com/Raja-Debnath)
// MIT License

import { test } from "node:test";
import assert from "node:assert/strict";

import { parseArgs } from "../src/utils/helpers.js";

test("every documented flag reaches the flag object", () => {
  const { flags } = parseArgs([
    "--format", "bruno",
    "--out", "/tmp/out",
    "--port", "8080",
    "--base-url", "http://example.test",
    "--json",
    "--quiet",
    "--verbose",
    "--no-color",
    "--no-bodies",
    "--include-optional",
    "--no-orphans",
    "--base", "main",
    "--head", "feature",
    "--include-worktree",
    "--fail-on-breaking",
  ]);

  assert.equal(flags.format, "bruno");
  assert.equal(flags.out, "/tmp/out");
  assert.equal(flags.port, 8080);
  assert.equal(flags.baseUrl, "http://example.test");
  assert.equal(flags.json, true);
  assert.equal(flags.quiet, true);
  assert.equal(flags.verbose, true);
  assert.equal(flags.noBodies, true);
  assert.equal(flags.includeOptional, true);
  assert.equal(flags.skipOrphans, true);
  assert.equal(flags.base, "main");
  assert.equal(flags.head, "feature");
  assert.equal(flags.includeWorktree, true);
  assert.equal(flags.failOnBreaking, true);
});

test("no-color is read", () => {
  const { flags } = parseArgs(["--no-color"]);
  assert.equal(flags.noColor, true);
});

test("the diff subcommand is recognised", () => {
  const { command, projectPath } = parseArgs(["diff", "./api", "--base", "main"]);
  assert.equal(command, "diff");
  assert.equal(projectPath, "./api");
  assert.equal(parseArgs(["diff"]).projectPath, ".");
});

test("an unknown flag is a usage error", () => {
  assert.throws(() => parseArgs(["--nope"]), /nope/);
});

test("an invalid port is a usage error", () => {
  assert.throws(() => parseArgs(["--port", "abc"]), /--port/);
  assert.throws(() => parseArgs(["--port", "0"]), /--port/);
  assert.throws(() => parseArgs(["--port", "70000"]), /--port/);
});

test("an unknown format is a usage error", () => {
  assert.throws(() => parseArgs(["--format", "swagger"]), /--format/);
});

test("an extra positional argument is a usage error", () => {
  assert.throws(() => parseArgs(["one", "two"]), /Unexpected argument/);
});
