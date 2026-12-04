// src/diff/engine.js
// Copyright (c) 2025 Raja Debnath (https://github.com/Raja-Debnath)
// MIT License

import { classifyChange, BREAKING, NON_BREAKING, INFO } from "./classify.js";

/**
 * Normalise a route path: leading slash, no trailing slash.
 */
export function normalizePath(routePath) {
  let path = routePath || "/";
  if (!path.startsWith("/")) path = "/" + path;
  if (path.length > 1 && path.endsWith("/")) path = path.slice(0, -1);
  return path;
}

/**
 * Exact identity of a route: method + path.
 */
export function exactKey(route) {
  return `${route.method} ${normalizePath(route.fullPath)}`;
}

/**
 * Template identity of a route: method + path with parameters collapsed.
 * Two routes with the same template but different parameters are the same
 * endpoint with a different signature.
 */
export function templateKey(route) {
  const path = normalizePath(route.fullPath).replace(/:[a-zA-Z_][a-zA-Z0-9_]*/g, "{}");
  return `${route.method} ${path}`;
}

/**
 * Skeleton identity of a route: method + path with every run of parameters
 * collapsed into one placeholder.
 *
 *   /users/:id        → GET /users/{}
 *   /users/:id/:sub   → GET /users/{}
 *   /users/:userId    → GET /users/{}
 *
 * Two routes with the same skeleton are the same endpoint with a different
 * signature — a renamed parameter, or a different number of them.
 */
export function skeletonKey(route) {
  const path = normalizePath(route.fullPath)
    .replace(/:[a-zA-Z_][a-zA-Z0-9_]*/g, "{}")
    .replace(/\{\}(\/\{\})+/g, "{}");
  return `${route.method} ${path}`;
}

/**
 * Path identity without the method.
 */
export function pathKey(route) {
  return normalizePath(route.fullPath);
}

/**
 * Compare two route sets.
 *
 * @param {Array<object>} baseRoutes
 * @param {Array<object>} headRoutes
 * @returns {{ changes: Array<object>, summary: object }}
 */
export function diffRouteSets(baseRoutes, headRoutes) {
  const baseByExact = new Map();
  const headByExact = new Map();

  for (const route of baseRoutes) baseByExact.set(exactKey(route), route);
  for (const route of headRoutes) headByExact.set(exactKey(route), route);

  const baseBySkeleton = new Map();
  for (const route of baseRoutes) {
    const key = skeletonKey(route);
    if (!baseBySkeleton.has(key)) baseBySkeleton.set(key, []);
    baseBySkeleton.get(key).push(route);
  }

  const headPaths = new Set(headRoutes.map(pathKey));
  const basePaths = new Set(baseRoutes.map(pathKey));

  const changes = [];
  const matchedBase = new Set();

  for (const route of headRoutes) {
    const key = exactKey(route);

    // ── exact match ────────────────────────────────────────────────────────
    const base = baseByExact.get(key);
    if (base) {
      matchedBase.add(key);
      const change = classifyChange(base, route);
      if (change) changes.push(makeChange(change, base, route, "changed"));
      continue;
    }

    // ── same endpoint, different parameter signature ───────────────────────
    const candidates = baseBySkeleton.get(skeletonKey(route)) || [];
    const unmatched = candidates.filter(c => !matchedBase.has(exactKey(c)));

    if (unmatched.length) {
      const baseRoute = unmatched[0];
      matchedBase.add(exactKey(baseRoute));

      const reason = paramReason(baseRoute, route);
      const change = classifyChange(baseRoute, route, { reason });
      changes.push(makeChange(change || { type: "changed", severity: BREAKING, breaking: true, reasons: [reason] }, baseRoute, route, "changed"));
      continue;
    }

    // ── added ──────────────────────────────────────────────────────────────
    changes.push({
      type: "added",
      severity: INFO,
      breaking: false,
      reasons: ["route added"],
      method: route.method,
      path: normalizePath(route.fullPath),
      base: null,
      head: route,
    });
  }

  // ── removed ──────────────────────────────────────────────────────────────
  for (const route of baseRoutes) {
    const key = exactKey(route);
    if (matchedBase.has(key)) continue;

    // The path still exists with another method — a method set change.
    if (headPaths.has(pathKey(route))) {
      changes.push({
        type: "changed",
        severity: BREAKING,
        breaking: true,
        reasons: [`method removed: ${route.method} ${normalizePath(route.fullPath)}`],
        method: route.method,
        path: normalizePath(route.fullPath),
        base: route,
        head: null,
      });
      continue;
    }

    changes.push({
      type: "removed",
      severity: BREAKING,
      breaking: true,
      reasons: ["route removed"],
      method: route.method,
      path: normalizePath(route.fullPath),
      base: route,
      head: null,
    });
  }

  changes.sort((a, b) => {
    if (a.severity !== b.severity) return severityRank(a.severity) - severityRank(b.severity);
    if (a.path !== b.path) return a.path.localeCompare(b.path);
    return a.method.localeCompare(b.method);
  });

  return { changes, summary: summarize(changes, baseRoutes, headRoutes) };
}

/**
 * Why two routes with the same template differ.
 */
function paramReason(baseRoute, headRoute) {
  const baseParams = (baseRoute.params || []).slice().sort();
  const headParams = (headRoute.params || []).slice().sort();

  if (baseParams.length !== headParams.length) {
    return `parameter count changed (${baseParams.length} → ${headParams.length})`;
  }

  const renamed = baseParams.filter((p, i) => p !== headParams[i]);
  if (renamed.length) {
    return `parameter renamed (${baseParams.join(", ")} → ${headParams.join(", ")})`;
  }

  return "endpoint signature changed";
}

/**
 * Build a change record.
 */
function makeChange(change, base, head, type) {
  return {
    type,
    severity: change.severity,
    breaking: change.breaking,
    reasons: change.reasons,
    method: head.method,
    path: normalizePath(head.fullPath),
    base: base ? brief(base) : null,
    head: head ? brief(head) : null,
  };
}

/**
 * Small, stable description of a route.
 */
function brief(route) {
  return {
    method: route.method,
    path: normalizePath(route.fullPath),
    file: route.file,
    line: route.line,
    body: route.body?.confidence ?? "none",
    query: route.query || [],
    auth: route.auth?.required ?? null,
  };
}

/**
 * Counts for the summary.
 */
function summarize(changes, baseRoutes, headRoutes) {
  const summary = {
    added: 0,
    removed: 0,
    changed: 0,
    breaking: 0,
    nonBreaking: 0,
    info: 0,
    baseRoutes: baseRoutes.length,
    headRoutes: headRoutes.length,
  };

  for (const change of changes) {
    if (change.type === "added") summary.added++;
    else if (change.type === "removed") summary.removed++;
    else summary.changed++;

    if (change.severity === BREAKING) summary.breaking++;
    else if (change.severity === NON_BREAKING) summary.nonBreaking++;
    else summary.info++;
  }

  return summary;
}

/**
 * Sort order of severities.
 */
function severityRank(severity) {
  if (severity === BREAKING) return 0;
  if (severity === NON_BREAKING) return 1;
  return 2;
}

export { BREAKING, NON_BREAKING, INFO };
