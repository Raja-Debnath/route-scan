// src/schemas/joi.js
// Copyright (c) 2025 Raja Debnath (https://github.com/Raja-Debnath)
// MIT License

import t from "@babel/types";

import { field } from "./fields.js";
import { propertyName } from "./zod.js";

/**
 * Local names bound to the Joi module inside a file.
 */
export function joiBindings(facts) {
  const names = new Set();

  for (const [local, info] of facts.imports) {
    if (info.specifier !== "joi") continue;
    names.add(local);
  }

  for (const [local, info] of facts.requires) {
    if (info.specifier !== "joi") continue;
    names.add(local);
  }

  return names;
}

/**
 * Parse a Joi type expression into a field descriptor.
 *
 *   Joi.string()          → string
 *   Joi.number().required() → number, required
 *   Joi.object({...})     → object
 *   Joi.array(Joi.string()) → array of string
 *   Joi.string().email()  → string / email
 */
export function parseJoiType(node, joiNames) {
  if (!t.isCallExpression(node)) return { type: "unknown" };

  const callee = node.callee;
  if (!t.isMemberExpression(callee) || !t.isIdentifier(callee.property)) {
    return { type: "unknown" };
  }

  const property = callee.property.name;
  const object = callee.object;

  // ── root call: Joi.string() ──────────────────────────────────────────────
  if (t.isIdentifier(object)) {
    if (!joiNames.has(object.name)) return { type: "unknown" };

    switch (property) {
      case "object": {
        const properties = node.arguments[0];
        if (!t.isObjectExpression(properties)) return { type: "object", fields: [] };

        const fields = [];
        for (const prop of properties.properties) {
          if (!t.isObjectProperty(prop)) continue;
          const name = propertyName(prop);
          if (!name) continue;

          const parsed = parseJoiType(prop.value, joiNames);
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

      case "array": {
        const inner = node.arguments[0] ? parseJoiType(node.arguments[0], joiNames) : { type: "unknown" };
        return { type: "array", items: inner };
      }

      case "alternatives":
        return { type: "unknown" };

      default:
        return joiBaseType(property, node);
    }
  }

  // ── modifier chain: Joi.string().required() ──────────────────────────────
  if (t.isCallExpression(object)) {
    const base = parseJoiType(object, joiNames);
    return applyJoiModifier(base, property, node);
  }

  return { type: "unknown" };
}

/**
 * Base Joi type by name.
 */
function joiBaseType(name, node) {
  switch (name) {
    case "string":  return { type: "string" };
    case "number":  return { type: "number" };
    case "boolean": return { type: "boolean" };
    case "date":    return { type: "string", format: "date-time" };
    case "binary":  return { type: "string" };
    case "any":     return { type: "unknown" };
    default:        return { type: "unknown" };
  }
}

/**
 * Apply one Joi modifier.
 */
function applyJoiModifier(base, modifier, node) {
  switch (modifier) {
    case "required":
      return { ...base, required: true };

    case "optional":
      return { ...base, required: false };

    case "allow":
      return { ...base, required: false };

    case "default": {
      const value = node.arguments[0];
      if (t.isStringLiteral(value)) return { ...base, default: value.value };
      if (t.isNumericLiteral(value)) return { ...base, default: value.value };
      if (t.isBooleanLiteral(value)) return { ...base, default: value.value };
      return base;
    }

    case "email":   return { ...base, format: "email" };
    case "uri":     return { ...base, format: "uri" };
    case "guid":    return { ...base, format: "uuid" };
    case "isoDate": return { ...base, format: "date-time" };

    case "integer":
      return { ...base, type: "integer" };

    case "min": {
      const value = node.arguments[0];
      if (t.isNumericLiteral(value)) return { ...base, min: value.value };
      return base;
    }

    case "max": {
      const value = node.arguments[0];
      if (t.isNumericLiteral(value)) return { ...base, max: value.value };
      return base;
    }

    case "valid":
      return base;

    case "description":
    case "label":
    case "trim":
    case "lowercase":
    case "uppercase":
      return base;

    default:
      return base;
  }
}
