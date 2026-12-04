// src/utils/version.js
// Copyright (c) 2025 Raja Debnath (https://github.com/Raja-Debnath)
// MIT License

import { readFileSync } from "node:fs";

/**
 * Package version, read from package.json at runtime so it never drifts.
 */
export const VERSION = JSON.parse(
  readFileSync(new URL("../../package.json", import.meta.url), "utf-8")
).version;
