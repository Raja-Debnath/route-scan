// src/diff/classify.js
// Copyright (c) 2025 Raja Debnath (https://github.com/Raja-Debnath)
// MIT License

/**
 * Classification of one route change.
 *
 * `severity` is one of: breaking | non-breaking | info
 * `breaking` is the boolean form used by --fail-on-breaking.
 */

const BREAKING = "breaking";
const NON_BREAKING = "non-breaking";
const INFO = "info";

/**
 * Compare a base route with a head route that matched it.
 *
 * @param {object} base
 * @param {object} head
 * @param {{ reason?: string }} [opts] - e.g. "parameter renamed"
 * @returns {{ type, severity, breaking, reasons: string[] } | null}
 */
export function classifyChange(base, head, opts = {}) {
  const reasons = [];
  let severity = null;

  const mark = level => {
    if (severity === null || (severity === INFO && level !== INFO)) {
      severity = level;
    } else if (level === BREAKING) {
      severity = BREAKING;
    }
  };

  if (opts.reason) {
    reasons.push(opts.reason);
    mark(BREAKING);
  }

  // ── handler moved ────────────────────────────────────────────────────────
  if (base.file !== head.file || base.line !== head.line) {
    reasons.push(`handler moved from ${base.file}:${base.line} to ${head.file}:${head.line}`);
    mark(INFO);
  }

  // ── body ─────────────────────────────────────────────────────────────────
  for (const reason of compareBodies(base, head)) {
    reasons.push(reason.reason);
    mark(reason.severity);
  }

  // ── query parameters ────────────────────────────────────────────────────
  for (const reason of compareQuery(base, head)) {
    reasons.push(reason.reason);
    mark(reason.severity);
  }

  // ── auth ────────────────────────────────────────────────────────────────
  for (const reason of compareAuth(base, head)) {
    reasons.push(reason.reason);
    mark(reason.severity);
  }

  if (!reasons.length) return null;

  return {
    type: "changed",
    severity: severity || INFO,
    breaking: severity === BREAKING,
    reasons,
  };
}

/**
 * Compare the request bodies of two routes.
 */
function compareBodies(base, head) {
  const reasons = [];

  const baseSchema = base.body?.schema;
  const headSchema = head.body?.schema;

  if (!baseSchema && !headSchema) return reasons;

  // A body that appeared where there was none.
  if (!baseSchema && headSchema) {
    reasons.push({
      reason: "request body added",
      severity: BREAKING,
    });
    return reasons;
  }

  // A body that disappeared.
  if (baseSchema && !headSchema) {
    reasons.push({
      reason: "request body removed",
      severity: NON_BREAKING,
    });
    return reasons;
  }

  const baseProps = baseSchema.properties || {};
  const headProps = headSchema.properties || {};
  const baseRequired = new Set(baseSchema.required || []);
  const headRequired = new Set(headSchema.required || []);

  for (const [name, headProp] of Object.entries(headProps)) {
    const baseProp = baseProps[name];

    if (!baseProp) {
      reasons.push({
        reason: headRequired.has(name)
          ? `required body field added: ${name}`
          : `optional body field added: ${name}`,
        severity: headRequired.has(name) ? BREAKING : NON_BREAKING,
      });
      continue;
    }

    if (baseProp.type !== headProp.type) {
      reasons.push({
        reason: `body field type changed: ${name} (${baseProp.type} → ${headProp.type})`,
        severity: BREAKING,
      });
    }

    if (!baseRequired.has(name) && headRequired.has(name)) {
      reasons.push({ reason: `body field became required: ${name}`, severity: BREAKING });
    } else if (baseRequired.has(name) && !headRequired.has(name)) {
      reasons.push({ reason: `body field became optional: ${name}`, severity: NON_BREAKING });
    }
  }

  for (const name of Object.keys(baseProps)) {
    if (!(name in headProps)) {
      reasons.push({ reason: `body field removed: ${name}`, severity: BREAKING });
    }
  }

  return reasons;
}

/**
 * Compare the query parameters of two routes.
 */
function compareQuery(base, head) {
  const reasons = [];

  const baseQuery = new Set(base.query || []);
  const headQuery = new Set(head.query || []);

  for (const name of headQuery) {
    if (!baseQuery.has(name)) {
      reasons.push({ reason: `query parameter added: ${name}`, severity: BREAKING });
    }
  }

  for (const name of baseQuery) {
    if (!headQuery.has(name)) {
      reasons.push({ reason: `query parameter removed: ${name}`, severity: NON_BREAKING });
    }
  }

  return reasons;
}

/**
 * Compare the auth requirements of two routes.
 */
function compareAuth(base, head) {
  const reasons = [];

  const baseAuth = base.auth?.required ?? null;
  const headAuth = head.auth?.required ?? null;

  if (baseAuth === headAuth) return reasons;

  if (baseAuth === null || headAuth === null) {
    // One side is unknown — never claim a breaking change from an unknown.
    reasons.push({
      reason: headAuth === null
        ? "auth requirement no longer detected"
        : "auth requirement detected",
      severity: INFO,
    });
    return reasons;
  }

  if (headAuth && !baseAuth) {
    reasons.push({ reason: "auth requirement added", severity: BREAKING });
  } else {
    reasons.push({ reason: "auth requirement removed", severity: NON_BREAKING });
  }

  return reasons;
}

export { BREAKING, NON_BREAKING, INFO };
