// src/schemas/zod.js
// Copyright (c) 2025 Raja Debnath (https://github.com/Raja-Debnath)
// MIT License

import t from "@babel/types";

import { field } from "./fields.js";

/**
 * Local names bound to the Zod module inside a file.
 *
 *   import { z } from "zod"            → "z"
 *   import { z as schema } from "zod"  → "schema"
 *   import * as zod from "zod"         → namespace, handled by the caller
 *   const { z } = require("zod")       → "z"
 *   const z = require("zod")           → "z"
 */
export function zodBindings(facts) {
  const names = new Set();

  for (const [local, info] of facts.imports) {
    if (info.specifier !== "zod") continue;
    names.add(local);
  }

  for (const [local, info] of facts.requires) {
    if (info.specifier !== "zod") continue;
    names.add(local);
  }

  return names;
}

const ROOT_TYPES = {
  string:  { type: "string" },
  number:  { type: "number" },
  boolean: { type: "boolean" },
  bigint:  { type: "number" },
  date:    { type: "string", format: "date-time" },
  any:     { type: "unknown" },
  unknown: { type: "unknown" },
  never:   { type: "unknown" },
  void:    { type: "unknown" },
  null:    { type: "unknown" },
  undefined: { type: "unknown" },
  symbol:  { type: "unknown" },
};

const FORMATS = {
  email:    "email",
  url:      "uri",
  uuid:     "uuid",
  datetime: "date-time",
  ip:       "ipv4",
};

/**
 * Parse a Zod type expression into a field descriptor.
 *
 * Handles: z.string(), z.number().int(), z.enum([...]), z.array(...),
 * z.object({...}), and the modifier chain (.optional(), .email(), ...).
 */
export function parseZodType(node, zodNames) {
  if (!t.isCallExpression(node)) return { type: "unknown" };

  const callee = node.callee;
  if (!t.isMemberExpression(callee) || !t.isIdentifier(callee.property)) {
    return { type: "unknown" };
  }

  const property = callee.property.name;
  const object = callee.object;

  // ── root call: z.string() ────────────────────────────────────────────────
  if (t.isIdentifier(object)) {
    if (!zodNames.has(object.name)) return { type: "unknown" };

    if (property === "object") return parseZodObject(node, zodNames);
    if (property === "array") {
      const inner = node.arguments[0] ? parseZodType(node.arguments[0], zodNames) : { type: "unknown" };
      return { type: "array", items: inner };
    }
    if (property === "enum") {
      const values = literalArray(node.arguments[0]);
      return { type: "string", enum: values };
    }
    if (property === "literal") {
      const value = literalValue(node.arguments[0]);
      if (value === null) return { type: "unknown" };
      return { type: typeof value === "number" ? "number" : "string", enum: [value] };
    }
    if (property === "union" || property === "discriminatedUnion") {
      return { type: "unknown" };
    }
    if (property === "record") {
      return { type: "object", fields: [] };
    }
    if (ROOT_TYPES[property]) return { ...ROOT_TYPES[property] };
    return { type: "unknown" };
  }

  // ── modifier chain: z.string().email() ──────────────────────────────────
  if (t.isCallExpression(object)) {
    const base = parseZodType(object, zodNames);
    return applyZodModifier(base, property, node);
  }

  return { type: "unknown" };
}

/**
 * Apply one modifier from a Zod chain.
 */
function applyZodModifier(base, modifier, node) {
  switch (modifier) {
    case "optional":
    case "nullish":
      return { ...base, required: false };

    case "nullable":
      return { ...base, nullable: true };

    case "default": {
      const value = literalValue(node.arguments[0]);
      return { ...base, default: value === null ? null : value };
    }

    case "email":
    case "url":
    case "uuid":
    case "datetime":
    case "ip":
      return { ...base, format: FORMATS[modifier] };

    case "int":
      return { ...base, type: "integer" };

    case "min": {
      const value = literalValue(node.arguments[0]);
      return value === null ? base : { ...base, min: value };
    }

    case "max": {
      const value = literalValue(node.arguments[0]);
      return value === null ? base : { ...base, max: value };
    }

    case "describe":
    case "trim":
    case "toLowerCase":
    case "toUpperCase":
    case "strict":
    case "passthrough":
    case "catch":
    case "brand":
    case "readonly":
      return base;

    default:
      return base;
  }
}

/**
 * z.object({ ... }) → object field list.
 */
export function parseZodObject(node, zodNames) {
  const properties = node.arguments[0];
  if (!t.isObjectExpression(properties)) return { type: "object", fields: [] };

  const fields = [];

  for (const prop of properties.properties) {
    if (!t.isObjectProperty(prop)) continue;

    const name = propertyName(prop);
    if (!name) continue;

    const parsed = parseZodType(prop.value, zodNames);
    fields.push(field(name, parsed.type ?? "unknown", {
      required: parsed.required !== false,
      format: parsed.format ?? null,
      enum: parsed.enum ?? null,
      items: parsed.items ?? null,
      fields: parsed.fields ?? null,
      min: parsed.min ?? null,
      max: parsed.max ?? null,
      default: parsed.default ?? null,
    }));
  }

  return { type: "object", fields };
}

/**
 * Property key as a string.
 */
export function propertyName(prop) {
  if (t.isIdentifier(prop.key) && !prop.computed) return prop.key.name;
  if (t.isStringLiteral(prop.key)) return prop.key.value;
  if (t.isNumericLiteral(prop.key)) return String(prop.key.value);
  return null;
}

/**
 * Literal value of a node, or null.
 */
export function literalValue(node) {
  if (!node) return null;
  if (t.isStringLiteral(node)) return node.value;
  if (t.isNumericLiteral(node)) return node.value;
  if (t.isBooleanLiteral(node)) return node.value;
  if (t.isNullLiteral(node)) return null;
  return null;
}

/**
 * Literal array of primitives.
 */
export function literalArray(node) {
  if (!t || !t.isArrayExpression(node)) return [];
  const out = [];
  for (const element of node.elements) {
    const value = literalValue(element);
    if (value !== null) out.push(value);
  }
  return out;
}
