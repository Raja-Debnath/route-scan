// test/bruno-format.test.js
// Every generated .bru file must parse with Bruno's own language parser.
//
// A file Bruno cannot read is a file the user cannot open — and the failure
// shows up as a red marker in their editor, not as an error on our side.
//
// Copyright (c) 2025 Raja Debnath (https://github.com/Raja-Debnath)
// MIT License

import assert from "node:assert/strict";
import { test } from "node:test";

import bruModule from "@usebruno/lang/v2/src/bruToJson.js";
import collectionModule from "@usebruno/lang/v2/src/collectionBruToJson.js";
import envModule from "@usebruno/lang/v2/src/envToJson.js";

import { buildBrunoCollection } from "../src/builders/bruno.js";

const bruToJson = typeof bruModule === "function" ? bruModule : bruModule.bruToJson;
const collectionBruToJson = typeof collectionModule === "function"
  ? collectionModule
  : collectionModule.collectionBruToJson;
const envToJson = typeof envModule === "function" ? envModule : envModule.envToJson;

const ROUTES = [
  {
    method: "GET",
    fullPath: "/api/users",
    folder: "users",
    file: "src/routes/users.ts",
    line: 10,
  },
  {
    method: "GET",
    fullPath: "/api/users/:id",
    folder: "users",
    params: ["id"],
    file: "src/routes/users.ts",
    line: 20,
  },
  {
    method: "POST",
    fullPath: "/api/users",
    folder: "users",
    body: { example: { name: "string", age: 0 } },
    file: "src/routes/users.ts",
    line: 30,
  },
  {
    method: "DELETE",
    fullPath: "/api/users/:id",
    folder: "users",
    params: ["id"],
    file: "src/routes/users.ts",
    line: 40,
  },
  {
    method: "ALL",
    fullPath: "/api/anything",
    folder: "misc",
    file: "src/routes/misc.ts",
    line: 50,
  },
  {
    method: "POST",
    fullPath: "/api/auth/login",
    folder: "auth",
    file: "src/routes/auth.ts",
    line: 60,
  },
];

test("bruno: every generated file parses with Bruno's language parser", () => {
  const { files } = buildBrunoCollection("demo", ROUTES);

  for (const [name, content] of Object.entries(files)) {
    if (name === "bruno.json") {
      assert.doesNotThrow(() => JSON.parse(content), `${name} is not valid JSON`);
      continue;
    }

    if (name === "collection.bru") {
      assert.doesNotThrow(() => collectionBruToJson(content), `${name} does not parse`);
      continue;
    }

    if (name.startsWith("environments/")) {
      assert.doesNotThrow(() => envToJson(content), `${name} does not parse`);
      continue;
    }

    assert.doesNotThrow(() => bruToJson(content), `${name} does not parse`);
  }
});

test("bruno: a request block carries no braces", () => {
  const { files } = buildBrunoCollection("demo", ROUTES);
  const request = Object.entries(files).find(([name]) => name.startsWith("users/"))[1];

  // The url, the body type and the auth type are single-line values. A brace
  // on the line of a value makes the whole file unparseable.
  const block = request.match(/^(get|post|put|delete|patch|options|head) \{[\s\S]*?\n\}/m)[0];
  for (const line of block.split("\n").slice(1, -1)) {
    // A value may hold a variable, but it may not open a block — the grammar
    // reads a value as a single line.
    assert.doesNotMatch(line, /:\s*\S+\s*\{$/, `a value may not open a block: ${line.trim()}`);
  }
});

test("bruno: a custom method uses the http block", () => {
  const { files } = buildBrunoCollection("demo", ROUTES);
  const custom = Object.entries(files).find(([name]) => name.startsWith("misc/"))[1];

  assert.match(custom, /http \{\n {2}method: ALL\n/);
  assert.doesNotThrow(() => bruToJson(custom));
});
