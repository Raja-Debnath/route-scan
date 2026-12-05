// test/builders.test.js
// Copyright (c) 2025 Raja Debnath (https://github.com/Raja-Debnath)
// MIT License

import test from "node:test";
import assert from "node:assert/strict";

import {
  buildPostmanCollection,
  buildBrunoCollection,
  buildOpenApiSpec,
  buildCurlScript,
  buildHttpieScript,
  requestNameFor,
  isAuthLikeRoute,
} from "../src/index.js";

const ROUTES = [
  {
    method: "GET",
    fullPath: "/api/users",
    folder: "Users",
    file: "src/users.routes.js",
    line: 10,
    body: { source: "none", confidence: "none", schema: null, example: null },
  },
  {
    method: "GET",
    fullPath: "/api/users/:id",
    folder: "Users",
    file: "src/users.routes.js",
    line: 12,
    body: { source: "none", confidence: "none", schema: null, example: null },
  },
  {
    method: "POST",
    fullPath: "/api/auth/login",
    folder: "Auth",
    file: "src/auth.routes.js",
    line: 4,
    body: { source: "none", confidence: "none", schema: null, example: null },
  },
  {
    method: "POST",
    fullPath: "/api/users",
    folder: "Users",
    file: "src/users.routes.js",
    line: 20,
    body: { source: "zod", confidence: "high", schema: { type: "object" }, example: { name: "string" } },
  },
];

// ── Postman ───────────────────────────────────────────────────────────────────

test("postman: no collection-level auth, per-request auth only", () => {
  const collection = buildPostmanCollection("demo", ROUTES, { baseUrl: "http://localhost:3000" });

  assert.equal(collection.auth, undefined, "collection must not carry a global auth block");

  const requests = collection.item.flatMap(folder => folder.item);
  const byName = Object.fromEntries(requests.map(r => [r.request.url.raw, r]));

  assert.equal(byName["{{baseUrl}}/api/users"].request.auth.type, "bearer");
  assert.equal(byName["{{baseUrl}}/api/auth/login"].request.auth.type, "noauth");
});

test("postman: body only where a schema was resolved", () => {
  const collection = buildPostmanCollection("demo", ROUTES);
  const requests = collection.item.flatMap(folder => folder.item);

  const withBody = requests.filter(r => r.request.body);
  assert.equal(withBody.length, 1, "exactly one route has a resolved body");
  assert.match(withBody[0].request.body.raw, /"name"/);
});

test("postman: path params become collection variables", () => {
  const collection = buildPostmanCollection("demo", ROUTES);
  const keys = collection.variable.map(v => v.key);
  assert.ok(keys.includes("baseUrl"));
  assert.ok(keys.includes("token"));
  assert.ok(keys.includes("id"));
});

// ── Bruno ─────────────────────────────────────────────────────────────────────

test("bruno: one file per request plus collection and environment", () => {
  const { files } = buildBrunoCollection("demo", ROUTES);

  assert.ok(files["collection.bru"]);
  assert.ok(files["environments/local.bru"]);

  const requestFiles = Object.keys(files).filter(f => f.endsWith(".bru") && f !== "collection.bru" && f !== "environments/local.bru");
  assert.equal(requestFiles.length, ROUTES.length);

  for (const [name, content] of Object.entries(files)) {
    if (name === "environments/local.bru" || name === "bruno.json") continue;
    assert.match(content, /meta \{/, `${name} needs a meta block`);
  }
});

test("bruno: the collection carries a bruno.json", () => {
  const { files } = buildBrunoCollection("demo", ROUTES);

  assert.ok(files["bruno.json"], "bruno.json makes the folder openable in Bruno");

  const config = JSON.parse(files["bruno.json"]);
  assert.equal(config.version, "1");
  assert.equal(config.name, "demo");
  assert.equal(config.type, "collection");
  assert.ok(Array.isArray(config.ignore));
});

test("bruno: auth-like route has no auth, others use the token", () => {
  const { files } = buildBrunoCollection("demo", ROUTES);
  const login = Object.entries(files).find(([, c]) => c.includes("/api/auth/login"))[1];
  const list  = Object.entries(files).find(([, c]) => c.includes("{{baseUrl}}/api/users\n"))[1];

  assert.match(login, /auth: none/);
  assert.match(list, /auth: bearer/);
  assert.match(list, /token: \{\{token\}\}/);
});

test("bruno: the payload lives in its own body:json block", () => {
  const route = { method: "POST", fullPath: "/api/users", folder: "users", body: { example: { name: "string" } } };
  const { files } = buildBrunoCollection("demo", [route]);
  const content = Object.values(files).find(c => c.includes("/api/users"));

  // The request block carries only the flag.
  assert.match(content, /post \{\n {2}url: \{\{baseUrl\}\}\/api\/users\n {2}body: json\n {2}auth: bearer\n\}/);
  // The payload is a separate block.
  assert.match(content, /body:json \{\n {2}\{\n {4}"name": "string"\n {2}\}\n\}/);
});

test("bruno: the credentials live in their own auth:bearer block", () => {
  const route = { method: "GET", fullPath: "/api/users", folder: "users" };
  const { files } = buildBrunoCollection("demo", [route]);
  const content = Object.values(files).find(c => c.includes("/api/users"));

  assert.match(content, /auth: bearer\n\}/);
  assert.match(content, /auth:bearer \{\n {2}token: \{\{token\}\}\n\}/);
});

