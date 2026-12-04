// src/sources/git-source.js
// Copyright (c) 2025 Raja Debnath (https://github.com/Raja-Debnath)
// MIT License

import path from "path";

import { listFiles, showFiles } from "../diff/git.js";

/** Extensions the scanner understands. */
const SOURCE_EXTENSIONS = new Set([".js", ".ts", ".mjs", ".cjs", ".jsx", ".tsx"]);

/** Directories never scanned. */
const SKIP_SEGMENTS = new Set([
  "node_modules", "dist", "build", "coverage", ".git", "generated", "assets",
]);

/**
 * A source that reads a git ref without checking it out.
 *
 * The files are listed from the tree and their contents are read through
 * `git cat-file --batch`. Nothing is written to the repository and nothing is
 * written to disk.
 *
 * @param {string} ref - commit-ish to read
 * @param {string} cwd - repository root
 * @returns {{ ref: string, files: string[], provider: { exists, read } }}
 */
export function gitSource(ref, cwd) {
  const all = listFiles(ref, cwd);
  const files = all.filter(file => isScannable(file));

  const contents = showFiles(ref, files, cwd);

  const absolute = new Map();
  for (const file of files) absolute.set(path.resolve(cwd, file), file);

  return {
    ref,
    files,
    provider: {
      exists(absPath) {
        return absolute.has(path.resolve(absPath));
      },
      read(absPath) {
        const file = absolute.get(path.resolve(absPath));
        if (!file) return null;
        return contents.get(file) ?? null;
      },
    },
  };
}

/**
 * Is this a source file worth parsing?
 */
export function isScannable(file) {
  if (!SOURCE_EXTENSIONS.has(path.extname(file))) return false;

  const segments = file.split("/");
  for (const segment of segments.slice(0, -1)) {
    if (SKIP_SEGMENTS.has(segment)) return false;
  }

  const base = path.basename(file);
  if (/\.(test|spec)\.(js|ts|mjs|cjs|tsx)$/.test(base)) return false;
  if (base.endsWith(".d.ts")) return false;

  return true;
}
