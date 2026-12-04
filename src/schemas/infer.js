// src/schemas/infer.js
// Copyright (c) 2025 Raja Debnath (https://github.com/Raja-Debnath)
// MIT License

import t from "@babel/types";

import { parseFile } from "../parsers/ast/parse-file.js";
import { resolveSpecifier } from "../parsers/ast/resolve-spec.js";
import { fieldsToJsonSchema, confidenceOf } from "./fields.js";
import { sampleForFields } from "./sample.js";
import { zodBindings, parseZodType } from "./zod.js";
import { joiBindings, parseJoiType } from "./joi.js";
import { collectTsTypes, parseTsObject, parseTsType } from "./ts-types.js";
import { parseJsonSchemaLiteral } from "./json-schema.js";

/**
 * Methods that carry a request body.
 */
const BODY_METHODS = new Set(["POST", "PUT", "PATCH"]);

/**
 * Method names that mean "this call validates the body".
 */
const PARSE_METHODS = new Set([
  "parse", "safeParse", "parseAsync", "safeParseAsync",
  "validate", "validateAsync", "attempt", "assert",
]);

/**
 * Per-file definitions: variables, types, and library bindings.
 */
class FileDefs {
  constructor(absPath) {
    this.path = absPath;
    this.vars = new Map();      // name → init node
    this.types = new Map();     // name → { kind, node }
    this.exportedVars = new Set();
    this.exportedTypes = new Set();
    this.zodNames = new Set();
    this.joiNames = new Set();
    this.facts = null;
  }
}

const defsCache = new Map();

/**
 * Collect the definitions of a file. Cached per path.
 */
export function fileDefs(absPath, graph) {
  if (defsCache.has(absPath)) return defsCache.get(absPath);

  const parsed = parseFile(absPath);
  const defs = new FileDefs(absPath);

  if (parsed) {
    for (const statement of statementsOf(parsed.ast)) {
      if (t.isVariableDeclaration(statement)) {
        for (const decl of statement.declarations) {
          if (!t.isIdentifier(decl.id)) continue;
          defs.vars.set(decl.id.name, decl.init ?? null);
          if (statement.exported) defs.exportedVars.add(decl.id.name);
        }
        continue;
      }

      if (t.isTSInterfaceDeclaration(statement) && statement.id) {
        defs.types.set(statement.id.name, { kind: "interface", node: statement });
        if (statement.exported) defs.exportedTypes.add(statement.id.name);
        continue;
      }

      if (t.isTSTypeAliasDeclaration(statement) && statement.id) {
        defs.types.set(statement.id.name, { kind: "alias", node: statement });
        if (statement.exported) defs.exportedTypes.add(statement.id.name);
        continue;
      }

      // NestJS DTO classes.
      if (t.isClassDeclaration(statement) && statement.id) {
        defs.types.set(statement.id.name, { kind: "class", node: statement });
        if (statement.exported) defs.exportedTypes.add(statement.id.name);
      }
    }

    const facts = graph?.factsFor(absPath);
    if (facts) {
      defs.facts = facts;
      for (const name of zodBindings(facts)) defs.zodNames.add(name);
      for (const name of joiBindings(facts)) defs.joiNames.add(name);
    }
  }

  defsCache.set(absPath, defs);
  return defs;
}

/**
 * Top-level statements, with export wrappers removed.
 */
function statementsOf(ast) {
  const out = [];
  for (const statement of ast.program.body) {
    if (
      t.isExportNamedDeclaration(statement) ||
      t.isExportDefaultDeclaration(statement)
    ) {
      const decl = statement.declaration;
      if (!decl) continue;
      if (t.isVariableDeclaration(decl)) {
        for (const d of decl.declarations) {
          if (t.isIdentifier(d.id)) {
            d.exported = true;
          }
        }
      }
      decl.exported = true;
      out.push(decl);
      continue;
    }
    out.push(statement);
  }
  return out;
}

/**
 * Resolve a schema reference found in a route registration.
 *
 * @returns {{ fields, source, confidence } | null}
 */
