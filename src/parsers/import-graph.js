// src/parsers/import-graph.js
// Copyright (c) 2025 Raja Debnath (https://github.com/Raja-Debnath)
// MIT License

import { parseFile } from "./ast/parse-file.js";
import { extractModuleFacts } from "./ast/module-facts.js";
import { resolveSpecifier } from "./ast/resolve-spec.js";

const MAX_REEXPORT_DEPTH = 5;

/**
 * The module graph of a project.
 *
 * Answers two questions:
 *   1. What file does this local name point at?
 *   2. Which Express instance does this file export under that name?
 */
export class ImportGraph {
  constructor(root) {
    this.root = root;
    this.factsCache = new Map();
    this.parseErrors = [];
  }

  /**
   * Parsed facts for a file, or null when it cannot be parsed.
   */
  factsFor(absPath) {
    if (this.factsCache.has(absPath)) return this.factsCache.get(absPath);

    const parsed = parseFile(absPath);
    if (!parsed) {
      this.parseErrors.push(absPath);
      this.factsCache.set(absPath, null);
      return null;
    }

    const facts = extractModuleFacts(parsed.ast, absPath);
    this.factsCache.set(absPath, facts);
    return facts;
  }

  /**
   * Where does a local name in a file point?
   * @returns {{ file: string, exportName: string } | null}
   */
  resolveRef(fromFile, localName) {
    const facts = this.factsFor(fromFile);
    if (!facts) return null;

    const imported = facts.imports.get(localName);
    if (imported) {
      const file = resolveSpecifier(imported.specifier, fromFile);
      if (!file) return null;
      return { file, exportName: imported.imported === "*" ? "default" : imported.imported };
    }

    const required = facts.requires.get(localName);
    if (required) {
      const file = resolveSpecifier(required.specifier, fromFile);
      if (!file) return null;
      return { file, exportName: required.imported };
    }

    return null;
  }

  /**
   * Which Express instance does a file export under a given name?
   * Follows re-export chains.
   *
   * @returns {{ file: string, localName: string } | null}
   */
  exportedInstance(file, exportName, depth = 0) {
    if (depth > MAX_REEXPORT_DEPTH) return null;
    const facts = this.factsFor(file);
    if (!facts) return null;

    let entry = facts.exports.get(exportName);

    // `export * from "./x"` — look the name up in the star target
    if (entry === undefined && facts.exports.has("*")) {
      const star = facts.exports.get("*");
      const target = resolveSpecifier(star.reexport.specifier, file);
      if (!target) return null;
      return this.exportedInstance(target, exportName, depth + 1);
    }

    if (entry === undefined) return null;

    // re-export: export { a } from "./x" / module.exports = require("./x")
    if (entry && typeof entry === "object" && entry.reexport) {
      const { specifier, imported } = entry.reexport;
      const target = resolveSpecifier(specifier, file);
      if (!target) return null;
      if (imported === "*") return this.firstInstanceIn(target, depth + 1);
      return this.exportedInstance(target, imported, depth + 1);
    }

    const localName = entry;
    if (facts.instances.has(localName)) return { file, localName };

    // the export is a binding imported from another file
    const ref = this.resolveRef(file, localName);
    if (ref) return this.exportedInstance(ref.file, ref.exportName, depth + 1);

    return null;
  }

  /**
   * First Express instance declared in a file.
   */
  firstInstanceIn(file, depth = 0) {
    if (depth > MAX_REEXPORT_DEPTH) return null;
    const facts = this.factsFor(file);
    if (!facts) return null;
    for (const localName of facts.instances.keys()) return { file, localName };
    return null;
  }
}
