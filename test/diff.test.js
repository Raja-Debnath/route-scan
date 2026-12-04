// test/diff.test.js
// Copyright (c) 2025 Raja Debnath (https://github.com/Raja-Debnath)
// MIT License

import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { execFileSync } from "node:child_process";

import { diffProject } from "../src/diff/scan-diff.js";
import { diffRouteSets, exactKey, templateKey } from "../src/diff/engine.js";
import { formatChanges, toJson } from "../src/diff/format.js";

// ── Helpers ───────────────────────────────────────────────────────────────────

const GIT_ENV = {
  ...process.env,
  GIT_AUTHOR_NAME: "test",
  GIT_AUTHOR_EMAIL: "test@example.com",
  GIT_COMMITTER_NAME: "test",
  GIT_COMMITTER_EMAIL: "test@example.com",
};

function git(repo, args) {
  return execFileSync("git", args, { cwd: repo, encoding: "utf-8", env: GIT_ENV });
}

function write(repo, relPath, content) {
  const target = path.join(repo, relPath);
  fs.mkdirSync(path.dirname(target), { recursive: true });
  fs.writeFileSync(target, content);
}

function commit(repo, message) {
  git(repo, ["add", "-A"]);
  git(repo, ["commit", "-m", message]);
}

const APP = `
import express from "express";
import userRouter from "./routes/users.js";

const app = express();
app.use("/api", userRouter);
export default app;
`;

const ROUTER = (routes) => `
import express from "express";
const router = express.Router();
${routes}
export default router;
`;

/**
 * A throwaway git repository with an API on `main` and a change on `feature`.
 */
function makeRepo(headRoutes, extraFiles = {}) {
  const repo = fs.mkdtempSync(path.join(os.tmpdir(), "route-scan-diff-"));

  git(repo, ["init", "-q", "-b", "main", "."]);
  write(repo, "package.json", '{ "name": "demo", "type": "module" }\n');
  write(repo, "src/app.js", APP);
  write(repo, "src/routes/users.js", ROUTER(headRoutes.base));
  commit(repo, "base");

  git(repo, ["checkout", "-q", "-b", "feature"]);
  write(repo, "src/routes/users.js", ROUTER(headRoutes.head));
  for (const [rel, content] of Object.entries(extraFiles)) write(repo, rel, content);
  commit(repo, "feature");

  return repo;
}

const BASE_ROUTES = `
router.get("/users", (req, res) => res.json([]));
router.get("/users/:id", (req, res) => res.json({}));
router.post("/users", (req, res) => res.json({}));
router.delete("/users/:id", (req, res) => res.json({}));
`;

function changeOf(result, method, routePath) {
  return result.changes.find(c => c.method === method && c.path === routePath);
}

// ── Tests ─────────────────────────────────────────────────────────────────────

test("diff: an added route is reported as added", async () => {
  const repo = makeRepo({
    base: BASE_ROUTES,
    head: BASE_ROUTES + `\nrouter.get("/orders", (req, res) => res.json([]));\n`,
  });

  const result = await diffProject(repo, { base: "main", head: "feature" });
  const change = changeOf(result, "GET", "/api/orders");

  assert.ok(change, "the added route should be reported");
  assert.equal(change.type, "added");
  assert.equal(change.breaking, false);
});

test("diff: a removed route is reported as breaking", async () => {
  const repo = makeRepo({
    base: BASE_ROUTES + `\nrouter.get("/legacy", (req, res) => res.json([]));\n`,
    head: BASE_ROUTES,
  });

  const result = await diffProject(repo, { base: "main", head: "feature" });
  const change = changeOf(result, "GET", "/api/legacy");

  assert.ok(change);
  assert.equal(change.type, "removed");
  assert.equal(change.breaking, true);
  assert.equal(change.severity, "breaking");
});

test("diff: a renamed path parameter is a breaking change", async () => {
  const repo = makeRepo({
    base: BASE_ROUTES,
    head: BASE_ROUTES.replace("/users/:id", "/users/:userId"),
  });

  const result = await diffProject(repo, { base: "main", head: "feature" });
  const change = changeOf(result, "GET", "/api/users/:userId");

  assert.ok(change);
  assert.equal(change.type, "changed");
  assert.equal(change.breaking, true);
  assert.match(change.reasons.join(" "), /parameter renamed/);
});

test("diff: a changed parameter count is a breaking change", async () => {
  const repo = makeRepo({
    base: BASE_ROUTES,
    head: BASE_ROUTES.replace("/users/:id", "/users/:id/:sub"),
  });

  const result = await diffProject(repo, { base: "main", head: "feature" });
  const change = changeOf(result, "GET", "/api/users/:id/:sub");

  assert.ok(change);
  assert.equal(change.breaking, true);
  assert.match(change.reasons.join(" "), /parameter count changed/);
});

