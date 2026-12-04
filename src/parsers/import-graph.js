// src/parsers/import-graph.js
// Copyright (c) 2025 Raja Debnath (https://github.com/Raja-Debnath)
// MIT License

import t from "@babel/types";

import { parseFile } from "./ast/parse-file.js";
import { extractModuleFacts, unwrap } from "./ast/module-facts.js";
import { extractNestFacts } from "./nestjs.js";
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
   * Everything the scanner needs to know about one file.
   *
   * The file is parsed once; both the Express facts and the NestJS facts
   * come out of that single parse.
   *
   * @returns {{ facts: object, nest: object } | null}
   */
  analyze(absPath) {
    if (this.factsCache.has(absPath)) return this.factsCache.get(absPath);

    const parsed = parseFile(absPath);
    if (!parsed) {
      this.parseErrors.push(absPath);
      this.factsCache.set(absPath, null);
      return null;
    }

    let facts;
    try {
      facts = extractModuleFacts(parsed.ast, absPath);
    } catch (err) {
      // A pathological file — a very deep expression, for instance — must
      // not kill the whole scan.
      this.parseErrors.push(absPath);
      this.factsCache.set(absPath, null);
      return null;
    }

    // Cache the facts before the NestJS pass: resolving a decorator path can
    // ask the graph about this very file, and the answer must not be a
    // re-entered analysis.
    const entry = { facts, nest: null };
    this.factsCache.set(absPath, entry);

    try {
      entry.nest = extractNestFacts(parsed.ast, absPath, this);
    } catch (err) {
      this.parseErrors.push(absPath);
    }

    return entry;
  }

  /**
   * Parsed facts for a file, or null when it cannot be parsed.
   */
  factsFor(absPath) {
    const entry = this.analyze(absPath);
    return entry ? entry.facts : null;
  }

  /**
   * NestJS facts for a file, or null when it cannot be parsed.
   */
  nestFactsFor(absPath) {
    const entry = this.analyze(absPath);
    return entry ? entry.nest : null;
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
   * The file a namespace export stands for.
   *
   *   export * as ns from "./x"   → the file "./x"
   *
   * @returns {string | null} absolute path
   */
  namespaceTarget(file, exportName) {
    const facts = this.factsFor(file);
    if (!facts) return null;

    const entry = facts.exports.get(exportName);

    // export * as ns from "./x"
    if (entry && typeof entry === "object" && entry.reexport && entry.reexport.imported === "*") {
      return resolveSpecifier(entry.reexport.specifier, file);
    }

    // export { ns }  where ns is a namespace import
    if (typeof entry === "string") {
      const binding = facts.imports.get(entry);
      if (binding && binding.imported === "*") {
        return resolveSpecifier(binding.specifier, file);
      }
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
   * The value of a string constant a file exports.
   *
   * Follows re-export chains, the same way exportedInstance does.
   *
   * @returns {string | null}
   */
  exportedConstant(file, exportName, depth = 0) {
    if (depth > MAX_REEXPORT_DEPTH) return null;
    const facts = this.factsFor(file);
    if (!facts) return null;

    let entry = facts.exports.get(exportName);

    // `export * from "./x"` — look the name up in the star target
    if (entry === undefined && facts.exports.has("*")) {
      const star = facts.exports.get("*");
      const target = resolveSpecifier(star.reexport.specifier, file);
      if (!target) return null;
      return this.exportedConstant(target, exportName, depth + 1);
    }

    if (entry === undefined) return null;

    if (entry && typeof entry === "object" && entry.reexport) {
      const { specifier, imported } = entry.reexport;
      const target = resolveSpecifier(specifier, file);
      if (!target) return null;
      if (imported === "*") return this.firstConstantIn(target, depth + 1);
      return this.exportedConstant(target, imported, depth + 1);
    }

    const localName = entry;
    if (facts.constants.has(localName)) return facts.constants.get(localName);

    // A constant built from other values — `const P = `${ApiPath.X}/y`.
    if (facts.constantInits.has(localName)) {
      const resolved = this.resolveString(facts.constantInits.get(localName), file, depth + 1);
      if (resolved !== null) return resolved;
    }

    // the export is a binding imported from another file
    const ref = this.resolveRef(file, localName);
    if (ref) return this.exportedConstant(ref.file, ref.exportName, depth + 1);

    return null;
  }

  /**
   * One member of an exported object or enum.
   *
   *   export const ApiPath = { Emailing: "emailing" }
   *   export enum ApiPath { Emailing = "emailing" }
   *
   * @returns {string | null}
   */
  exportedMember(file, exportName, memberName, depth = 0) {
    if (depth > MAX_REEXPORT_DEPTH) return null;
    const facts = this.factsFor(file);
    if (!facts) return null;

    let entry = facts.exports.get(exportName);

    if (entry === undefined && facts.exports.has("*")) {
      const star = facts.exports.get("*");
      const target = resolveSpecifier(star.reexport.specifier, file);
      if (!target) return null;
      return this.exportedMember(target, exportName, memberName, depth + 1);
    }

    if (entry === undefined) return null;

    if (entry && typeof entry === "object" && entry.reexport) {
      const { specifier, imported } = entry.reexport;
      const target = resolveSpecifier(specifier, file);
      if (!target) return null;
      if (imported === "*") return this.firstMemberIn(target, memberName, depth + 1);
      return this.exportedMember(target, imported, memberName, depth + 1);
    }

    const localName = entry;
    const members = facts.objects.get(localName);
    if (members && members.has(memberName)) return members.get(memberName);

    const ref = this.resolveRef(file, localName);
    if (ref) return this.exportedMember(ref.file, ref.exportName, memberName, depth + 1);

    return null;
  }

  /**
   * First object member with this name, in a file.
   */
  firstMemberIn(file, memberName, depth = 0) {
    if (depth > MAX_REEXPORT_DEPTH) return null;
    const facts = this.factsFor(file);
    if (!facts) return null;
    for (const members of facts.objects.values()) {
      if (members.has(memberName)) return members.get(memberName);
    }
    return null;
  }

  /**
   * The string an expression evaluates to, when it can be worked out.
   *
   *   "/users"                         → "/users"
   *   USERS_PATH                       → the constant
   *   ApiPath.Emailing                 → the member of the object or enum
   *   `${ApiPath.Emailing}/unsubscribe` → "emailing/unsubscribe"
   *   "/api" + "/users"                → "/api/users"
   *
   * A value that cannot be worked out returns null — the caller must not
   * guess.
   */
  resolveString(node, file, depth = 0) {
    if (!node || depth > MAX_REEXPORT_DEPTH) return null;

    const facts = this.factsFor(file);
    if (!facts) return null;

    const target = unwrap(node);

    if (t.isStringLiteral(target)) return target.value;

    if (t.isTemplateLiteral(target)) {
      let out = "";
      for (let i = 0; i < target.quasis.length; i++) {
        out += target.quasis[i].value.cooked ?? target.quasis[i].value.raw;
        if (i >= target.expressions.length) break;

        const value = this.resolveString(target.expressions[i], file, depth + 1);
        if (value === null) return null;
        out += value;
      }
      return out;
    }

    if (t.isIdentifier(target)) {
      if (facts.constants.has(target.name)) return facts.constants.get(target.name);

      // A constant built from other values.
      if (facts.constantInits.has(target.name)) {
        return this.resolveString(facts.constantInits.get(target.name), file, depth + 1);
      }

      const ref = this.resolveRef(file, target.name);
      if (ref) return this.exportedConstant(ref.file, ref.exportName);
      return null;
    }

    if (t.isMemberExpression(target) && !target.computed &&
        t.isIdentifier(target.object) && t.isIdentifier(target.property)) {
      const objectName = target.object.name;
      const memberName = target.property.name;

      const members = facts.objects.get(objectName);
      if (members && members.has(memberName)) return members.get(memberName);

      const ref = this.resolveRef(file, objectName);
      if (ref) return this.exportedMember(ref.file, ref.exportName, memberName);
      return null;
    }

    if (t.isBinaryExpression(target) && target.operator === "+") {
      const left = this.resolveString(target.left, file, depth + 1);
      const right = this.resolveString(target.right, file, depth + 1);
      if (left === null || right === null) return null;
      return left + right;
    }

    return null;
  }

  /**
   * The node a value was built from.
   *
   *   const ROUTES = [{ path: 'health' }]   → the array node
   *   UNPREFIXED_ROUTES                      → the array node of the other file
   *
   * Used for values that are not a plain string — a list of excluded paths,
   * for example.
   */
  resolveNode(node, file, depth = 0) {
    if (!node || depth > MAX_REEXPORT_DEPTH) return null;
    const facts = this.factsFor(file);
    if (!facts) return null;

    const target = unwrap(node);
    if (!t.isIdentifier(target)) return target;

    const local = facts.variableInits.get(target.name);
    if (local) return this.resolveNode(local, file, depth + 1);

    const ref = this.resolveRef(file, target.name);
    if (ref) {
      const other = this.factsFor(ref.file);
      const init = other?.variableInits.get(ref.exportName);
      if (init) return this.resolveNode(init, ref.file, depth + 1);
    }

    return null;
  }

  /**
   * First string constant declared in a file.
   */
  firstConstantIn(file, depth = 0) {
    if (depth > MAX_REEXPORT_DEPTH) return null;
    const facts = this.factsFor(file);
    if (!facts) return null;
    for (const value of facts.constants.values()) return value;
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
