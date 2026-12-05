#!/usr/bin/env node
// route-scan — CLI entry point
// Copyright (c) 2025 Raja Debnath (https://github.com/Raja-Debnath)
// MIT License

import fs from "fs";
import path from "path";

import { scanProjectReport } from "../src/parsers/express.js";
import { buildPostmanCollection } from "../src/builders/postman.js";
import { buildBrunoCollection } from "../src/builders/bruno.js";
import { buildOpenApiSpec } from "../src/builders/openapi.js";
import { buildCurlScript, buildHttpieScript } from "../src/builders/curl.js";
import { listRoutes } from "../src/builders/list.js";
import { parseArgs, resolvePaths, ensureDir } from "../src/utils/helpers.js";
import { CliError } from "../src/utils/errors.js";
import { VERSION } from "../src/utils/version.js";

const HELP = `
# route-scan

Find the API routes in your Express or NestJS project and generate ready-to-use
API artifacts — no config file, no spec, no manual work. Runs fully offline.

## Usage

  route-scan [path] [options]
  route-scan diff [path] [options]

## Arguments

  path   Folder containing your project (default: current folder)

## Options

  -h, --help        Show this help.
  -V, --version     Print the version.
  -f, --format      Output format: ${"postman|list|bruno|openapi|curl|httpie"} (default: postman)
  -l, --list        Shorthand for --format list.
  -o, --out         Output directory (default: ./route-scan-output)
  -p, --port        Port for {{baseUrl}} (default: 3000)
      --base-url    Full base URL, overrides --port
      --json        Machine-readable output
      --no-bodies   Skip request-body inference
      --include-optional
                   Include optional fields in generated bodies
      --no-orphans      Skip routers that no mount reaches (they are
                   reported by default, flagged as unmounted)
      --no-color     Plain output, no symbols
  -q, --quiet       Suppress progress output
  -v, --verbose     Per-file progress output

## Diff options (route-scan diff)

      --base <ref>       Branch to compare against (default: main or master)
      --head <ref>       Ref to compare (default: HEAD)
      --no-merge-base    Compare against the branch tip, not the merge base
      --include-worktree Compare HEAD with the working tree
      --fail-on-breaking Exit 3 when breaking changes are found

## Examples

  route-scan                          Scan the current folder
  route-scan ./my-api                 Scan a specific project
  route-scan --format bruno           Generate Bruno collection files
  route-scan --format openapi         Generate an OpenAPI 3.1 spec
  route-scan --port 8080              Use http://localhost:8080 as baseUrl
  route-scan diff                     Compare routes against git main
  route-scan diff --base main --json  Machine-readable change report

## Output

  Files are written to ./route-scan-output/ by default, never inside the
  scanned project. Use --out to change that.
`;

function banner() {
  return `
 ██████╗  ██████╗ ██╗   ██╗████████╗███████╗    ███████╗ ██████╗ █████╗ ███╗   ██╗
 ██╔══██╗██╔═══██╗██║   ██║╚══██╔══╝██╔════╝    ██╔════╝██╔════╝██╔══██╗████╗  ██║
 ██████╔╝██║   ██║██║   ██║   ██║   █████╗      ███████╗██║     ███████║██╔██╗ ██║
 ██╔══██╗██║   ██║██║   ██║   ██║   ██╔══╝      ╚════██║██║     ██╔══██║██║╚██╗██║
 ██║  ██║╚██████╔╝╚██████╔╝   ██║   ███████╗    ███████║╚██████╗██║  ██║██║ ╚████║
 ╚═╝  ╚═╝ ╚═════╝  ╚═════╝    ╚═╝   ╚══════╝    ╚══════╝ ╚═════╝╚═╝  ╚═╝╚═╝  ╚═══╝
 by Raja Debnath · github.com/Raja-Debnath/route-scan · v${VERSION}
`;
}

/**
 * The symbols of the output. With --no-color the text stands on its own.
 */
