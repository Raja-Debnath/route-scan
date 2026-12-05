// src/parsers/express.js
// Copyright (c) 2025 Raja Debnath (https://github.com/Raja-Debnath)
// MIT License

import { glob } from "glob";
import path from "path";

import { ImportGraph } from "./import-graph.js";
import { resolveSpecifier } from "./ast/resolve-spec.js";
import { buildMountTree, composePrefixes, joinPath } from "./mount-tree.js";
import { inferFolderName, extractParams } from "./naming.js";
import { nestRoutesFromFacts } from "./nestjs.js";
import { inferRequestBodies, routeKey } from "../schemas/infer.js";
import { queryParamsOf } from "./usage.js";
import { inferAuth } from "./auth.js";

// ── Constants ─────────────────────────────────────────────────────────────────

const SKIP_DIRS = new Set([
  "node_modules", "dist", "build", ".git",
  "coverage", "generated", "assets", "route-scanner", "route-scan-output",
]);

const SOURCE_EXTENSIONS = ["js", "ts", "mjs", "cjs", "jsx", "tsx"];

/** Path segments that say nothing about which resource a route belongs to. */
const GENERIC_SEGMENTS = new Set([
  "src", "routes", "routers", "controllers", "modules", "api", "app",
  "server", "lib", "libs", "utils", "common", "models", "services",
  "middlewares", "middleware", "config", "dist", "build", "public",
]);

/** Display order for HTTP methods. */
const METHOD_ORDER = ["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS", "HEAD", "ALL"];

export { inferFolderName, extractParams };

// ── Helpers ───────────────────────────────────────────────────────────────────

function shouldSkip(filePath) {
  const parts = filePath.split(path.sep);
  if (parts.some(p => SKIP_DIRS.has(p))) return true;
  if (/\.min\.(js|ts|mjs|cjs)$/.test(filePath)) return true;
  if (/\.(test|spec)\.(js|ts|mjs|cjs|tsx)$/.test(filePath)) return true;
  if (filePath.endsWith(".d.ts")) return true;
  // Bundled files with a hash in the name, e.g. index-BdS47853.js.
  // The hash is long, mixed case and carries a digit — a name like
  // "payment-service.js" is a source file and must not be skipped.
  if (/-[A-Za-z0-9]{8,}\.(js|mjs)$/.test(path.basename(filePath))) {
    const hash = path.basename(filePath).split(".")[0].split("-").pop();
    if (/[0-9]/.test(hash) && /[A-Z]/.test(hash)) return true;
  }
  return false;
}

// ── File discovery ────────────────────────────────────────────────────────────

/**
 * All source files of a project, absolute paths, skip rules applied.
 */
export async function findSourceFiles(projectPath) {
  const files = await glob(`**/*.{${SOURCE_EXTENSIONS.join(",")}}`, {
    cwd: projectPath,
    absolute: true,
    ignore: [
      "**/node_modules/**", "**/dist/**", "**/build/**",
      "**/.git/**", "**/coverage/**", "**/generated/**",
      "**/assets/**", "**/route-scanner/**", "**/route-scan-output/**",
    ],
  });

  return files.filter(file => {
    const rel = path.relative(projectPath, file);
    return !shouldSkip(rel) && file.endsWith(path.extname(file));
  });
}

// ── Scanner ───────────────────────────────────────────────────────────────────

/**
 * Scan a set of already-known source files and return every route.
 *
 * @param {string[]} files - absolute paths
 * @param {string} projectPath - used to compute project-relative file names
 * @param {{ onProgress?: Function }} [opts]
 */
