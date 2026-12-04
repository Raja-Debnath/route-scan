// src/schemas/sample.js
// Copyright (c) 2025 Raja Debnath (https://github.com/Raja-Debnath)
// MIT License

/**
 * Placeholder values, derived from the type only.
 *
 * These are deliberately obvious: "string" for a string, 0 for a number.
 * Nothing here looks like real data, so a generated body can never be
 * mistaken for a captured payload.
 */

const FORMAT_SAMPLES = {
  email:    "user@example.com",
  uri:      "https://example.com",
  url:      "https://example.com",
  uuid:     "00000000-0000-0000-0000-000000000000",
  "date-time": "2024-01-01T00:00:00Z",
  date:     "2024-01-01",
  ipv4:     "0.0.0.0",
  hostname: "example.com",
};

/**
 * Sample value for one field descriptor.
 */
export function sampleFor(f) {
  if (f.default !== null && f.default !== undefined) return f.default;

  switch (f.type) {
    case "string":
      if (f.enum && f.enum.length) return f.enum[0];
      if (f.format && FORMAT_SAMPLES[f.format]) return FORMAT_SAMPLES[f.format];
      return "string";

    case "number":
    case "integer":
      return 0;

    case "boolean":
      return false;

    case "array":
      return f.items ? [sampleFor(f.items)] : [];

    case "object":
      return f.fields ? sampleForFields(f.fields) : {};

    default:
      return null;
  }
}

/**
 * Sample object for a field list.
 *
 * Fields with an unknown type are omitted — a missing key is honest, a guessed
 * value is not. Optional fields are omitted too, unless `includeOptional` is set.
 */
export function sampleForFields(fields, opts = {}) {
  const out = {};
  for (const f of fields) {
    if (f.type === "unknown") continue;
    if (!f.required && !opts.includeOptional) continue;
    const value = sampleFor(f);
    if (value === null) continue;
    out[f.name] = value;
  }
  return out;
}