function marks(noColor) {
  if (noColor) {
    return { scan: "", box: "", dir: "", key: "", ok: "", next: "", err: "", warn: "" };
  }
  return {
    scan: "🔍",
    box: "📦",
    dir: "📁",
    key: "🔑",
    ok: "✅",
    next: "👉",
    err: "❌",
    warn: "⚠️",
  };
}

/**
 * Compute path params once — reused for the output summary and the collection.
 */
function collectParams(routes) {
  return [...new Set(
    routes.flatMap(r => (r.fullPath.match(/:([a-zA-Z_]+)/g) || []).map(p => p.slice(1)))
  )];
}

async function run() {
  const { command, projectPath, flags } = parseArgs(process.argv.slice(2));

  if (flags.version) {
    console.log(VERSION);
    return 0;
  }

  if (flags.help) {
    console.log(HELP);
    return 0;
  }

  const { resolvedProject, projectName, outputDir } = resolvePaths(projectPath, { out: flags.out });

  if (!fs.existsSync(resolvedProject)) {
    console.error(`\n❌  Path not found: ${resolvedProject}\n`);
    return 1;
  }
  if (!fs.statSync(resolvedProject).isDirectory()) {
    console.error(`\n❌  Not a directory: ${resolvedProject}\n`);
    return 1;
  }

  if (command === "diff") {
    return await runDiff(resolvedProject, flags);
  }

  const format = flags.list ? "list" : (flags.format || "postman");

  const silent = flags.quiet || flags.json;
  const m = marks(flags.noColor);

  if (!silent) console.log(banner());
  if (!silent) console.log(`${m.scan}  Scanning: ${resolvedProject}\n`);

  const onProgress = flags.verbose
    ? ({ file, count }) => console.log(`  ${m.ok}  ${file} — ${count} route(s)`)
    : undefined;

  const includeBodies = flags.noBodies ? false : (flags.bodies ?? true);

  const report = await scanProjectReport(resolvedProject, {
    onProgress,
    includeBodies,
    includeOptional: flags.includeOptional,
    skipOrphans: flags.skipOrphans,
  });

  const routes = report.routes;

  if (flags.verbose && report.skipped.length) {
    console.log(`\n  ${m.warn}   Skipped`);
    const counted = new Map();
    for (const item of report.skipped) {
      const key = item.reason;
      counted.set(key, (counted.get(key) || 0) + 1);
    }
    for (const [reason, count] of counted) {
      console.log(`       ${count} route(s) — ${reason}`);
    }
  }

  if (!routes.length) {
    console.error(`${m.err}  No routes found. Make sure this is an Express or NestJS project.\n`);
    return 1;
  }

  const allParams = collectParams(routes);
  const baseUrl = flags.baseUrl || `http://localhost:${flags.port || 3000}`;

  // Machine-readable output — no files written.
  if (flags.json) {
    console.log(JSON.stringify({
      project: projectName,
      baseUrl,
      count: routes.length,
      routes: routes.map(r => ({
        method: r.method,
        path: r.path,
        fullPath: r.fullPath,
        folder: r.folder,
        file: r.file,
        line: r.line,
        params: r.params,
        query: r.query ?? [],
        headers: r.headers ?? [],
        framework: r.framework,
        body: r.body,
        auth: r.auth,
      })),
    }, null, 2));
    return 0;
  }

  ensureDir(outputDir);

  if (format === "list") {
    const outputPath = path.join(outputDir, `${projectName}.routes.txt`);
    listRoutes(routes, projectName, outputPath);
    return 0;
  }

  if (format === "bruno") {
    const brunoDir = path.join(outputDir, "bruno");
    const { files } = buildBrunoCollection(projectName, routes, { baseUrl });
    for (const [rel, content] of Object.entries(files)) {
      const target = path.join(brunoDir, rel);
      ensureDir(path.dirname(target));
      fs.writeFileSync(target, content);
    }
    if (flags.quiet) return 0;
    console.log(`${m.box}  Total routes : ${routes.length}`);
    console.log(`${m.ok}  Saved        : ${brunoDir}`);
    console.log(`\n${m.next}  Open the folder in Bruno — the "local" environment holds baseUrl + token\n`);
    return 0;
  }

  if (format === "openapi") {
    const spec = buildOpenApiSpec(projectName, routes, { baseUrl });
    const outputPath = path.join(outputDir, `${projectName}.openapi.json`);
    fs.writeFileSync(outputPath, JSON.stringify(spec, null, 2));
    if (flags.quiet) return 0;
    console.log(`${m.box}  Total routes : ${routes.length}`);
    console.log(`${m.ok}  Saved        : ${outputPath}`);
    console.log(`\n${m.next}  OpenAPI 3.1 spec — drop it into your docs pipeline\n`);
    return 0;
  }

  if (format === "curl" || format === "httpie") {
    const script = format === "curl"
      ? buildCurlScript(projectName, routes, { baseUrl })
      : buildHttpieScript(projectName, routes, { baseUrl });
    const outputPath = path.join(outputDir, `${projectName}.${format}.sh`);
    fs.writeFileSync(outputPath, script);
    fs.chmodSync(outputPath, 0o755);
    if (flags.quiet) return 0;
    console.log(`${m.box}  Total routes : ${routes.length}`);
    console.log(`${m.ok}  Saved        : ${outputPath}`);
    console.log(`\n${m.next}  Run it with: BASE_URL=http://localhost:3000 TOKEN=your-token bash ${path.basename(outputPath)}\n`);
    return 0;
  }

  const collection = buildPostmanCollection(projectName, routes, { baseUrl, allParams });
  const outputPath = path.join(outputDir, `${projectName}.postman_collection.json`);
  fs.writeFileSync(outputPath, JSON.stringify(collection, null, 2));

  if (flags.quiet) return 0;

  const folders = [...new Set(routes.map(r => r.folder))];

  console.log(`${m.box}  Total routes : ${routes.length}`);
  console.log(`${m.dir}  Folders      : ${folders.join(", ")}`);
  console.log(`${m.key}  Variables    : baseUrl, token${allParams.length ? ", " + allParams.join(", ") : ""}`);
  console.log(`${m.ok}  Saved        : ${outputPath}`);
  console.log(`\n${m.next}  Postman → Import → set {{baseUrl}} + {{token}} in Variables tab\n`);

  return 0;
}