test("bruno: path params are declared and use Bruno's :name form", () => {
  const route = { method: "GET", fullPath: "/api/users/:id", folder: "users", params: ["id"] };
  const { files } = buildBrunoCollection("demo", [route]);
  const content = Object.values(files).find(c => c.includes("/api/users"));

  assert.match(content, /url: \{\{baseUrl\}\}\/api\/users\/:id/);
  assert.match(content, /params:path \{\n {2}id: \{\{id\}\}\n\}/);
});

test("bruno: a public route carries no auth", () => {
  const route = { method: "GET", fullPath: "/api/v1/public/catalog", folder: "catalog" };
  const { files } = buildBrunoCollection("demo", [route]);
  const content = Object.values(files).find(c => c.includes("/api/v1/public/catalog"));

  assert.match(content, /auth: none/);
  assert.doesNotMatch(content, /auth:bearer/);
});

test("bruno: every request carries a docs block with its source", () => {
  const route = { method: "GET", fullPath: "/api/users", folder: "users", file: "src/users.ts", line: 12 };
  const { files } = buildBrunoCollection("demo", [route]);
  const content = Object.values(files).find(c => c.includes("/api/users"));

  assert.match(content, /docs \{\n {2}GET \/api\/users\n {2}Source: src\/users\.ts:12\n\}/);
});

test("bruno: a route with no schema carries body: none", () => {
  const route = { method: "GET", fullPath: "/api/users", folder: "users" };
  const { files } = buildBrunoCollection("demo", [route]);
  const content = Object.values(files).find(c => c.includes("/api/users"));

  assert.match(content, /body: none/);
});

test("bruno: environment holds baseUrl and token", () => {
  const { files } = buildBrunoCollection("demo", ROUTES, { baseUrl: "http://localhost:8080" });
  assert.match(files["environments/local.bru"], /baseUrl: http:\/\/localhost:8080/);
  assert.match(files["environments/local.bru"], /token:/);
});

// ── OpenAPI ───────────────────────────────────────────────────────────────────

test("openapi: 3.1 document with correct path templates", () => {
  const spec = buildOpenApiSpec("demo", ROUTES);

  assert.equal(spec.openapi, "3.1.0");
  assert.ok(spec.paths["/api/users"]);
  assert.ok(spec.paths["/api/users/{id}"]);
  assert.equal(spec.paths["/api/users"].get.operationId, "getAllUsers");
  assert.equal(spec.paths["/api/users"].post.operationId, "createUser");
});

test("openapi: path parameters are required and in path", () => {
  const spec = buildOpenApiSpec("demo", ROUTES);
  const params = spec.paths["/api/users/{id}"].get.parameters;

  assert.equal(params.length, 1);
  assert.equal(params[0].name, "id");
  assert.equal(params[0].in, "path");
  assert.equal(params[0].required, true);
});

test("openapi: no invented response schemas", () => {
  const spec = buildOpenApiSpec("demo", ROUTES);
  for (const operations of Object.values(spec.paths)) {
    for (const operation of Object.values(operations)) {
      assert.deepEqual(Object.keys(operation.responses), ["200"]);
      assert.equal(operation.responses["200"].description, "Successful response");
      assert.equal(operation.responses["200"].content, undefined);
    }
  }
});

test("openapi: auth-like routes carry no security requirement", () => {
  const spec = buildOpenApiSpec("demo", ROUTES);
  assert.deepEqual(spec.paths["/api/auth/login"].post.security, []);
  assert.deepEqual(spec.paths["/api/users"].get.security, [{ bearerAuth: [] }]);
  assert.equal(spec.components.securitySchemes.bearerAuth.scheme, "bearer");
});