test("diff: a new required body field is a breaking change", async () => {
  const routerWith = (schema) => `
import express from "express";
const router = express.Router();

const CreateUserSchema = ${schema};

router.post("/users", (req, res) => {
  const body = CreateUserSchema.parse(req.body);
  res.json(body);
});

export default router;
`;

  const repo = fs.mkdtempSync(path.join(os.tmpdir(), "route-scan-body-"));
  git(repo, ["init", "-q", "-b", "main", "."]);
  write(repo, "package.json", '{ "name": "demo", "type": "module" }\n');
  write(repo, "src/app.js", APP);
  write(repo, "src/routes/users.js", routerWith(`{
  type: "object",
  properties: { name: { type: "string" } },
  required: ["name"],
}`));
  commit(repo, "base");

  git(repo, ["checkout", "-q", "-b", "feature"]);
  write(repo, "src/routes/users.js", routerWith(`{
  type: "object",
  properties: { name: { type: "string" }, email: { type: "string" } },
  required: ["name", "email"],
}`));
  commit(repo, "feature");

  const result = await diffProject(repo, { base: "main", head: "feature" });
  const change = changeOf(result, "POST", "/api/users");

  assert.ok(change, "the changed route should be reported");
  assert.match(change.reasons.join(" "), /required body field added: email/);
  assert.equal(change.breaking, true);
});

test("diff: an auth guard added to a route is a breaking change", async () => {
  const repo = makeRepo({
    base: `
router.get("/users", (req, res) => res.json([]));
`,
    head: `
router.get("/users", requireAuth, (req, res) => res.json([]));
`,
  });

  const result = await diffProject(repo, { base: "main", head: "feature" });
  const change = changeOf(result, "GET", "/api/users");

  assert.ok(change);
  assert.match(change.reasons.join(" "), /auth requirement added/);
  assert.equal(change.breaking, true);
});

test("diff: a method removed from a path is a breaking change", async () => {
  const repo = makeRepo({
    base: `
router.get("/users", (req, res) => res.json([]));
router.post("/users", (req, res) => res.json({}));
`,
    head: `
router.get("/users", (req, res) => res.json([]));
`,
  });

  const result = await diffProject(repo, { base: "main", head: "feature" });
  const change = changeOf(result, "POST", "/api/users");

  assert.ok(change);
  assert.equal(change.breaking, true);
  assert.match(change.reasons.join(" "), /method removed/);
});

test("diff: the merge base is used, so base-branch commits are not reported", async () => {
  const repo = makeRepo({
    base: BASE_ROUTES,
    head: BASE_ROUTES + `\nrouter.get("/orders", (req, res) => res.json([]));\n`,
  });

  // A commit that lands on main after the branch was created.
  git(repo, ["checkout", "-q", "main"]);
  write(repo, "src/routes/users.js", ROUTER(BASE_ROUTES + `\nrouter.get("/reports", (req, res) => res.json([]));\n`));
  commit(repo, "main moves on");

  const result = await diffProject(repo, { base: "main", head: "feature" });

  assert.ok(result.context.mergeBase, "a merge base should be resolved");
  assert.equal(changeOf(result, "GET", "/api/reports"), undefined, "base-only routes are not changes");
  assert.ok(changeOf(result, "GET", "/api/orders"), "branch-only routes are still changes");
});

test("diff: the repository working tree is left untouched", async () => {
  const repo = makeRepo({
    base: BASE_ROUTES,
    head: BASE_ROUTES + `\nrouter.get("/orders", (req, res) => res.json([]));\n`,
  });

  const before = git(repo, ["status", "--porcelain"]);
  await diffProject(repo, { base: "main", head: "feature" });
  const after = git(repo, ["status", "--porcelain"]);

  assert.equal(after, before);
  assert.equal(after.trim(), "");
});

test("diff: the json report has a stable shape", async () => {
  const repo = makeRepo({
    base: BASE_ROUTES,
    head: BASE_ROUTES.replace("/users/:id", "/users/:userId"),
  });

  const result = await diffProject(repo, { base: "main", head: "feature" });
  const json = toJson(result, result.context);

  assert.deepEqual(Object.keys(json), ["base", "head", "mergeBase", "summary", "changes"]);
  assert.ok(typeof json.summary.breaking === "number");
  for (const change of json.changes) {
    assert.deepEqual(
      Object.keys(change),
      ["type", "severity", "breaking", "method", "path", "reasons", "base", "head"]
    );
  }
});

test("diff: the text report lists every change", async () => {
  const repo = makeRepo({
    base: BASE_ROUTES,
    head: BASE_ROUTES.replace("/users/:id", "/users/:userId"),
  });

  const result = await diffProject(repo, { base: "main", head: "feature" });
  const text = formatChanges(result, result.context);

  assert.match(text, /Breaking changes/);
  assert.match(text, /parameter renamed/);
  assert.match(text, /Summary:/);
});

test("diff: route keys normalise trailing slashes", () => {
  assert.equal(exactKey({ method: "GET", fullPath: "/users/" }), "GET /users");
  assert.equal(exactKey({ method: "GET", fullPath: "users" }), "GET /users");
  assert.equal(templateKey({ method: "GET", fullPath: "/users/:id" }), "GET /users/{}");
});

test("diff: identical route sets produce no changes", () => {
  const routes = [{ method: "GET", fullPath: "/users", file: "a.js", line: 1, params: [], query: [], body: {}, auth: { required: null } }];
  const result = diffRouteSets(routes, routes);

  assert.equal(result.changes.length, 0);
  assert.equal(result.summary.breaking, 0);
});
