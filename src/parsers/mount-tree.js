// src/parsers/mount-tree.js
// Copyright (c) 2025 Raja Debnath (https://github.com/Raja-Debnath)
// MIT License

import { resolveSpecifier } from "./ast/resolve-spec.js";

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

      if (mount.target.kind === "identifier") {
        const localName = mount.target.localName;

        if (facts.instances.has(localName)) {
          targetId = `${file}#${localName}`;
        } else {
          const ref = graph.resolveRef(file, localName);
          if (ref) {
            const instance = graph.exportedInstance(ref.file, ref.exportName);
            if (instance) targetId = `${instance.file}#${instance.localName}`;
            else unresolved.push({ file, line: mount.line, prefix: mount.prefix, reason: "not-an-instance" });
          }
          // otherwise: a plain function — middleware, not a mount
        }
      } else if (mount.target.kind === "require") {
        const targetFile = resolveSpecifier(mount.target.specifier, file);
        if (targetFile) {
          const instance = graph.exportedInstance(targetFile, mount.target.imported);
          if (instance) targetId = `${instance.file}#${instance.localName}`;
          else unresolved.push({ file, line: mount.line, prefix: mount.prefix, reason: "not-an-instance" });
        } else {
          unresolved.push({ file, line: mount.line, prefix: mount.prefix, reason: "unresolved-specifier" });
        }
      }

      if (!targetId) continue;

      if (!childrenOf.has(targetId)) childrenOf.set(targetId, []);
      childrenOf.get(targetId).push({
        parentId,
        prefix: mount.prefix,
        file,
        line: mount.line,
      });
    }
  }

  return { instances, childrenOf, unresolved };
}

/**
 * Every composed prefix an instance sits under.
 *
 * A router mounted at two places produces two prefixes — and therefore two
 * routes, which is correct.
 *
 * @param {string} instanceId
 * @param {Map} childrenOf
 * @returns {string[]}
 */
export function composePrefixes(instanceId, childrenOf, maxDepth = MAX_MOUNT_DEPTH) {
  const results = [];
  const seen = new Set();

  const walk = (id, chain, depth, visited) => {
    const parents = childrenOf.get(id) || [];

    if (parents.length === 0 || depth >= maxDepth) {
      const composed = chain.join("");
      if (!seen.has(composed)) {
        seen.add(composed);
        results.push(composed);
      }
      return;
    }

    for (const parent of parents) {
      if (visited.has(parent.parentId)) continue;
      walk(
        parent.parentId,
        [normalizePrefix(parent.prefix), ...chain],
        depth + 1,
        new Set([...visited, parent.parentId])
      );
    }
  };

  walk(instanceId, [], 0, new Set([instanceId]));
  return results;
}
