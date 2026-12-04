// src/utils/errors.js
// Copyright (c) 2025 Raja Debnath (https://github.com/Raja-Debnath)
// MIT License

/**
 * Error carrying a CLI exit code.
 * 2 = usage error, 1 = runtime failure, 3 = breaking changes found.
 */
export class CliError extends Error {
  constructor(message, exitCode = 2) {
    super(message);
    this.name = "CliError";
    this.exitCode = exitCode;
  }
}
