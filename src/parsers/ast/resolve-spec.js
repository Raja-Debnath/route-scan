// src/parsers/ast/resolve-spec.js
// Copyright (c) 2025 Raja Debnath (https://github.com/Raja-Debnath)
// MIT License

import fs from "node:fs";
import path from "node:path";

import { fileExists, readTextFile } from "./fs.js";

/** Extensions tried when a specifier has no (or a wrong) extension. */
const EXTENSIONS = ["", ".js", ".mjs", ".cjs", ".ts", ".tsx", ".jsx", ".mts", ".cts"];

/**
 * Resolve a bare specifier that names a path alias or a workspace package.
 *
 *   import { ApiPath } from "twenty-shared/types"   → packages/twenty-shared/src/types.ts
 *   import { X } from "src/engine/foo"              → tsconfig path "src/*"
 *
 * A specifier that names a third-party package stays unresolved.
 */
function resolveAlias(specifier, fromFile) {
  // A tsconfig path alias.
  const alias = resolveTsconfigPath(specifier, fromFile);
  if (alias) return alias;

  // A workspace package.
  const workspace = resolveWorkspacePackage(specifier, fromFile);
  if (workspace) return workspace;

  return null;
}

/**
 * Resolve a specifier through the "paths" of the nearest tsconfig.
 */
function resolveTsconfigPath(specifier, fromFile) {
  const config = nearestTsconfig(fromFile);
  if (!config) return null;

  for (const [pattern, targets] of config.paths) {
    const star = pattern.indexOf("*");

    if (star === -1) {
      if (pattern !== specifier) continue;
      for (const target of targets) {
        const found = resolveFile(resolveTarget(target, config.dir));
        if (found) return found;
      }
      continue;
    }

    const prefix = pattern.slice(0, star);
    const suffix = pattern.slice(star + 1);
    if (!specifier.startsWith(prefix) || !specifier.endsWith(suffix)) continue;
    if (specifier.length < prefix.length + suffix.length) continue;

    const middle = specifier.slice(prefix.length, specifier.length - suffix.length);

    for (const target of targets) {
      const replaced = target.includes("*") ? target.replace("*", middle) : target;
      const found = resolveFile(resolveTarget(replaced, config.dir));
      if (found) return found;
    }
  }

  return null;
}

/**
 * Resolve a target path against the tsconfig directory.
 */
function resolveTarget(target, dir) {
  if (path.isAbsolute(target)) return target;
  return path.resolve(dir, target);
}

/**
 * The nearest tsconfig with path aliases, walking up the directory tree.
 */
function nearestTsconfig(fromFile) {
  let dir = path.dirname(fromFile);

  for (let depth = 0; depth < 8; depth++) {
    const found = readTsconfig(path.join(dir, "tsconfig.json"));
    if (found && found.paths.length) return found;

    const parent = path.dirname(dir);
    if (parent === dir) break;
    dir = parent;
  }

  return null;
}

/**
 * Read a tsconfig, following "extends" and keeping the path aliases.
 */
function readTsconfig(configPath) {
  const raw = readTextFile(configPath) ?? (fs.existsSync(configPath) ? fs.readFileSync(configPath, "utf-8") : null);
  if (raw === null) return null;

  let json;
  try {
    // tsconfig files allow comments and trailing commas.
    json = JSON.parse(stripJsonComments(raw));
  } catch {
    return null;
  }

  const dir = path.dirname(configPath);
  const paths = [];

  // The base config first, then this one — the closer one wins.
  if (json.extends) {
    const parentPath = json.extends.startsWith(".")
      ? path.resolve(dir, json.extends)
      : json.extends;
    const parent = readTsconfig(parentPath.endsWith(".json") ? parentPath : `${parentPath}.json`);
    if (parent) paths.push(...parent.paths);
  }

  const options = json.compilerOptions || {};
  for (const [pattern, targets] of Object.entries(options.paths || {})) {
    paths.push([pattern, targets]);
  }

  return { dir, paths };
}

/**
 * Remove comments and trailing commas from a tsconfig.
 */
