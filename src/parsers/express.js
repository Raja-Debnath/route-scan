// src/parsers/express.js
// Copyright (c) 2025 Raja Debnath (https://github.com/Raja-Debnath)
// MIT License

import { glob } from "glob";
import fs from "fs";
import path from "path";
import { cap } from "../utils/helpers.js";

// ── Constants ─────────────────────────────────────────────────────────────────

const SKIP_DIRS = [
  "node_modules", "dist", "build", ".git",
  "coverage", "generated", "assets", "route-scanner",
];

const ROUTE_REGEX = /\.(get|post|put|patch|delete|options|head)\s*\(\s*['"`]([^'"`]+)['"`]/gi;
const CHAIN_REGEX = /\.route\s*\(\s*['"`]([^'"`]+)['"`]\s*\)((?:\s*\.\s*(?:get|post|put|patch|delete|options|head)\s*\([^)]*\))+)/gi;

// Matches app.use('/prefix', routerVar) or router.use('/prefix', routerVar)
const USE_REGEX     = /(?:app|router)\.use\s*\(\s*['"`]([^'"`]+)['"`]\s*,\s*(\w+)/g;
const IMPORT_REGEX  = /import\s+(\w+)\s+from\s+['"`][^'"`]*\/([^'"`/]+?)(?:\.(?:js|ts|mjs))?['"`]/g;
const REQUIRE_REGEX = /(?:const|let|var)\s+(\w+)\s*=\s*require\s*\(\s*['"`][^'"`]*\/([^'"`/]+?)(?:\.(?:js|ts|mjs))?['"`]\s*\)/g;

// ── Skip filter ───────────────────────────────────────────────────────────────

function shouldSkip(filePath) {
  const parts = filePath.split(path.sep);
  if (parts.some(p => SKIP_DIRS.includes(p))) return true;
  if (/\.min\.(js|ts|mjs)$/.test(filePath)) return true;
  if (/\.(test|spec)\.(js|ts|mjs)$/.test(filePath)) return true;
  if (filePath.endsWith(".d.ts")) return true;
  // Bundled files with hash in name e.g. index-BdS47853.js
  if (/[a-zA-Z0-9]+-[a-zA-Z0-9]{6,}\.(js|mjs)$/.test(path.basename(filePath))) return true;
  return false;
}

// ── Smart entry point detection ───────────────────────────────────────────────
// Instead of a hardcoded candidates list, we scan ALL non-skipped JS files
// and find any that contain app.use('/prefix', routerVar) patterns.
// This handles main.js, bootstrap.js, or any custom entry file name.

function detectPrefixes(projectPath, allFiles) {
  const prefixMap = {};

  for (const file of allFiles) {
    const content = fs.readFileSync(file, "utf-8");

    // Only process files that actually mount routes via app.use
    if (!USE_REGEX.test(content)) continue;
    USE_REGEX.lastIndex = 0; // reset after .test()

    // Build varName → filename map from this file's imports/requires
    const varToFile = {};
    let m;

    const ir = new RegExp(IMPORT_REGEX.source, "g");
    while ((m = ir.exec(content)) !== null) varToFile[m[1]] = m[2];

    const rr = new RegExp(REQUIRE_REGEX.source, "g");
    while ((m = rr.exec(content)) !== null) varToFile[m[1]] = m[2];

    // Now match app.use('/prefix', varName) and resolve to filename
    const ur = new RegExp(USE_REGEX.source, "g");
    while ((m = ur.exec(content)) !== null) {
      const prefix   = m[1];
      const varName  = m[2];
      const fileName = varToFile[varName];
      if (fileName) {
        prefixMap[fileName] = prefix;
        prefixMap[fileName.replace(/\.(js|ts|mjs)$/, "")] = prefix;
      }
    }
  }

  return prefixMap;
}

// ── Route extraction from a single file ──────────────────────────────────────

function extractRoutes(filePath) {
  const content = fs.readFileSync(filePath, "utf-8");
  const routes  = [];
  let m;

  // Standard: router.get('/path', handler)
  const r1 = new RegExp(ROUTE_REGEX.source, "gi");
  while ((m = r1.exec(content)) !== null)
    routes.push({ method: m[1].toUpperCase(), path: m[2] });

  // Chained: router.route('/path').get(h).post(h)
  const r2 = new RegExp(CHAIN_REGEX.source, "gi");
  while ((m = r2.exec(content)) !== null) {
    const basePath = m[1];
    const methods  = m[2].match(/\.\s*(get|post|put|patch|delete|options|head)/gi) || [];
    for (const method of methods)
      routes.push({ method: method.replace(".", "").trim().toUpperCase(), path: basePath });
  }

  return routes;
}

// ── Folder name from file path ────────────────────────────────────────────────

function inferFolderName(relFile) {
  const base  = path.basename(relFile).replace(/\.(js|ts|mjs)$/, "");
  const clean = base.replace(/\.(routes|router|controller|handler)$/i, "");
  return cap(clean);
}

// ── Main scanner ──────────────────────────────────────────────────────────────

/**
 * Scan an Express.js project and return all discovered routes.
 * @param {string} projectPath - Absolute path to the project root
 * @returns {Array<{ method, fullPath, file, folder }>}
 */
export async function scanProject(projectPath) {
  const files = await glob("**/*.{js,ts,mjs}", {
    cwd: projectPath,
    absolute: true,
    ignore: [
      "**/node_modules/**", "**/dist/**", "**/build/**",
      "**/.git/**", "**/coverage/**", "**/generated/**",
      "**/assets/**", "**/route-scanner/**",
    ],
  });

  // Filter to only real files that pass skip rules
  const cleanFiles = files.filter(f => {
    const rel = path.relative(projectPath, f);
    return !shouldSkip(rel) && fs.statSync(f).isFile();
  });

  // Smart prefix detection — scans ALL files, not a hardcoded list
  const prefixMap = detectPrefixes(projectPath, cleanFiles);

  const allRoutes = [];

  for (const file of cleanFiles) {
    const content = fs.readFileSync(file, "utf-8");
    if (!/\.(get|post|put|patch|delete|options|head)\s*\(\s*['"`]/i.test(content)) continue;

    const routes = extractRoutes(file);
    if (!routes.length) continue;

    const relFile  = path.relative(projectPath, file);
    const baseName = path.basename(file).replace(/\.(js|ts|mjs)$/, "");
    const prefix   = prefixMap[baseName] || prefixMap[relFile.replace(/\.(js|ts|mjs)$/, "")] || "";

    for (const r of routes) {
      const fullPath = prefix ? `${prefix}${r.path === "/" ? "" : r.path}` : r.path;
      allRoutes.push({
        method:   r.method,
        fullPath,
        file:     relFile,
        folder:   inferFolderName(relFile),
      });
    }

    console.log(`  ✅  ${relFile} — ${routes.length} route(s)`);
  }

  // Deduplicate
  const seen = new Set();
  return allRoutes.filter(r => {
    const key = `${r.method}:${r.fullPath}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}