function resolveSchema(ref, defs, graph, seen = new Set()) {
  if (!ref) return null;

  // ── direct schema expression ─────────────────────────────────────────────
  if (ref.kind === "expression") {
    return parseSchemaExpression(ref.node, defs);
  }

  // ── identifier ───────────────────────────────────────────────────────────
  if (ref.kind === "identifier") {
    const name = ref.name;
    if (seen.has(name)) return null;
    seen.add(name);

    const local = defs.vars.get(name);
    if (local) {
      const parsed = parseSchemaExpression(local, defs);
      if (parsed) return parsed;
    }

    const localType = defs.types.get(name);
    if (localType) {
      const fields = parseTsTypeObject(localType);
      if (fields) return { fields, source: "ts-type", confidence: confidenceOf(fields) };
    }

    // imported symbol
    const info = defs.facts?.imports?.get(name);
    if (info && graph) {
      const target = resolveSpecifier(info.specifier, defs.path);
      if (target) {
        const targetDefs = fileDefs(target, graph);
        const localName = info.imported === "default" ? "default" : info.imported;
        const exported = targetDefs.vars.get(localName);
        if (exported) {
          const parsed = parseSchemaExpression(exported, targetDefs);
          if (parsed) return parsed;
        }
        const exportedType = targetDefs.types.get(localName);
        if (exportedType) {
          const fields = parseTsTypeObject(exportedType);
          if (fields) return { fields, source: "ts-type", confidence: confidenceOf(fields) };
        }
      }
    }

    return null;
  }

  return null;
}

/**
 * Parse a schema expression (a variable initialiser).
 */
function parseSchemaExpression(node, defs) {
  if (!node) return null;

  if (t.isCallExpression(node)) {
    // Zod
    if (defs.zodNames.size) {
      const parsed = parseZodType(node, defs.zodNames);
      if (parsed.type === "object" && parsed.fields) {
        return { fields: parsed.fields, source: "zod", confidence: confidenceOf(parsed.fields) };
      }
    }

    // Joi
    if (defs.joiNames.size) {
      const parsed = parseJoiType(node, defs.joiNames);
      if (parsed.type === "object" && parsed.fields) {
        return { fields: parsed.fields, source: "joi", confidence: confidenceOf(parsed.fields) };
      }
    }
  }

  // JSON Schema literal
  if (t.isObjectExpression(node)) {
    const fields = parseJsonSchemaLiteral(node);
    if (fields && fields.length) {
      return { fields, source: "json-schema", confidence: confidenceOf(fields) };
    }
  }

  return null;
}

/**
 * Fields of a TypeScript interface / type alias.
 */
function parseTsTypeObject(decl) {
  if (!decl) return null;

  if (decl.kind === "interface") {
    return parseTsObject({ type: "TSTypeLiteral", members: decl.node.body.body });
  }

  if (decl.kind === "class") {
    const members = decl.node.body.body
      .filter(member => t.isClassProperty(member) && !member.computed)
      .map(member => ({
        type: "TSPropertySignature",
        key: member.key,
        optional: member.optional,
        typeAnnotation: member.typeAnnotation,
      }));
    return parseTsObject({ type: "TSTypeLiteral", members });
  }

  const parsed = parseTsType(decl.node.typeAnnotation);
  if (parsed.type === "object" && parsed.fields) return parsed.fields;
  return null;
}

/**
 * Find a schema reference inside a registration's arguments and handler.
 */
function findSchemaRef(args, handler, defs) {
  for (const arg of args ?? []) {
    const ref = schemaRefIn(arg, defs);
    if (ref) return ref;
  }

  if (handler) {
    const ref = schemaRefIn(handler, defs);
    if (ref) return ref;
  }

  return null;
}

/**
 * A schema reference inside one expression.
 */
function schemaRefIn(node, defs) {
  if (!node) return null;

  // schema.parse(req.body) / schema.safeParse(...)
  if (t.isCallExpression(node) && t.isMemberExpression(node.callee)) {
    const property = node.callee.property;
    if (t.isIdentifier(property) && PARSE_METHODS.has(property.name)) {
      const object = node.callee.object;
      if (t.isIdentifier(object)) return { kind: "identifier", name: object.name };
      if (t.isCallExpression(object)) {
        const inner = schemaRefIn(object, defs);
        if (inner) return inner;
      }
    }
  }

  // validate(schema) — a middleware factory call
  if (t.isCallExpression(node) && t.isIdentifier(node.callee)) {
    for (const argument of node.arguments) {
      if (t.isIdentifier(argument)) return { kind: "identifier", name: argument.name };
    }
  }

  // Direct schema expression: z.object({...})
  if (t.isCallExpression(node)) {
    const callee = node.callee;
    if (t.isMemberExpression(callee) && t.isIdentifier(callee.object)) {
      if (defs.zodNames.has(callee.object.name) && callee.property.name === "object") {
        return { kind: "expression", node };
      }
      if (defs.joiNames.has(callee.object.name) && callee.property.name === "object") {
        return { kind: "expression", node };
      }
    }
  }

  // Identifier
  if (t.isIdentifier(node)) return { kind: "identifier", name: node.name };

  // Inside a handler body: schema.parse(req.body) somewhere in the function.
  if (t.isFunctionExpression(node) || t.isArrowFunctionExpression(node) || t.isFunctionDeclaration(node)) {
    return searchBody(node.body, defs);
  }

  return null;
}

