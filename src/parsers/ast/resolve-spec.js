// src/parsers/ast/resolve-spec.js
// Copyright (c) 2025 Raja Debnath (https://github.com/Raja-Debnath)
// MIT License

import path from "node:path";

import { fileExists } from "./fs.js";

/** Extensions tried when a specifier has no (or a wrong) extension. */
const EXTENSIONS = ["", ".js", ".mjs", ".cjs", ".ts", ".tsx", ".jsx", ".mts", ".cts"];

/**
 * Resolve a module specifier to an absolute file path inside the project.
 *
 * Only relative and absolute paths are followed — bare specifiers are
 * third-party packages, never project routers.
 *
 * Handles:
 *   './user'            → user.js / user.ts / user/index.js ...
 *   './routes/'         → routes/index.js
 *   './x.js'            → also tries x.ts (TypeScript NodeNext convention)
 *
 * @param {string} specifier
 * @param {string} fromFile - absolute path of the importing file
 * @returns {string | null} absolute path
 */
export function resolveSpecifier(specifier, fromFile) {
  if (!specifier) return null;
  if (!specifier.startsWith(".") && !specifier.startsWith("/")) return null;

  const base = specifier.startsWith("/")
    ? path.resolve(path.dirname(fromFile), `.${specifier}`)
    : path.resolve(path.dirname(fromFile), specifier);

  const candidates = [];

  // TypeScript NodeNext: import './x.js' may mean './x.ts'
  if (/\.(js|mjs|cjs)$/.test(base)) {
    const stem = base.replace(/\.(js|mjs|cjs)$/, "");
    candidates.push(`${stem}.ts`, `${stem}.tsx`, `${stem}.mts`, `${stem}.cts`);
  }

  for (const ext of EXTENSIONS) candidates.push(base + ext);
  for (const ext of EXTENSIONS) {
    if (ext === "") continue;
    candidates.push(path.join(base, `index${ext}`));
  }

  for (const candidate of candidates) {
    if (fileExists(candidate)) return candidate;
  }

  return null;
}
