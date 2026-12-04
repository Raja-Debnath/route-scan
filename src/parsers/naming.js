// src/parsers/naming.js
// Copyright (c) 2025 Raja Debnath (https://github.com/Raja-Debnath)
// MIT License

import path from "path";
import { cap } from "../utils/helpers.js";

/** Path segments that say nothing about which resource a route belongs to. */
const GENERIC_SEGMENTS = new Set([
  "src", "routes", "routers", "controllers", "modules", "api", "app",
  "server", "lib", "libs", "utils", "common", "models", "services",
  "middlewares", "middleware", "config", "dist", "build", "public",
]);

/**
 * Resource group name for a route file.
 * Uses the meaningful directory segments, falling back to the file name.
 *
 *   src/routes/users.routes.js        → "Users"
 *   src/modules/orders/controller.js  → "Orders"
 */
export function inferFolderName(relFile) {
  const parts = relFile.split(/[\\/]/).filter(Boolean);
  const dirs = parts.slice(0, -1);
  const meaningful = dirs.filter(p => !GENERIC_SEGMENTS.has(p.toLowerCase()));
  if (meaningful.length) return cap(meaningful[meaningful.length - 1]);

  const base = path.basename(relFile)
    .replace(/\.(js|ts|mjs|cjs|jsx|tsx)$/, "")
    .replace(/\.(routes|router|controller|handler)$/i, "");
  return cap(base);
}

/**
 * Path parameter names in a route path.
 */
export function extractParams(routePath) {
  return (routePath.match(/:([a-zA-Z_][a-zA-Z0-9_]*)/g) || []).map(p => p.slice(1));
}