/**
 * Walk a function body looking for a schema call.
 */
function searchBody(node, defs) {
  let found = null;

  walkAst(node, child => {
    if (found) return;
    if (!t.isCallExpression(child)) return;
    if (!t.isMemberExpression(child.callee)) return;
    const property = child.callee.property;
    if (!t.isIdentifier(property) || !PARSE_METHODS.has(property.name)) return;
    const object = child.callee.object;
    if (t.isIdentifier(object)) found = { kind: "identifier", name: object.name };
  });

  return found;
}

/**
 * Minimal AST walker.
 */
function walkAst(node, visit) {
  if (!node || typeof node !== "object") return;
  if (Array.isArray(node)) {
    for (const child of node) walkAst(child, visit);
    return;
  }
  if (typeof node.type !== "string") return;

  visit(node);

  for (const key of Object.keys(node)) {
    if (key === "loc" || key === "leadingComments" || key === "trailingComments") continue;
    walkAst(node[key], visit);
  }
}

/**
 * TypeScript DTO on a handler parameter: `create(@Body() dto: CreateUserDto)`.
 */
function tsDtoRef(handler) {
  if (
    !t.isFunctionExpression(handler) &&
    !t.isArrowFunctionExpression(handler) &&
    !t.isObjectMethod(handler) &&
    !t.isClassMethod(handler)
  ) {
    return null;
  }

  for (const param of handler.params) {
    const annotation = param.typeAnnotation?.typeAnnotation;
    if (!annotation) continue;

    // Only parameters that carry a body.
    if (!hasBodyDecorator(param)) continue;

    if (t.isTSTypeReference(annotation) && t.isIdentifier(annotation.typeName)) {
      return { kind: "identifier", name: annotation.typeName.name };
    }
  }

  return null;
}

/**
 * Does this parameter have a @Body() decorator?
 */
function hasBodyDecorator(param) {
  const decorators = param.decorators || [];
  for (const decorator of decorators) {
    const expression = decorator.expression;
    if (!t.isCallExpression(expression)) continue;
    if (!t.isIdentifier(expression.callee)) continue;
    if (expression.callee.name === "Body") return true;
  }
  return false;
}

/**
 * Infer request bodies for a set of registrations.
 *
 * @param {Array<{ route, registration, file }>} targets
 * @param {import("../parsers/import-graph.js").ImportGraph} graph
 * @returns {Map<string, { source, confidence, schema, example, fields }>} keyed by route identity
 */
export function inferRequestBodies(targets, graph, opts = {}) {
  const results = new Map();

  for (const target of targets) {
    const { route, registration, file } = target;

    if (!BODY_METHODS.has(route.method)) continue;

    const defs = fileDefs(file, graph);
    const ref = tsDtoRef(registration.handler)
      || findSchemaRef(registration.args, registration.handler, defs);

    if (!ref) continue;

    const resolved = resolveSchema(ref, defs, graph);
    if (!resolved || !resolved.fields || !resolved.fields.length) continue;

    const fields = resolved.fields;
    const example = sampleForFields(fields, { includeOptional: opts.includeOptional });

    results.set(routeKey(route), {
      source: resolved.source,
      confidence: resolved.confidence,
      schema: fieldsToJsonSchema(fields),
      example,
      fields: fields.map(f => ({ name: f.name, type: f.type, required: f.required })),
    });
  }

  return results;
}

/**
 * Stable identity of a route.
 */
export function routeKey(route) {
  return `${route.method}:${route.fullPath}:${route.file}:${route.line}`;
}

/**
 * Clear the cached file definitions (used by tests).
 */
export function clearSchemaCache() {
  defsCache.clear();
}