export function scanFiles(files, projectPath, opts = {}) {
  const graph = new ImportGraph(projectPath);

  // One parse per file: the Express facts and the NestJS facts come out of
  // the same parse, so a large project is not parsed twice.
  const nestEntries = [];
  for (const file of files) {
    const nest = graph.nestFactsFor(file);
    if (nest) nestEntries.push({ facts: nest, relFile: path.relative(projectPath, file) });
  }

  const { instances, childrenOf, unresolved } = buildMountTree(graph, files);

  const routes = [];
  const seen = new Set();
  const bodyTargets = [];
  const skipped = [];

  // Resolve path constants that come from another file.
  for (const file of files) {
    const facts = graph.factsFor(file);
    if (!facts) continue;

    for (const registration of facts.registrations) {
      if (registration.path !== null) continue;

      // A path built from constants, an enum member or a template literal.
      const value = graph.resolveString(registration.pathNode, file);

      if (value !== null) {
        registration.path = value;
      } else {
        registration.unresolved = true;
      }
    }
  }

  // Routers that no mount reaches are not routes. A router in a file that
  // nothing imports is treated as an entry point and kept.
  const importedFiles = importedFilesOf(files, graph);
  const orphanInstances = new Set();

  for (const [instanceId, info] of instances) {
    if (info.kind !== "router") continue;
    if ((childrenOf.get(instanceId) || []).length > 0) continue;
    if (!importedFiles.has(info.file)) continue;
    orphanInstances.add(instanceId);
  }

  for (const file of files) {
    const facts = graph.factsFor(file);
    if (!facts || !facts.registrations.length) continue;

    const relFile = path.relative(projectPath, file);
    const folder = inferFolderName(relFile);
    let count = 0;

    for (const registration of facts.registrations) {
      if (registration.unresolved) {
        skipped.push({ file: relFile, line: registration.line, reason: "dynamic-path" });
        continue;
      }

      const instanceId = `${file}#${registration.instance}`;
      const prefixes = composePrefixes(instanceId, childrenOf);

      for (const { prefix, known } of prefixes) {
        if (!known) {
          skipped.push({ file: relFile, line: registration.line, reason: "dynamic-prefix" });
          continue;
        }

        // A router nothing mounts has no known prefix. It is still reported
        // — flagged — because the route exists even when the mount point
        // cannot be traced.
        if (orphanInstances.has(instanceId) && opts.skipOrphans) {
          skipped.push({ file: relFile, line: registration.line, reason: "unmounted-router" });
          continue;
        }

        const fullPath = joinPath(prefix, registration.path);
        const key = `${registration.method}:${fullPath}:${relFile}:${registration.line}`;

        if (seen.has(key)) continue;
        seen.add(key);

        const route = {
          method:   registration.method,
          path:     registration.path,
          fullPath,
          file:     relFile,
          folder,
          line:     registration.line,
          params:   extractParams(fullPath),
          instance: registration.instance,
          framework: "express",
          body:     { source: "none", confidence: "none", schema: null, example: null },
          auth:     { required: null, evidence: [] },
          query:    [],
          guards:   registration.guardNames || [],
          mount:    prefix ? { prefix } : null,
          unmounted: orphanInstances.has(instanceId) ? true : undefined,
        };

        routes.push(route);
        bodyTargets.push({ route, registration, file });
        count++;
      }
    }

    if (count) opts.onProgress?.({ file: relFile, count });
  }

  // NestJS controllers live alongside Express routes — merge them in.
  for (const route of nestRoutesFromFacts(nestEntries, projectPath)) {
    // A controller no module declares — skipped on request.
    if (route.unregistered && opts.skipOrphans) continue;
    const key = `${route.method}:${route.fullPath}:${route.file}:${route.line}`;
    if (seen.has(key)) continue;
    seen.add(key);
    routes.push(route);
    bodyTargets.push({
      route,
      registration: { handler: route.handler ?? null, args: [] },
      file: path.join(projectPath, route.file),
    });
  }

  // Query parameters read by the handler. A NestJS route names them in a
  // decorator, an Express route reads them off the request.
  for (const target of bodyTargets) {
    const fromHandler = queryParamsOf(target.registration.handler).map(name => ({
      name,
      required: false,
      source: "usage",
      confidence: "high",
    }));

    const named = target.route.query ?? [];
    const names = new Set(named.map(item => item.name));
    target.route.query = [...named, ...fromHandler.filter(item => !names.has(item.name))];

    // A NestJS route carries the auth its decorators state. The Express
    // heuristics do not apply to it.
    if (target.route.framework !== "nestjs") target.route.auth = inferAuth(target.route);
  }

  // Request bodies, inferred from the schemas in the user's own code.
  if (opts.includeBodies !== false) {
    const bodies = inferRequestBodies(bodyTargets, graph, { includeOptional: opts.includeOptional });
    for (const route of routes) {
      const body = bodies.get(routeKey(route));
      if (body) route.body = body;
    }
  }

  routes.sort((a, b) => {
    if (a.folder !== b.folder) return a.folder.localeCompare(b.folder);
    const am = METHOD_ORDER.indexOf(a.method);
    const bm = METHOD_ORDER.indexOf(b.method);
    if (am !== bm) return (am === -1 ? 99 : am) - (bm === -1 ? 99 : bm);
    if (a.fullPath !== b.fullPath) return a.fullPath.localeCompare(b.fullPath);
    return (a.line || 0) - (b.line || 0);
  });

  return { routes, instances, unresolved, parseErrors: graph.parseErrors, skipped };
}

/**
 * The files that other project files import.
 *
 * A router in a file nothing imports is probably an entry point, not dead
 * code, so it is reported. A router in a file something imports, but that
 * nothing mounts, is dead code.
 */
function importedFilesOf(files, graph) {
  const imported = new Set();

  for (const file of files) {
    const facts = graph.factsFor(file);
    if (!facts) continue;

    for (const info of facts.imports.values()) {
      const target = resolveSpecifier(info.specifier, file);
      if (target) imported.add(target);
    }

    for (const info of facts.requires.values()) {
      const target = resolveSpecifier(info.specifier, file);
      if (target) imported.add(target);
    }

    for (const specifier of facts.dynamicImports) {
      const target = resolveSpecifier(specifier, file);
      if (target) imported.add(target);
    }
  }

  return imported;
}

/**
 * Scan an Express.js project and return all discovered routes.
 *
 * @param {string} projectPath - absolute path to the project root
 * @param {{ onProgress?: (info: { file: string, count: number }) => void }} [opts]
 * @returns {Promise<Array<{ method, fullPath, file, folder, ... }>>}
 */
export async function scanProject(projectPath, opts = {}) {
  const files = await findSourceFiles(projectPath);
  const { routes } = scanFiles(files, projectPath, opts);
  return routes;
}

/**
 * Scan a project and return everything the scan found — routes, plus the
 * things it had to skip and why.
 *
 * @returns {Promise<{ routes: Array, skipped: Array, unresolved: Array, parseErrors: string[] }>}
 */
export async function scanProjectReport(projectPath, opts = {}) {
  const files = await findSourceFiles(projectPath);
  return scanFiles(files, projectPath, opts);
}
