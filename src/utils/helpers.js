// src/utils/helpers.js
// Copyright (c) 2025 Raja Debnath (https://github.com/Raja-Debnath)
// MIT License

import fs from "fs";
import path from "path";

/**
 * Parse CLI arguments.
 * Supports: route-scan [projectPath] [--list]
 */
export function parseArgs(argv) {
  const flags = { list: false };
  const positional = [];

  for (const arg of argv) {
    if (arg === "--list") flags.list = true;
    else if (!arg.startsWith("--")) positional.push(arg);
  }

  return {
    projectPath: positional[0] || ".",
    flags,
  };
}

/**
 * Resolve project path and derive output paths.
 */
export function resolvePaths(projectPath) {
  const resolvedProject = path.resolve(projectPath);
  const projectName     = path.basename(resolvedProject);
  const outputDir       = path.join(resolvedProject, "route-scanner");

  return { resolvedProject, projectName, outputDir };
}

/**
 * Ensure a directory exists, create it if not.
 */
export function ensureDir(dirPath) {
  if (!fs.existsSync(dirPath)) {
    fs.mkdirSync(dirPath, { recursive: true });
  }
}

/**
 * Capitalize and humanize a string.
 * camelCase / snake_case / kebab-case → Title Case Words
 */
export function cap(s) {
  if (!s) return "";
  return s
    .replace(/([a-z])([A-Z])/g, "$1 $2")
    .replace(/[_-]+/g, " ")
    .replace(/^\w/, c => c.toUpperCase());
}
