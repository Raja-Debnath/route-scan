// src/diff/scan-diff.js
// Copyright (c) 2025 Raja Debnath (https://github.com/Raja-Debnath)
// MIT License

import path from "path";

import { scanFiles } from "../parsers/express.js";
import { setFileProvider } from "../parsers/ast/fs.js";
import { clearParseCache } from "../parsers/ast/parse-file.js";
import { clearSchemaCache } from "../schemas/infer.js";
import { gitSource } from "../sources/git-source.js";
import { dirSource } from "../sources/dir-source.js";
import { isRepo, resolveRef, defaultBase, mergeBase } from "./git.js";
import { diffRouteSets } from "./engine.js";

/**
 * Scan a project as it exists at a git ref.
 */
async function scanRef(ref, projectPath, opts) {
  const source = gitSource(ref, projectPath);
  setFileProvider(source.provider);
  clearParseCache();
  clearSchemaCache();

  try {
    const files = source.files.map(file => path.join(projectPath, file));
    const result = scanFiles(files, projectPath, opts);
    return result.routes;
  } finally {
    setFileProvider(null);
    clearParseCache();
    clearSchemaCache();
  }
}

/**
 * Scan the working tree.
 */
async function scanWorkingTree(projectPath, opts) {
  const source = await dirSource(projectPath);
  setFileProvider(null);
  clearParseCache();
  clearSchemaCache();

  const result = scanFiles(source.files, projectPath, opts);
  return result.routes;
}

/**
 * Compare the API surface of two points in history.
 *
 * @param {string} projectPath - repository root
 * @param {{
 *   base?: string,
 *   head?: string,
 *   mergeBase?: boolean,
 *   includeWorktree?: boolean
 * }} [opts]
 * @returns {Promise<{ changes: Array<object>, summary: object, context: object }>}
 */
export async function diffProject(projectPath, opts = {}) {
  if (!isRepo(projectPath)) {
    throw new Error(`Not a git repository: ${projectPath}`);
  }

  const headRef = opts.head || "HEAD";
  const headSha = resolveRef(headRef, projectPath);
  if (!headSha) {
    throw new Error(`Unknown git ref: ${headRef}`);
  }

  const baseRef = opts.base || defaultBase(projectPath);
  if (!baseRef) {
    throw new Error("No base branch found — pass --base <branch>");
  }

  const baseSha = resolveRef(baseRef, projectPath);
  if (!baseSha) {
    throw new Error(`Unknown git ref: ${baseRef}`);
  }

  // The comparison point is the merge base, so changes already on the base
  // branch are not reported as new.
  let compareSha = baseSha;
  let mergeBaseSha = null;
  if (opts.mergeBase !== false) {
    mergeBaseSha = mergeBase(baseSha, headSha, projectPath);
    if (mergeBaseSha) compareSha = mergeBaseSha;
  }

  const scanOpts = { includeBodies: opts.includeBodies ?? true };

  const baseRoutes = await scanRef(compareSha, projectPath, scanOpts);
  const headRoutes = opts.includeWorktree
    ? await scanWorkingTree(projectPath, scanOpts)
    : await scanRef(headSha, projectPath, scanOpts);

  const result = diffRouteSets(baseRoutes, headRoutes);

  return {
    ...result,
    context: {
      base: baseRef,
      head: headRef,
      mergeBase: mergeBaseSha,
      baseSha: compareSha,
      headSha,
    },
  };
}
