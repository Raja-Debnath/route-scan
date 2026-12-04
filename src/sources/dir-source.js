// src/sources/dir-source.js
// Copyright (c) 2025 Raja Debnath (https://github.com/Raja-Debnath)
// MIT License

import { findSourceFiles } from "../parsers/express.js";

/**
 * A source that reads the working directory.
 *
 * No provider is installed — the parser reads from disk by default. The
 * scanner sees the same interface either way, which is what lets the diff
 * engine run against a git ref and against the working tree with the same code.
 *
 * @param {string} projectPath
 * @returns {Promise<{ files: string[], provider: null }>}
 */
export async function dirSource(projectPath) {
  const files = await findSourceFiles(projectPath);
  return { files, provider: null };
}
