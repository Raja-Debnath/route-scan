// src/parsers/ast/module-facts.js
// Copyright (c) 2025 Raja Debnath (https://github.com/Raja-Debnath)
// MIT License

import babelTraverse from "@babel/traverse";
import t from "@babel/types";

const traverse = babelTraverse.default || babelTraverse;

/** HTTP methods that register a route. */
export const HTTP_METHODS = new Set([
  "get", "post", "put", "patch", "delete", "options", "head", "all",
]);

/**
 * Static string value of a node, or null when it is not statically known.
 * Template literals without expressions count as static.
 */
/**
 * Name of a middleware argument: an identifier, or the callee of a call.
 */
export function argumentName(node) {
  if (!node) return null;
  if (t.isIdentifier(node)) return node.name;
  if (t.isCallExpression(node) && t.isIdentifier(node.callee)) return node.callee.name;
  return null;
}

/**
 * Strip TypeScript and parenthesis wrappers from an expression.
 *
 *   express() as Express        → express()
 *   (express())                 → express()
 *   express()!                  → express()
 */
export function unwrap(node) {
  let current = node;
  for (let i = 0; i < 10 && current; i++) {
    if (
      t.isTSAsExpression(current) ||
      t.isTSSatisfiesExpression(current) ||
      t.isTSNonNullExpression(current) ||
      t.isTSInstantiationExpression(current) ||
      t.isTypeCastExpression(current) ||
      t.isParenthesizedExpression(current)
    ) {
      current = current.expression;
      continue;
    }
    break;
  }
  return current;
}

export function literalString(node) {
  if (!node) return null;
  node = unwrap(node);
  if (t.isStringLiteral(node)) return node.value;
  if (t.isTemplateLiteral(node) && node.expressions.length === 0) {
    return node.quasis.map(q => q.value.cooked ?? q.value.raw).join("");
  }
  return null;
}

function importedNameOf(specifier) {
  if (t.isImportDefaultSpecifier(specifier)) return "default";
  if (t.isImportNamespaceSpecifier(specifier)) return "*";
  if (t.isImportSpecifier(specifier)) {
    const imported = specifier.imported;
    return t.isIdentifier(imported) ? imported.name : imported.value;
  }
  return "default";
}

/**
 * Extract everything we need to know about one file:
 * imports, requires, Express instances, route registrations, mounts, exports.
 *
 * @param {object} ast - Babel AST
 * @param {string} absPath - absolute path of the file
 */
