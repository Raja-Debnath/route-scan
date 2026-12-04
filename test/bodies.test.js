// test/bodies.test.js
// Copyright (c) 2025 Raja Debnath (https://github.com/Raja-Debnath)
// MIT License

import test from "node:test";
import assert from "node:assert/strict";
import path from "path";
import { fileURLToPath } from "url";

import { scanProject, buildOpenApiSpec, buildPostmanCollection } from "../src/index.js";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const FIXTURES = path.join(HERE, "fixtures");

async function scanFixture(name) {
  const routes = await scanProject(path.join(FIXTURES, name));
  return routes;
}

function routeOf(routes, method, fullPath) {
  const route = routes.find(r => r.method === method && r.fullPath === fullPath);
  assert.ok(route, `route ${method} ${fullPath} not found`);
  return route;
}

test("zod: schema fields become a high-confidence body", async () => {
  const routes = await scanFixture("bodies-zod");
  const route = routeOf(routes, "POST", "/api/users");

  assert.equal(route.body.source, "zod");
  assert.equal(route.body.confidence, "high");
  assert.equal(route.body.schema.type, "object");
  assert.deepEqual(route.body.schema.required.sort(), ["email", "name", "role"]);
});

test("zod: types and constraints survive the round trip", async () => {
  const routes = await scanFixture("bodies-zod");
  const { schema } = routeOf(routes, "POST", "/api/users").body;

  assert.equal(schema.properties.name.type, "string");
  assert.equal(schema.properties.name.minimum, 2);
  assert.equal(schema.properties.email.format, "email");
  assert.equal(schema.properties.age.type, "integer");
  assert.deepEqual(schema.properties.role.enum, ["admin", "user"]);
});

test("zod: sample values are type-derived placeholders, not fake data", async () => {
  const routes = await scanFixture("bodies-zod");
  const { example } = routeOf(routes, "POST", "/api/users").body;

  assert.deepEqual(example, {
    name: "string",
    email: "user@example.com",
    role: "admin",
  });
});

test("joi: schema fields become a high-confidence body", async () => {
  const routes = await scanFixture("bodies-joi");
  const route = routeOf(routes, "PUT", "/api/users/:id");

  assert.equal(route.body.source, "joi");
  assert.equal(route.body.confidence, "high");
  assert.deepEqual(route.body.schema.required.sort(), ["email", "name"]);
  assert.equal(route.body.schema.properties.email.format, "email");
});

test("nestjs: a DTO class becomes the request body", async () => {
  const routes = await scanFixture("bodies-nest");
  const route = routeOf(routes, "POST", "/api/users");

  assert.equal(route.body.source, "ts-type");
  assert.equal(route.body.confidence, "high");
  assert.deepEqual(route.body.schema.required.sort(), ["email", "name", "tags"]);
  assert.equal(route.body.schema.properties.tags.type, "array");
  assert.equal(route.body.schema.properties.tags.items.type, "string");
});

test("optional fields are omitted unless asked for", async () => {
  const routes = await scanProject(path.join(FIXTURES, "bodies-nest"), { includeOptional: true });
  const route = routeOf(routes, "POST", "/api/users");

  assert.equal(route.body.example.age, 0);
});

test("no schema means no body — nothing is invented", async () => {
  const routes = await scanFixture("bodies-nest");
  const route = routeOf(routes, "GET", "/api/users");

  assert.equal(route.body.source, "none");
  assert.equal(route.body.confidence, "none");
  assert.equal(route.body.example, null);
  assert.equal(route.body.schema, null);
});

test("postman: only resolved routes carry a body", async () => {
  const routes = await scanFixture("bodies-nest");
  const collection = buildPostmanCollection("demo", routes);
  const requests = collection.item.flatMap(folder => folder.item);

  const withBody = requests.filter(r => r.request.body);
  assert.equal(withBody.length, 1);
  assert.match(withBody[0].request.body.raw, /"name": "string"/);
});

test("openapi: a resolved body becomes a requestBody with a schema ref", async () => {
  const routes = await scanFixture("bodies-nest");
  const spec = buildOpenApiSpec("demo", routes);

  const operation = spec.paths["/api/users"].post;
  assert.ok(operation.requestBody);
  assert.equal(operation.requestBody.content["application/json"].schema.$ref.startsWith("#/components/schemas/"), true);

  const name = operation.requestBody.content["application/json"].schema.$ref.split("/").pop();
  assert.ok(spec.components.schemas[name]);
});
