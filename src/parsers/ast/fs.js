// src/parsers/ast/fs.js
// Copyright (c) 2025 Raja Debnath (https://github.com/Raja-Debnath)
// MIT License

import fs from "node:fs";

/**
 * The file system the scanner reads from.
 *
 * By default it is the real disk. A git source swaps in a provider that serves
 * the contents of a git ref, so the same scanner runs against a commit without
 * a checkout, a temp directory, or a single write into the repository.
 *
 * A provider implements:
 *   exists(absPath) → boolean
 *   read(absPath)   → string | null
 */
let provider = null;

/**
 * Install a file provider. Pass null to go back to the disk.
 */
export function setFileProvider(next) {
  provider = next;
}

/**
 * The current provider, or null when reading from disk.
 */
export function getFileProvider() {
  return provider;
}

/**
 * Does a file exist?
 */
export function fileExists(absPath) {
  if (provider) return provider.exists(absPath);
  try {
    return fs.statSync(absPath).isFile();
  } catch {
    return false;
  }
}

/**
 * Read a file as text. Returns null when it cannot be read.
 */
export function readTextFile(absPath) {
  if (provider) return provider.read(absPath);
  try {
    return fs.readFileSync(absPath, "utf-8");
  } catch {
    return null;
  }
}