export function extractModuleFacts(ast, absPath) {
  const facts = {
    file: absPath,
    imports: new Map(),    // localName -> { specifier, imported }
    requires: new Map(),   // localName -> { specifier, imported }
    instances: new Map(),  // localName -> { kind: "app" | "router" }
    exports: new Map(),    // exportName -> localName | { reexport: { specifier, imported } }
    constants: new Map(),  // localName -> string value of a module-level string constant
  constantInits: new Map(),  // localName -> the node the constant was built from
  variableInits: new Map(),  // localName -> the node every module-level variable was built from
    objects: new Map(),    // localName -> Map<property, string> of a const object or enum
    dynamicImports: new Set(), // specifiers pulled in with import()
    registrations: [],     // { instance, method, path, line, handler }
    mounts: [],            // { parent, prefix, target, line }
    skipped: [],           // { reason, line }
    express: {},           // { default, namespace, Router }
  };

  // ── Pass 1: imports and requires (top level) ────────────────────────────────
  for (const stmt of ast.program.body) {
    // import express = require("express")
    if (t.isTSImportEqualsDeclaration(stmt) && stmt.moduleReference) {
      const reference = stmt.moduleReference;
      const specifier = t.isTSExternalModuleReference(reference)
        ? literalString(reference.expression)
        : null;
      if (specifier !== null) {
        facts.imports.set(stmt.id.name, { specifier, imported: "default" });
      }
      continue;
    }

    if (t.isImportDeclaration(stmt)) {
      const specifier = stmt.source.value;
      for (const s of stmt.specifiers) {
        const local = s.local.name;
        facts.imports.set(local, { specifier, imported: importedNameOf(s) });
      }
      continue;
    }

    if (!t.isVariableDeclaration(stmt)) continue;
    for (const decl of stmt.declarations) {
      // require("express") or require("express").default / .Router
      let call = null;
      let imported = "default";

      if (t.isCallExpression(decl.init)) {
        call = decl.init;
      } else if (t.isMemberExpression(decl.init) && t.isCallExpression(decl.init.object)) {
        call = decl.init.object;
        const prop = decl.init.computed
          ? literalString(decl.init.property)
          : (t.isIdentifier(decl.init.property) ? decl.init.property.name : null);
        if (prop) imported = prop;
      }

      if (!call) continue;
      if (!t.isIdentifier(call.callee) || call.callee.name !== "require") continue;
      const specifier = literalString(call.arguments[0]);
      if (specifier === null) continue;

      if (t.isIdentifier(decl.id)) {
        facts.requires.set(decl.id.name, { specifier, imported });
      } else if (t.isObjectPattern(decl.id)) {
        for (const prop of decl.id.properties) {
          if (!t.isObjectProperty(prop)) continue;
          const key = t.isIdentifier(prop.key) ? prop.key.name : prop.key.value;
          const local = t.isIdentifier(prop.value) ? prop.value.name : key;
          facts.requires.set(local, { specifier, imported: key });
        }
      }
    }
  }

  // ── Pass 1b: module-level string constants and dynamic imports ───────────
  // import("./routes") — a module edge we cannot follow statically
  traverse(ast, {
    CallExpression(path) {
      const callee = unwrap(path.node.callee);
      const isImport = t.isImport(callee) ||
        (t.isIdentifier(callee) && callee.name === "import");
      if (!isImport) return;

      const specifier = literalString(path.node.arguments[0]);
      if (specifier !== null) facts.dynamicImports.add(specifier);
    },
  });

  for (const stmt of ast.program.body) {
    // enum ApiPath { Emailing = "emailing" }
    const enumNode = t.isTSEnumDeclaration(stmt)
      ? stmt
      : (t.isExportNamedDeclaration(stmt) && t.isTSEnumDeclaration(stmt.declaration)
        ? stmt.declaration
        : null);

    if (enumNode && enumNode.id) {
      const members = new Map();
      for (const member of enumNode.members) {
        const key = t.isIdentifier(member.id) ? member.id.name : member.id.value;
        const value = literalString(member.initializer);
        if (value !== null) members.set(key, value);
      }
      facts.objects.set(enumNode.id.name, members);
      continue;
    }

    // `export const X = ...` — the declaration sits inside the export.
    const varStmt = t.isExportNamedDeclaration(stmt) && t.isVariableDeclaration(stmt.declaration)
      ? stmt.declaration
      : stmt;
    if (!t.isVariableDeclaration(varStmt)) continue;

    for (const decl of varStmt.declarations) {
      if (!t.isIdentifier(decl.id)) continue;
      // The node is pruned: keeping the original would keep the whole
      // parsed file alive for as long as the facts are cached.
      if (decl.init) facts.variableInits.set(decl.id.name, pruneNode(decl.init));

      const value = literalString(decl.init);
      if (value !== null) {
        facts.constants.set(decl.id.name, value);
        facts.constantInits.set(decl.id.name, decl.init);
        continue;
      }

      // A constant built from other values — `const P = `${ApiPath.X}/y``.
      // The value is worked out later, by the import graph.
      if (decl.init && (t.isTemplateLiteral(unwrap(decl.init)) || t.isBinaryExpression(unwrap(decl.init)))) {
        facts.constantInits.set(decl.id.name, decl.init);
        continue;
      }

      // const ApiPath = { Emailing: "emailing" }
      const init = unwrap(decl.init);
      if (!t.isObjectExpression(init)) continue;

      const members = new Map();
      for (const prop of init.properties) {
        if (!t.isObjectProperty(prop)) continue;
        const key = t.isIdentifier(prop.key) ? prop.key.name : prop.key.value;
        const propValue = literalString(prop.value);
        if (propValue !== null) members.set(key, propValue);
      }
      if (members.size) facts.objects.set(decl.id.name, members);
    }
  }

  // Which local names refer to the express module?
  for (const [local, info] of facts.imports) {
    if (info.specifier !== "express") continue;
    if (info.imported === "default") facts.express.default = local;
    else if (info.imported === "*") facts.express.namespace = local;
    else if (info.imported === "Router") facts.express.Router = local;
  }
  for (const [local, info] of facts.requires) {
    if (info.specifier !== "express") continue;
    if (info.imported === "default") facts.express.default = local;
    else if (info.imported === "Router") facts.express.Router = local;
  }

  const isExpressModuleName = name =>
    name === facts.express.default || name === facts.express.namespace;

  const isRequireOfExpress = node =>
    t.isCallExpression(node) &&
    t.isIdentifier(node.callee) &&
    node.callee.name === "require" &&
    literalString(node.arguments[0]) === "express";

  /**
   * Is this expression the creation of an Express app or router?
   */
  function instanceKind(rawInit) {
    const init = unwrap(rawInit);
    if (!t.isCallExpression(init)) return null;
    const callee = unwrap(init.callee);

    // express()  /  namespace()
    if (t.isIdentifier(callee) && isExpressModuleName(callee.name)) return "app";

    // express.Router()
    if (t.isMemberExpression(callee) && !callee.computed &&
        t.isIdentifier(callee.object) && isExpressModuleName(callee.object.name) &&
        t.isIdentifier(callee.property) && callee.property.name === "Router") {
      return "router";
    }

    // Router()
    if (t.isIdentifier(callee) && facts.express.Router && callee.name === facts.express.Router) {
      return "router";
    }

    // require("express")()
    if (isRequireOfExpress(init)) return "app";

    // require("express").Router()
    if (t.isMemberExpression(callee) && !callee.computed &&
        isRequireOfExpress(callee.object) &&
        t.isIdentifier(callee.property) && callee.property.name === "Router") {
      return "router";
    }

    // require("express").default()
    if (t.isMemberExpression(callee) && !callee.computed &&
        isRequireOfExpress(callee.object) &&
        t.isIdentifier(callee.property) && callee.property.name === "default") {
      return "app";
    }

    return null;
  }

  // ── Pass 2: instances, registrations, mounts ───────────────────────────────
  traverse(ast, {
    VariableDeclarator(path) {
      if (!t.isIdentifier(path.node.id)) return;

      const kind = instanceKind(path.node.init);
      if (kind) {
        facts.instances.set(path.node.id.name, { kind });
        return;
      }

      // const ctx = { app: express() } — the instance lives on an object.
      const init = unwrap(path.node.init);
      if (!t.isObjectExpression(init)) return;

      for (const prop of init.properties) {
        if (!t.isObjectProperty(prop)) continue;
        const key = t.isIdentifier(prop.key) ? prop.key.name : prop.key.value;
        if (!key) continue;
        const propKind = instanceKind(prop.value);
        if (propKind) facts.instances.set(`${path.node.id.name}.${key}`, { kind: propKind });
      }
    },

    CallExpression(path) {
      const callee = unwrap(path.node.callee);
      if (!t.isMemberExpression(callee)) return;

      // app["get"]("/x", h) — a computed property with a static name
      let prop = null;
      if (!callee.computed && t.isIdentifier(callee.property)) {
        prop = callee.property.name;
      } else if (callee.computed) {
        const literal = literalString(callee.property);
        if (literal === null) return;
        prop = literal;
      } else {
        return;
      }

      // Express method names are case-insensitive: app.GET works.
      const method = prop.toLowerCase();
      const obj = unwrap(callee.object);

      // ── route registration ────────────────────────────────────────────────
      if (HTTP_METHODS.has(method)) {
        const instanceName = instanceNameOf(obj, facts);

        // instance.get("/path", handler)
        if (instanceName) {
          const argument = path.node.arguments[0];
          const routePath = literalString(argument) ?? constantValue(argument, facts);

          if (routePath === null) {
            // The path may still be a constant, an enum member or a template
            // literal — resolved with the import graph.
            facts.registrations.push({
              instance: instanceName,
              method: method.toUpperCase(),
              path: null,
              pathNode: argument,
              line: path.node.loc?.start.line,
              handler: path.node.arguments[1] || null,
              args: path.node.arguments.slice(1),
              guardNames: [],
            });
            return;
          }

          facts.registrations.push({
            instance: instanceName,
            method: method.toUpperCase(),
            path: routePath,
            line: path.node.loc?.start.line,
            handler: path.node.arguments[1] || null,
            args: path.node.arguments.slice(1),
            guardNames: path.node.arguments.slice(1).map(argumentName).filter(Boolean),
          });
          return;
        }

        // instance.route("/p").get(handler) / .get().post() chains
        const chained = unwrapRouteChain(obj);
        if (chained && facts.instances.has(chained.instance)) {
          facts.registrations.push({
            instance: chained.instance,
            method: method.toUpperCase(),
            path: chained.path,
            line: path.node.loc?.start.line,
            handler: path.node.arguments[0] || null,
            args: path.node.arguments.slice(0),
            guardNames: path.node.arguments.slice(0).map(argumentName).filter(Boolean),
          });
        }
        return;
      }

      // ── mount ─────────────────────────────────────────────────────────────
      if (prop !== "use") return;
      const parentName = instanceNameOf(obj, facts);
      if (!parentName) return;

      const args = path.node.arguments;

      facts.mounts.push({
        parent: parentName,
        args,
        line: path.node.loc?.start.line,
      });
    },
  });

  // ── Pass 3: exports ────────────────────────────────────────────────────────
  collectExports(ast, facts);

  return facts;
}

