// src/parsers/mount-tree.js
// Copyright (c) 2025 Raja Debnath (https://github.com/Raja-Debnath)
// MIT License

import t from "@babel/types";

import { resolveSpecifier } from "./ast/resolve-spec.js";
import { literalString, resolveMountTarget, unwrap } from "./ast/module-facts.js";

const MAX_MOUNT_DEPTH = 10;

/**
 * Normalize a mount prefix: leading slash, no trailing slash.
 * "" stays "" — a mount without a prefix contributes nothing.
 */
export function normalizePrefix(prefix) {
  if (!prefix) return "";
  return "/" + prefix.replace(/^\/+/, "").replace(/\/+$/, "");
}

/**
 * Join a mount prefix with a route path.
 * joinPath("/api", "/users")  → "/api/users"
 * joinPath("", "/")           → "/"
 * joinPath("/api", "/")       → "/api"
 */
export function joinPath(prefix, routePath) {
  let head = prefix || "";
  if (head && !head.startsWith("/")) head = "/" + head;
  const tail = routePath === "/" ? "" : routePath;
  let joined = head + (tail ? (tail.startsWith("/") ? tail : "/" + tail) : "");
  if (!joined) joined = "/";
  return joined.replace(/\/{2,}/g, "/");
}

/**
 * Build the mount tree of a project.
 *
 * @param {ImportGraph} graph
 * @param {string[]} files - absolute paths of project files
 * @returns {{ instances: Map, childrenOf: Map, unresolved: Array }}
 */
export function buildMountTree(graph, files) {
  const instances = new Map();
  const childrenOf = new Map();
  const unresolved = [];

  for (const file of files) {
    const facts = graph.factsFor(file);
    if (!facts) continue;
    for (const [localName, info] of facts.instances) {
      instances.set(`${file}#${localName}`, { file, localName, kind: info.kind });
    }
  }

  for (const file of files) {
    const facts = graph.factsFor(file);
    if (!facts) continue;

    for (const mount of facts.mounts) {
      const parentId = `${file}#${mount.parent}`;
      let targetId = null;

      const resolved = resolveMount(graph, file, mount);
      if (!resolved) continue;

      const prefix = resolved.prefix;
      const prefixKnown = resolved.prefixKnown;
      const target = resolved.target;

      if (target.kind === "identifier") {
        const localName = target.localName;

        if (facts.instances.has(localName)) {
          targetId = `${file}#${localName}`;
        } else if (localName.includes(".")) {
          // ns.default — a member of an imported namespace.
          const instance = resolveMemberTarget(graph, file, localName);
          if (instance) targetId = `${instance.file}#${instance.localName}`;
          else unresolved.push({ file, line: mount.line, prefix, reason: "not-an-instance" });
        } else {
          const ref = graph.resolveRef(file, localName);
          if (ref) {
            const instance = graph.exportedInstance(ref.file, ref.exportName);
            if (instance) targetId = `${instance.file}#${instance.localName}`;
            else unresolved.push({ file, line: mount.line, prefix, reason: "not-an-instance" });
          }
          // otherwise: a plain function — middleware, not a mount
        }
      } else if (target.kind === "require") {
        const targetFile = resolveSpecifier(target.specifier, file);
        if (targetFile) {
          const instance = graph.exportedInstance(targetFile, target.imported);
          if (instance) targetId = `${instance.file}#${instance.localName}`;
          else unresolved.push({ file, line: mount.line, prefix, reason: "not-an-instance" });
        } else {
          unresolved.push({ file, line: mount.line, prefix, reason: "unresolved-specifier" });
        }
      }

      if (!targetId) continue;

      if (!childrenOf.has(targetId)) childrenOf.set(targetId, []);
      childrenOf.get(targetId).push({
        parentId,
        prefix,
        prefixKnown,
        file,
        line: mount.line,
      });
    }
  }

  return { instances, childrenOf, unresolved };
}

/**
 * Is this name bound to an Express instance — locally or through an import?
 */
function isInstanceRef(graph, file, name) {
  const facts = graph.factsFor(file);
  if (!facts) return false;
  if (facts.instances.has(name)) return true;

  const ref = graph.resolveRef(file, name);
  if (!ref) return false;
  return graph.exportedInstance(ref.file, ref.exportName) !== null;
}

/**
 * Work out what a `use()` call mounts, and under which prefix.
 *
 *   app.use("/api", router)   → prefix "/api"
 *   app.use(router)            → prefix ""
 *   app.use(PREFIX, router)    → prefix from a constant
 *   app.use(process.env.X, r)  → prefix unknown — the URL cannot be read
 *
 * @returns {{ prefix: string, prefixKnown: boolean, target: object } | null}
 */