test("openapi: every route appears exactly once", () => {
  const spec = buildOpenApiSpec("demo", ROUTES);
  const operations = Object.entries(spec.paths).flatMap(([p, methods]) =>
    Object.keys(methods).map(m => `${m.toUpperCase()} ${p}`));

  assert.equal(operations.length, ROUTES.length);
  assert.equal(new Set(operations).size, ROUTES.length);
});

// ── curl / httpie ─────────────────────────────────────────────────────────────

test("curl: script is generated with base url and token defaults", () => {
  const script = buildCurlScript("demo", ROUTES, { baseUrl: "http://localhost:3000" });

  assert.match(script, /BASE_URL="\$\{BASE_URL:-http:\/\/localhost:3000\}"/);
  assert.match(script, /TOKEN="\$\{TOKEN:-\}"/);
  assert.match(script, /curl -sS -X GET/);
  assert.match(script, /curl -sS -X POST/);
});

test("curl: path params become shell variables", () => {
  const script = buildCurlScript("demo", ROUTES);
  assert.match(script, /ID="\$\{ID:-\}"/);
  assert.match(script, /\$\{ID\}/);
  // the URL itself must not carry the raw :id placeholder
  assert.doesNotMatch(script, /"\$BASE_URL[^"]*:id/);
});

test("curl: no authorization header on auth-like routes", () => {
  const script = buildCurlScript("demo", ROUTES);
  const loginBlock = script.split("# ── POST /api/auth/login")[1].split("# ──")[0];

  assert.doesNotMatch(loginBlock, /Authorization/);
  assert.match(script.split("# ── GET /api/users ─")[1].split("# ──")[0], /Authorization: Bearer/);
});

test("curl: body only where a schema was resolved", () => {
  const script = buildCurlScript("demo", ROUTES);
  assert.equal(script.match(/-d '/g)?.length, 1);
  assert.match(script, /"name":"string"/);
});

test("httpie: script uses http with the same urls", () => {
  const script = buildHttpieScript("demo", ROUTES);
  assert.match(script, /http GET "\$BASE_URL\/api\/users"/);
  assert.match(script, /Authorization:"Bearer \$TOKEN"/);
});

test("openapi: query and header params are declared", () => {
  const route = {
    method: "GET",
    fullPath: "/api/users/:id",
    folder: "users",
    params: ["id"],
    query: [{ name: "locale" }],
    headers: [{ name: "idempotency-key" }],
  };
  const spec = buildOpenApiSpec("demo", [route]);
  const operation = spec.paths["/api/users/{id}"].get;

  assert.deepEqual(operation.parameters.map(p => [p.name, p.in]), [
    ["id", "path"],
    ["locale", "query"],
    ["idempotency-key", "header"],
  ]);
});

test("curl: query params and headers reach the request", () => {
  const route = {
    method: "GET",
    fullPath: "/api/users",
    folder: "users",
    query: [{ name: "locale" }],
    headers: [{ name: "idempotency-key" }],
  };
  const script = buildCurlScript("demo", [route]);
  const block = script.split("# ── GET /api/users ─")[1].split("# ──")[0];

  assert.match(block, /\?locale=\$\{LOCALE\}/);
  assert.match(block, /-H "idempotency-key: \$\{IDEMPOTENCY_KEY\}"/);
  assert.match(script, /LOCALE="\$\{LOCALE:-\}"/);
});

test("httpie: query params and headers reach the request", () => {
  const route = {
    method: "GET",
    fullPath: "/api/users",
    folder: "users",
    query: [{ name: "locale" }],
    headers: [{ name: "idempotency-key" }],
  };
  const script = buildHttpieScript("demo", [route]);
  const block = script.split("# ── GET /api/users ─")[1].split("# ──")[0];

  assert.match(block, /\?locale=\$\{LOCALE\}/);
  assert.match(block, /idempotency-key:"\$\{IDEMPOTENCY_KEY\}"/);
});

// ── Naming ────────────────────────────────────────────────────────────────────

test("request names read like a human wrote them", () => {
  assert.equal(requestNameFor("GET", "/api/users"), "Get All Users");
  assert.equal(requestNameFor("GET", "/api/users/:id"), "Get Users By Id");
  assert.equal(requestNameFor("POST", "/api/users"), "Create User");
  assert.equal(requestNameFor("POST", "/api/auth/login"), "Login");
  assert.equal(requestNameFor("DELETE", "/api/users/:id"), "Delete User By Id");
});

test("auth-like detection matches any path segment", () => {
  assert.equal(isAuthLikeRoute("/api/v1/auth/login"), true);
  assert.equal(isAuthLikeRoute("/api/users"), false);
});
