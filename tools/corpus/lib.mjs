// tools/corpus/lib.mjs
// Shared helpers for the corpus tools.
//
// Copyright (c) 2025 Raja Debnath (https://github.com/Raja-Debnath)
// MIT License

import fs from "node:fs";
import path from "node:path";

import { parse } from "@babel/parser";

/** Where the cloned repositories live. */
export const CORPUS_ROOT = process.env.CORPUS_ROOT ?? "/tmp/corpus";

/** Directories that hold no source worth reading. */
const SKIP_DIRS = new Set([
  "node_modules", ".git", "dist", "build", "coverage", ".next", "out",
]);

/** The HTTP methods a NestJS handler may carry. */
export const VERBS = ["Get", "Post", "Put", "Patch", "Delete", "Options", "Head", "All"];

/**
 * The source files of a project.
 *
 * @param {string} dir - absolute path
 * @returns {string[]} absolute paths
 */
export function sourceFiles(dir) {
  const files = [];

  const walk = (current) => {
    let entries;
    try {
      entries = fs.readdirSync(current, { withFileTypes: true });
    } catch {
      return;
    }

    for (const entry of entries) {
      if (SKIP_DIRS.has(entry.name)) continue;
      const full = path.join(current, entry.name);
      if (entry.isDirectory()) walk(full);
      else if (/\.(tsx?|jsx?|mjs|cjs)$/.test(entry.name)) files.push(full);
    }
  };

  walk(dir);
  return files;
}

/**
 * Parse a file, with the plugins a TypeScript project needs.
 *
 * @returns {object | null} the AST, or null when the file does not parse
 */
export function parseFile(file) {
  try {
    return parse(fs.readFileSync(file, "utf-8"), {
      sourceType: "unambiguous",
      errorRecovery: true,
      plugins: ["typescript", "jsx", "classProperties", "decorators-legacy", "topLevelAwait"],
    });
  } catch {
    return null;
  }
}

/**
 * The decorated handlers of a project, counted from the source.
 *
 * A handler is a method of a class that carries an HTTP decorator. The
 * project may be an Express project, a NestJS project, or both.
 *
 * @param {string} dir - absolute path
 * @returns {Array<{ file: string, line: number, cls: string, verb: string }>}
 */
export function groundTruth(dir) {
  const found = [];

  for (const file of sourceFiles(dir)) {
    const source = fs.readFileSync(file, "utf-8");
    if (!source.includes("@nestjs/")) continue;

    const ast = parseFile(file);
    if (!ast) continue;

    for (const statement of ast.program.body) {
      const decl = statement.type === "ExportNamedDeclaration" ? statement.declaration : statement;
      if (decl?.type !== "ClassDeclaration") continue;

      const isController = (decl.decorators ?? []).some(d => d.expression?.callee?.name === "Controller");
      if (!isController) continue;

      for (const member of decl.body.body) {
        for (const decorator of member.decorators ?? []) {
          const verb = decorator.expression?.callee?.name;
          if (!VERBS.includes(verb)) continue;
          found.push({
            file: path.relative(dir, file),
            line: member.loc?.start?.line ?? 0,
            cls: decl.id.name,
            verb,
          });
        }
      }
    }
  }

  return found;
}
