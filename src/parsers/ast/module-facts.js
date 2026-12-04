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

export function literalString(node) {
  if (!node) return null;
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
    registrations: [],     // { instance, method, path, line, handler }
    mounts: [],            // { parent, prefix, target, line }
    skipped: [],           // { reason, line }
    express: {},           // { default, namespace, Router }
  };

  // ── Pass 1: imports and requires (top level) ────────────────────────────────
  for (const stmt of ast.program.body) {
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
      const call = decl.init;
      if (!t.isCallExpression(call)) continue;
      if (!t.isIdentifier(call.callee) || call.callee.name !== "require") continue;
      const specifier = literalString(call.arguments[0]);
      if (specifier === null) continue;

      if (t.isIdentifier(decl.id)) {
        facts.requires.set(decl.id.name, { specifier, imported: "default" });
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
  function instanceKind(init) {
    if (!t.isCallExpression(init)) return null;
    const callee = init.callee;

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

    return null;
  }

  // ── Pass 2: instances, registrations, mounts ───────────────────────────────
  traverse(ast, {
    VariableDeclarator(path) {
      if (!t.isIdentifier(path.node.id)) return;
      const kind = instanceKind(path.node.init);
      if (kind) facts.instances.set(path.node.id.name, { kind });
    },

    CallExpression(path) {
      const callee = path.node.callee;
      if (!t.isMemberExpression(callee) || callee.computed) return;
      if (!t.isIdentifier(callee.property)) return;

      const prop = callee.property.name;
      const obj = callee.object;

      // ── route registration ────────────────────────────────────────────────
      if (HTTP_METHODS.has(prop)) {
        // instance.get("/path", handler)
        if (t.isIdentifier(obj) && facts.instances.has(obj.name)) {
          const routePath = literalString(path.node.arguments[0]);
          if (routePath === null) {
            facts.skipped.push({ reason: "dynamic-path", line: path.node.loc?.start.line });
            return;
          }
          facts.registrations.push({
            instance: obj.name,
            method: prop.toUpperCase(),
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
            method: prop.toUpperCase(),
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
      if (!t.isIdentifier(obj) || !facts.instances.has(obj.name)) return;

      const args = path.node.arguments;
      let prefix = "";
      let index = 0;
      if (args.length > 0 && literalString(args[0]) !== null) {
        prefix = literalString(args[0]);
        index = 1;
      }

      const target = resolveMountTarget(args[index]);
      if (!target) return;

      facts.mounts.push({
        parent: obj.name,
        prefix,
        target,
        line: path.node.loc?.start.line,
      });
    },
  });

  // ── Pass 3: exports ────────────────────────────────────────────────────────
  collectExports(ast, facts);

  return facts;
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
function resolveMountTarget(node) {
  if (!node) return null;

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
        } else if (t.isFunctionDeclaration(decl) || t.isClassDeclaration(decl)) {
          if (decl.id) set(decl.id.name, decl.id.name);
        }
      }
      for (const spec of stmt.specifiers) {
        const exported = t.isIdentifier(spec.exported) ? spec.exported.name : spec.exported.value;
        const local = t.isIdentifier(spec.local) ? spec.local.name : spec.local.value;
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