function stripJsonComments(text) {
  return text
    .replace(/\/\*[\s\S]*?\*\//g, "")
    .replace(/(^|[^:"'\\\/])\/\/.*$/gm, "$1")
    .replace(/,(\s*[}\]])/g, "$1");
}

/**
 * Resolve a bare specifier that names a workspace package.
 */
function resolveWorkspacePackage(specifier, fromFile) {
  const packages = workspacePackages(fromFile);
  if (!packages.size) return null;

  for (const [name, dir] of packages) {
    if (specifier !== name && !specifier.startsWith(`${name}/`)) continue;

    const subpath = specifier === name ? "" : specifier.slice(name.length + 1);

    const candidates = [];
    if (subpath) {
      candidates.push(path.join(dir, "src", subpath));
      candidates.push(path.join(dir, subpath));
    } else {
      candidates.push(path.join(dir, "src", "index"));
      candidates.push(path.join(dir, "index"));
    }

    for (const candidate of candidates) {
      const found = resolveFile(candidate);
      if (found) return found;
    }
  }

  return null;
}

/**
 * The workspace packages of the project, by package name.
 *
 * @param {string} fromFile
 * @returns {Map<string, string>} name → directory
 */
function workspacePackages(fromFile) {
  const root = projectRoot(fromFile);
  if (!root) return new Map();

  const cached = workspaceCache.get(root);
  if (cached) return cached;

  const packages = new Map();
  const manifests = findPackageManifests(root);

  for (const manifest of manifests) {
    try {
      const json = JSON.parse(fs.readFileSync(manifest, "utf-8"));
      if (json.name && json.name !== root) packages.set(json.name, path.dirname(manifest));
    } catch {
      // A manifest we cannot read is not a package we can follow.
    }
  }

  workspaceCache.set(root, packages);
  return packages;
}

const workspaceCache = new Map();

/**
 * Every package.json in the project, skipping the usual noise.
 */
function findPackageManifests(root) {
  const found = [];
  const skip = new Set(["node_modules", ".git", "dist", "build", "coverage"]);

  const walk = (dir, depth) => {
    if (depth > 6) return;

    let entries;
    try {
      entries = fs.readdirSync(dir, { withFileTypes: true });
    } catch {
      return;
    }

    for (const entry of entries) {
      if (!entry.isDirectory()) continue;
      if (skip.has(entry.name)) continue;
      walk(path.join(dir, entry.name), depth + 1);
    }

    const manifest = path.join(dir, "package.json");
    if (fs.existsSync(manifest)) found.push(manifest);
  };

  walk(root, 0);
  return found;
}

/**
 * The project root: the directory that holds the top package.json.
 */
function projectRoot(fromFile) {
  let dir = path.dirname(fromFile);
  let root = null;

  // The outermost package.json wins: in a monorepo the packages live side by
  // side, and the workspace root is the only place they can be found.
  for (let depth = 0; depth < 10; depth++) {
    if (fs.existsSync(path.join(dir, "package.json"))) root = dir;

    // The repository root is a natural boundary.
    if (fs.existsSync(path.join(dir, ".git"))) break;

    const parent = path.dirname(dir);
    if (parent === dir) break;
    dir = parent;
  }

  return root;
}

/**
 * Find the file behind a base path, trying the usual extensions.
 */
function resolveFile(base) {
  const candidates = [];

  if (/\.(js|mjs|cjs)$/.test(base)) {
    const stem = base.replace(/\.(js|mjs|cjs)$/, "");
    candidates.push(`${stem}.ts`, `${stem}.tsx`, `${stem}.mts`, `${stem}.cts`);
  }

  for (const ext of EXTENSIONS) candidates.push(base + ext);
  for (const ext of EXTENSIONS) {
    if (ext === "") continue;
    candidates.push(path.join(base, `index${ext}`));
  }

  for (const candidate of candidates) {
    if (fileExists(candidate)) return candidate;
  }

  return null;
}

/**
 * Resolve a module specifier to an absolute file path inside the project.
 *
 * Only relative and absolute paths are followed — bare specifiers are
 * third-party packages, never project routers.
 *
 * Handles:
 *   './user'            → user.js / user.ts / user/index.js ...
 *   './routes/'         → routes/index.js
 *   './x.js'            → also tries x.ts (TypeScript NodeNext convention)
 *
 * @param {string} specifier
 * @param {string} fromFile - absolute path of the importing file
 * @returns {string | null} absolute path
 */
export function resolveSpecifier(specifier, fromFile) {
  if (!specifier) return null;

  if (!specifier.startsWith(".") && !specifier.startsWith("/")) {
    return resolveAlias(specifier, fromFile);
  }

  const base = specifier.startsWith("/")
    ? path.resolve(path.dirname(fromFile), `.${specifier}`)
    : path.resolve(path.dirname(fromFile), specifier);

  const candidates = [];

  // TypeScript NodeNext: import './x.js' may mean './x.ts'
  if (/\.(js|mjs|cjs)$/.test(base)) {
    const stem = base.replace(/\.(js|mjs|cjs)$/, "");
    candidates.push(`${stem}.ts`, `${stem}.tsx`, `${stem}.mts`, `${stem}.cts`);
  }

  for (const ext of EXTENSIONS) candidates.push(base + ext);
  for (const ext of EXTENSIONS) {
    if (ext === "") continue;
    candidates.push(path.join(base, `index${ext}`));
  }

  for (const candidate of candidates) {
    if (fileExists(candidate)) return candidate;
  }

  return null;
}