/**
 * A copy of a node, small enough to keep.
 *
 * Only the shape a list of values needs is kept — arrays, objects, literals.
 * The original node is not, because it would keep the whole parsed file
 * alive in the facts cache.
 */
function pruneNode(node, depth = 0) {
  if (!node || depth > 6) return null;

  if (t.isArrayExpression(node)) {
    return {
      type: "ArrayExpression",
      elements: node.elements.map(element => pruneNode(element, depth + 1)).filter(Boolean),
    };
  }

  if (t.isObjectExpression(node)) {
    return {
      type: "ObjectExpression",
      properties: node.properties.map(prop => pruneNode(prop, depth + 1)).filter(Boolean),
    };
  }

  if (t.isObjectProperty(node)) {
    return {
      type: "ObjectProperty",
      key: t.isIdentifier(node.key) ? { type: "Identifier", name: node.key.name } : node.key,
      value: pruneNode(node.value, depth + 1),
    };
  }

  if (t.isSpreadElement(node)) {
    return { type: "SpreadElement", argument: pruneNode(node.argument, depth + 1) };
  }

  if (
    t.isIdentifier(node) || t.isStringLiteral(node) ||
    t.isNumericLiteral(node) || t.isBooleanLiteral(node) || t.isNullLiteral(node)
  ) {
    return { type: node.type, name: node.name, value: node.value };
  }

  return null;
}

