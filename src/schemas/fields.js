// src/schemas/fields.js
// Copyright (c) 2025 Raja Debnath (https://github.com/Raja-Debnath)
// MIT License

/**
 * A field model shared by every schema reader.
 *
 *   { name, type, required, format, enum, items, fields, example }
 *
 * `type` is one of: string | number | integer | boolean | array | object | unknown
 *
 * Every reader (Zod, Joi, TypeScript, JSON Schema) produces this shape, so the
 * sample generator and the JSON-Schema emitter only ever deal with one thing.
 */

/**
 * Build a field descriptor.
 */
export function field(name, type, opts = {}) {
  return {
    name,
    type,
    required: opts.required !== false,
    format: opts.format || null,
    enum: opts.enum || null,
    items: opts.items || null,
    fields: opts.fields || null,
    min: opts.min ?? null,
    max: opts.max ?? null,
    default: opts.default ?? null,
  };
}

/**
 * Field list → JSON Schema object.
 */
export function fieldsToJsonSchema(fields) {
  const properties = {};
  const required = [];

  for (const f of fields) {
    properties[f.name] = fieldToJsonSchema(f);
    if (f.required) required.push(f.name);
  }

  const schema = { type: "object", properties };
  if (required.length) schema.required = required;
  return schema;
}

/**
 * Field descriptor → JSON Schema fragment.
 */
export function fieldToJsonSchema(f) {
  const out = {};
  const type = f.type === "unknown" ? null : f.type;
  if (type) out.type = type;
  if (f.format) out.format = f.format;
  if (f.enum) out.enum = f.enum;
  if (f.min !== null && f.min !== undefined) out.minimum = f.min;
  if (f.max !== null && f.max !== undefined) out.maximum = f.max;

  if (f.type === "array") {
    out.items = f.items ? fieldToJsonSchema(f.items) : {};
  }
  if (f.type === "object" && f.fields) {
    out.properties = Object.fromEntries(f.fields.map(child => [child.name, fieldToJsonSchema(child)]));
    const required = f.fields.filter(c => c.required).map(c => c.name);
    if (required.length) out.required = required;
  }

  return out;
}

/**
 * Confidence of a field list.
 *
 *   high   — every field has a concrete type
 *   medium — some fields are unknown, the rest are concrete
 *   low    — nothing concrete at all
 */
export function confidenceOf(fields) {
  if (!fields || !fields.length) return "none";
  const unknown = fields.filter(f => f.type === "unknown").length;
  if (unknown === 0) return "high";
  if (unknown < fields.length) return "medium";
  return "low";
}
