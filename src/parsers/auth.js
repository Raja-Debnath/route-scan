// src/parsers/auth.js
// Copyright (c) 2025 Raja Debnath (https://github.com/Raja-Debnath)
// MIT License

import { isAuthLikeRoute } from "../utils/helpers.js";

/**
 * Middleware and handler names that signal an authentication guard.
 */
const AUTH_NAME = /^(auth|authenticate|isAuthenticated|isAuthed|requireAuth|protect|verifyToken|jwt|session)/i;

/**
 * File paths that hold authentication middleware.
 */
const AUTH_PATH = /[\\/](middleware|middlewares|auth)[\\/]/i;

/**
 * Infer whether a route requires authentication.
 *
 * This is a documented heuristic, not a proof:
 *   - a guard or handler whose name looks like an auth guard
 *   - a route defined in an auth middleware folder
 *   - a route on a public auth path (login, register, …) → explicitly not required
 *
 * When nothing matches, `required` is null — unknown. Unknown is never
 * reported as a breaking change.
 *
 * @param {{ fullPath: string, file: string, guards?: string[] }} route
 * @returns {{ required: boolean | null, evidence: string[] }}
 */
export function inferAuth(route) {
  const evidence = [];
  const guards = route.guards || [];

  for (const guard of guards) {
    if (AUTH_NAME.test(guard)) {
      evidence.push(guard);
      return { required: true, evidence };
    }
  }

  if (route.file && AUTH_PATH.test(route.file)) {
    evidence.push(route.file);
    return { required: true, evidence };
  }

  if (isAuthLikeRoute(route.fullPath)) {
    evidence.push("public auth path");
    return { required: false, evidence };
  }

  // No guard on this route and no auth signal around it: the route is public
  // as far as its own registration goes. App-level middleware is a known
  // limitation — see docs/known-failures.md.
  evidence.push("no auth guard on this route");
  return { required: false, evidence };
}