/**
 * The value of a string constant, when the argument names one.
 *
 *   app.get(USERS_PATH, h)   → "/users"
 *
 * Only module-level constants of the same file are known here. Constants
 * imported from another file are resolved later, with the import graph.
 */
export function constantValue(node, facts) {
  const target = unwrap(node);
  if (!t.isIdentifier(target)) return null;
  return facts.constants.has(target.name) ? facts.constants.get(target.name) : null;
}

/**
 * The instance a call is made on, if it is a known Express instance.
 *
 *   app.get(...)            → "app"
 *   ctx.app.get(...)        → "ctx.app"
 */
function instanceNameOf(obj, facts) {
  if (t.isIdentifier(obj)) {
    return facts.instances.has(obj.name) ? obj.name : null;
  }

  if (
    t.isMemberExpression(obj) && !obj.computed &&
    t.isIdentifier(obj.object) && t.isIdentifier(obj.property)
  ) {
    const dotted = `${obj.object.name}.${obj.property.name}`;
    if (facts.instances.has(dotted)) return dotted;
  }

  return null;
}

/**
 * Walk down a method chain to the `route()` call that started it.
 * Handles router.route("/p").get(h).post(h).
 */
function unwrapRouteChain(node) {
  let cur = node;
  while (t.isCallExpression(cur)) {
    const callee = cur.callee;
    if (!t.isMemberExpression(callee) || callee.computed) return null;
    if (!t.isIdentifier(callee.property)) return null;

    if (callee.property.name === "route") {
      if (!t.isIdentifier(callee.object)) return null;
      const base = literalString(cur.arguments[0]);
      if (base === null) return null;
      return { instance: callee.object.name, path: base };
    }

    cur = callee.object;
  }
  return null;
}

/**
 * What is being mounted? Middleware (a plain function) is not a mount.
 */
