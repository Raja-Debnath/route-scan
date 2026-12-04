// src/parsers/ast/parse-file.js
// Copyright (c) 2025 Raja Debnath (https://github.com/Raja-Debnath)
// MIT License

import fs from "node:fs";
import babelParser from "@babel/parser";

import { getFileProvider, readTextFile } from "./fs.js";

const { parse } = babelParser;

const TS_EXTENSIONS = new Set([".ts", ".tsx", ".mts", ".cts"]);

const COMMON_PLUGINS = [
  "jsx",
  "decorators-legacy",
  "classProperties",
  "classPrivateProperties",
  "classPrivateMethods",
  "topLevelAwait",
  "importAttributes",
  "explicitResourceManagement",
];

/**
 * Parsed files, keyed by absolute path. Invalidated on mtime change.
 *
 * The cache is bounded: an AST is a large object, and a project with
 * thousands of files would otherwise exhaust memory. Callers that need the
 * same file twice in a row still hit the cache.
 */
const cache = new Map();

const MAX_CACHED_ASTS = 32;

function remember(absPath, entry) {
  cache.set(absPath, entry);

  // Evict the oldest entries.
  while (cache.size > MAX_CACHED_ASTS) {
    const oldest = cache.keys().next().value;
    cache.delete(oldest);
  }
}

/**
 * Parse a source file into a Babel AST. Cached by path + mtime.
 *
 * A file that cannot be parsed never throws — it returns null and the caller
 * records the failure. One broken file must not kill a whole scan.
 *
 * @param {string} absPath
 * @returns {{ ast: object, source: string } | null}
 */
export function parseFile(absPath) {
  const provider = getFileProvider();

  // Virtual file system (git ref): content is the cache signature.
  if (provider) {
    const source = readTextFile(absPath);
    if (source === null) return null;

    const cached = cache.get(absPath);
    if (cached && cached.signature === source) return cached;

    const parsed = parseSource(source, absPath);
    if (!parsed) return null;

    remember(absPath, { signature: source, ast: parsed.ast, source });
    return parsed;
  }

  let stat;
  try {
    stat = fs.statSync(absPath);
  } catch {
    return null;
  }

  const cached = cache.get(absPath);
  if (cached && cached.mtimeMs === stat.mtimeMs) return cached;

  const source = readTextFile(absPath);
  if (source === null) return null;

  const parsed = parseSource(source, absPath);
  if (!parsed) return null;

  const entry = { mtimeMs: stat.mtimeMs, ast: parsed.ast, source };
  remember(absPath, entry);
  return entry;
}

/**
 * Parse source text into a Babel AST.
 *
 * @param {string} source
 * @param {string} absPath - used to pick the plugin set
 * @returns {{ ast: object, source: string } | null}
 */
function parseSource(source, absPath) {
  const ext = absPath.slice(absPath.lastIndexOf("."));
  const isTypeScript = TS_EXTENSIONS.has(ext);

  const plugins = isTypeScript
    ? [...COMMON_PLUGINS, "typescript"]
    : [...COMMON_PLUGINS];

  const options = {
    sourceType: "unambiguous",
    errorRecovery: true,
    allowReturnOutsideFunction: true,
    allowAwaitOutsideFunction: true,
    allowSuperOutsideMethod: true,
    allowUndeclaredExports: true,
  };

  let ast;
  try {
    ast = parse(source, { ...options, plugins });
  } catch {
    // A JavaScript file with Flow type annotations — old projects still
    // carry these. TypeScript and Flow cannot be parsed together, so this is
    // a second attempt, not a combined plugin set.
    if (isTypeScript) return null;

    try {
      ast = parse(source, { ...options, plugins: [...plugins, "flow"] });
    } catch {
      return null;
    }
  }

  return { ast, source };
}

/** Clear the parse cache. Used by tests and the git source. */
export function clearParseCache() {
  cache.clear();
}
