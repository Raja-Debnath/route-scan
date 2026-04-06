#!/usr/bin/env node
// route-scan — CLI entry point
// Copyright (c) 2025 Raja Debnath (https://github.com/Raja-Debnath)
// MIT License

import { scanProject } from "../src/parsers/express.js";
import { buildPostmanCollection } from "../src/builders/postman.js";
import { listRoutes } from "../src/builders/list.js";
import { parseArgs, resolvePaths, ensureDir } from "../src/utils/helpers.js";
import fs from "fs";
import path from "path";

const { projectPath, flags } = parseArgs(process.argv.slice(2));
const { resolvedProject, projectName, outputDir } = resolvePaths(projectPath);

if (!fs.existsSync(resolvedProject)) {
  console.error(`\n❌  Path not found: ${resolvedProject}\n`);
  process.exit(1);
}

console.log(`
 ██████╗  ██████╗ ██╗   ██╗████████╗███████╗    ███████╗ ██████╗ █████╗ ███╗   ██╗
 ██╔══██╗██╔═══██╗██║   ██║╚══██╔══╝██╔════╝    ██╔════╝██╔════╝██╔══██╗████╗  ██║
 ██████╔╝██║   ██║██║   ██║   ██║   █████╗      ███████╗██║     ███████║██╔██╗ ██║
 ██╔══██╗██║   ██║██║   ██║   ██║   ██╔══╝      ╚════██║██║     ██╔══██║██║╚██╗██║
 ██║  ██║╚██████╔╝╚██████╔╝   ██║   ███████╗    ███████║╚██████╗██║  ██║██║ ╚████║
 ╚═╝  ╚═╝ ╚═════╝  ╚═════╝    ╚═╝   ╚══════╝    ╚══════╝ ╚═════╝╚═╝  ╚═╝╚═╝  ╚═══╝
 by Raja Debnath · github.com/Raja-Debnath/route-scan · v1.0.0
`);

console.log(`🔍  Scanning: ${resolvedProject}\n`);

const routes = await scanProject(resolvedProject);

if (!routes.length) {
  console.error("❌  No routes found. Make sure this is an Express.js project.\n");
  process.exit(1);
}

if (flags.list) {
  // ── --list mode: print routes as text + save routes.txt ──────────────────
  const outputPath = path.join(resolvedProject, "route-scanner", `${projectName}.routes.txt`);
  ensureDir(path.dirname(outputPath));
  listRoutes(routes, projectName, outputPath);
} else {
  // ── default: generate postman collection ─────────────────────────────────
  const collection = buildPostmanCollection(projectName, routes);
  const outputPath = path.join(resolvedProject, "route-scanner", `${projectName}.postman_collection.json`);
  ensureDir(path.dirname(outputPath));
  fs.writeFileSync(outputPath, JSON.stringify(collection, null, 2));

  const folders   = [...new Set(routes.map(r => r.folder))];
  const allParams = [...new Set(routes.flatMap(r => (r.fullPath.match(/:([a-zA-Z_]+)/g) || []).map(p => p.slice(1))))];

  console.log(`📦  Total routes : ${routes.length}`);
  console.log(`📁  Folders      : ${folders.join(", ")}`);
  console.log(`🔑  Variables    : baseUrl, token${allParams.length ? ", " + allParams.join(", ") : ""}`);
  console.log(`✅  Saved        : ${outputPath}`);
  console.log(`\n👉  Postman → Import → set {{baseUrl}} + {{token}} in Variables tab\n`);
}