/**
 * Compare the API surface between two points in history.
 */
async function runDiff(resolvedProject, flags) {
  const { diffProject } = await import("../src/diff/scan-diff.js");
  const { formatChanges, toJson } = await import("../src/diff/format.js");

  let result;
  try {
    result = await diffProject(resolvedProject, {
      base: flags.base,
      head: flags.head,
      mergeBase: flags.mergeBase,
      includeWorktree: flags.includeWorktree,
      includeBodies: flags.noBodies ? false : (flags.bodies ?? true),
    });
  } catch (err) {
    console.error(`\n❌  ${err.message}\n`);
    return 1;
  }

  if (flags.json) {
    console.log(JSON.stringify(toJson(result, result.context), null, 2));
  } else {
    console.log(formatChanges(result, result.context));
  }

  if (flags.failOnBreaking && result.summary.breaking > 0) {
    console.error(`\n❌  ${result.summary.breaking} breaking change(s) detected.\n`);
    return 3;
  }

  return 0;
}

try {
  process.exitCode = await run();
} catch (err) {
  if (err instanceof CliError) {
    console.error(`\n❌  ${err.message}\n`);
    console.error("Run `route-scan --help` for usage.\n");
    process.exitCode = err.exitCode;
  } else {
    console.error(`\n❌  ${err?.message || err}\n`);
    process.exitCode = 1;
  }
}