export function resolveMountTarget(node) {
  if (!node) return null;

  // ctx.router — an instance held on an object
  if (
    t.isMemberExpression(node) && !node.computed &&
    t.isIdentifier(node.object) && t.isIdentifier(node.property)
  ) {
    return { kind: "identifier", localName: `${node.object.name}.${node.property.name}` };
  }

  if (t.isIdentifier(node)) {
    return { kind: "identifier", localName: node.name };
  }

  if (t.isCallExpression(node)) {
    // require("./routes")
    if (t.isIdentifier(node.callee) && node.callee.name === "require") {
      const specifier = literalString(node.arguments[0]);
      if (specifier === null) return null;
      return { kind: "require", specifier, imported: "default" };
    }
    return null;
  }

  if (t.isMemberExpression(node) && !node.computed) {
    // require("./routes").router
    const object = node.object;
    if (t.isCallExpression(object) &&
        t.isIdentifier(object.callee) && object.callee.name === "require") {
      const specifier = literalString(object.arguments[0]);
      if (specifier === null) return null;
      const imported = t.isIdentifier(node.property) ? node.property.name : "default";
      return { kind: "require", specifier, imported };
    }
  }

  return null;
}

/**
 * Build the export table of a file.
 */
function collectExports(ast, facts) {
  const set = (name, value) => facts.exports.set(name, value);

  for (const stmt of ast.program.body) {
    // ESM
    if (t.isExportDefaultDeclaration(stmt)) {
      const decl = stmt.declaration;
      if (t.isIdentifier(decl)) set("default", decl.name);
      else if (t.isCallExpression(decl)) {
        // export default express.Router() — anonymous, give it a name
        const name = "__default__";
        facts.instances.set(name, { kind: "router" });
        set("default", name);
      }
      continue;
    }

    if (t.isExportNamedDeclaration(stmt)) {
      if (stmt.declaration) {
        const decl = stmt.declaration;
        if (t.isVariableDeclaration(decl)) {
          for (const d of decl.declarations) {
            if (t.isIdentifier(d.id)) set(d.id.name, d.id.name);
          }
        } else if (
          t.isFunctionDeclaration(decl) || t.isClassDeclaration(decl) ||
          t.isTSEnumDeclaration(decl) || t.isTSModuleDeclaration(decl)
        ) {
          if (decl.id) set(decl.id.name, decl.id.name);
        }
      }
      for (const spec of stmt.specifiers) {
        // export * as hooks from "./hooks"
        if (t.isExportNamespaceSpecifier(spec)) {
          set(spec.exported.name, { reexport: { specifier: stmt.source.value, imported: "*" } });
          continue;
        }

        if (!spec.exported) continue;

        const exported = t.isIdentifier(spec.exported) ? spec.exported.name : spec.exported.value;
        const local = spec.local
          ? (t.isIdentifier(spec.local) ? spec.local.name : spec.local.value)
          : exported;
        if (stmt.source) {
          set(exported, { reexport: { specifier: stmt.source.value, imported: local } });
        } else {
          set(exported, local);
        }
      }
      continue;
    }

    if (t.isExportAllDeclaration(stmt)) {
      set("*", { reexport: { specifier: stmt.source.value, imported: "*" } });
      continue;
    }

    // CommonJS
    if (!t.isExpressionStatement(stmt)) continue;
    const expr = stmt.expression;
    if (!t.isAssignmentExpression(expr)) continue;

    const left = expr.left;
    const right = expr.right;

    // module.exports = X
    if (t.isMemberExpression(left) && !left.computed &&
        t.isIdentifier(left.object) && left.object.name === "module" &&
        t.isIdentifier(left.property) && left.property.name === "exports") {
      if (t.isIdentifier(right)) {
        set("default", right.name);
      } else if (t.isObjectExpression(right)) {
        for (const prop of right.properties) {
          if (!t.isObjectProperty(prop)) continue;
          const key = t.isIdentifier(prop.key) ? prop.key.name : prop.key.value;
          if (t.isIdentifier(prop.value)) set(key, prop.value.name);
        }
      } else if (t.isCallExpression(right) &&
                 t.isIdentifier(right.callee) && right.callee.name === "require") {
        const specifier = literalString(right.arguments[0]);
        if (specifier !== null) {
          set("default", { reexport: { specifier, imported: "default" } });
        }
      }
      continue;
    }

    // module.exports.foo = X   /   exports.foo = X
    if (t.isMemberExpression(left) && !left.computed && t.isIdentifier(left.property)) {
      const key = left.property.name;
      const isModuleExports =
        t.isIdentifier(left.object) && left.object.name === "module";
      const isExports =
        t.isIdentifier(left.object) && left.object.name === "exports";
      if (!isModuleExports && !isExports) continue;
      if (t.isIdentifier(right)) set(key, right.name);
    }
  }
}