function resolveMount(graph, file, mount) {
  const facts = graph.factsFor(file);
  if (!facts) return null;

  const args = mount.args || [];
  const first = args.length ? unwrap(args[0]) : null;

  // A readable prefix: app.use("/api", router), app.use(PREFIX, router)
  const literal = first ? graph.resolveString(first, file) : null;
  if (literal !== null) {
    const target = resolveMountTarget(args[1]);
    return target ? { prefix: literal, prefixKnown: true, target } : null;
  }

  if (t.isIdentifier(first)) {
    // The router itself: app.use(router)
    if (isInstanceRef(graph, file, first.name)) {
      const target = resolveMountTarget(args[0]);
      return target ? { prefix: "", prefixKnown: true, target } : null;
    }

    // A constant or a router from another file.
    const ref = graph.resolveRef(file, first.name);
    if (ref) {
      const target = resolveMountTarget(args[0]);
      if (target) return { prefix: "", prefixKnown: true, target };
    }

    // Middleware, not a mount.
    return null;
  }

  // ctx.router, require("./routes") — the router itself
  if (first) {
    const target = resolveMountTarget(first);
    if (target && targetLooksLikeInstance(graph, file, target)) {
      return { prefix: "", prefixKnown: true, target };
    }
  }

  // A prefix we cannot read: app.use(process.env.API_PREFIX, router)
  const fallback = resolveMountTarget(args[1]);
  if (fallback) return { prefix: "", prefixKnown: false, target: fallback };

  return null;
}

/**
 * The instance behind a member of an imported namespace.
 *
 *   import * as ns from "./x";  app.use("/a", ns.default)   → x's default
 *   import { ns } from "./y";    app.use("/a", ns.router)    → y's router
 *
 * @returns {{ file: string, localName: string } | null}
 */
function resolveMemberTarget(graph, file, localName) {
  const dot = localName.indexOf(".");
  if (dot < 0) return null;

  const objectName = localName.slice(0, dot);
  const property = localName.slice(dot + 1);

  const facts = graph.factsFor(file);
  if (!facts) return null;

  const binding = facts.imports.get(objectName) ?? facts.requires.get(objectName);
  if (!binding) return null;

  const targetFile = resolveSpecifier(binding.specifier, file);
  if (!targetFile) return null;

  // A namespace import: ns.default is an export of the file it stands for.
  if (binding.imported === "*") {
    return graph.exportedInstance(targetFile, property);
  }

  // The binding is itself a namespace re-export.
  const namespaceFile = graph.namespaceTarget(targetFile, binding.imported);
  if (namespaceFile) return graph.exportedInstance(namespaceFile, property);

  return graph.exportedInstance(targetFile, property);
}

/**
 * Does a mount target point at an Express instance?
 */
function targetLooksLikeInstance(graph, file, target) {
  if (target.kind === "identifier") {
    return isInstanceRef(graph, file, target.localName);
  }

  if (target.kind === "require") {
    const targetFile = resolveSpecifier(target.specifier, file);
    if (!targetFile) return false;
    return graph.exportedInstance(targetFile, target.imported) !== null;
  }

  return false;
}

/**
 * Every composed prefix an instance sits under.
 *
 * A router mounted at two places produces two prefixes — and therefore two
 * routes, which is correct.
 *
 * A prefix that cannot be read (`process.env.PREFIX`, `\`/api/${v}\``) is
 * reported as unknown rather than as empty. An unknown prefix means the real
 * URL is unknown, so the route is not emitted at a guessed path.
 *
 * @param {string} instanceId
 * @param {Map} childrenOf
 * @returns {Array<{ prefix: string, known: boolean }>}
 */
export function composePrefixes(instanceId, childrenOf, maxDepth = MAX_MOUNT_DEPTH) {
  const results = [];
  const seen = new Set();

  const walk = (id, chain, depth, visited, known) => {
    const parents = childrenOf.get(id) || [];

    if (parents.length === 0 || depth >= maxDepth) {
      const composed = chain.join("");
      const key = `${composed}:${known}`;
      if (!seen.has(key)) {
        seen.add(key);
        results.push({ prefix: composed, known });
      }
      return;
    }

    for (const parent of parents) {
      if (visited.has(parent.parentId)) continue;
      walk(
        parent.parentId,
        [normalizePrefix(parent.prefix), ...chain],
        depth + 1,
        new Set([...visited, parent.parentId]),
        known && parent.prefixKnown !== false
      );
    }
  };

  walk(instanceId, [], 0, new Set([instanceId]), true);
  return results;
}
