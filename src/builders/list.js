// src/builders/list.js
// Copyright (c) 2025 Raja Debnath (https://github.com/Raja-Debnath)
// MIT License

import fs from "fs";

/**
 * Print routes as formatted text and save to file.
 * @param {Array<{ method, fullPath, file }>} routes
 * @param {string} projectName
 * @param {string} [outputPath] - when given, the text is also written here
 * @param {{ writeFile?: boolean }} [opts]
 */
export function listRoutes(routes, projectName, outputPath, opts = {}) {
  const writeFile = opts.writeFile !== false && Boolean(outputPath);

  const lines = [];

  lines.push(`Project: ${projectName}`);
  lines.push(`Scanned: ${new Date().toLocaleString()}`);
  lines.push(`Total routes: ${routes.length}`);
  lines.push("");
  lines.push("─".repeat(55));
  lines.push("");

  // Group by source file
  const byFile = {};
  for (const r of routes) {
    if (!byFile[r.file]) byFile[r.file] = [];
    byFile[r.file].push(r);
  }

  for (const [file, fileRoutes] of Object.entries(byFile)) {
    lines.push(`# ${file}`);
    for (const r of fileRoutes)
      lines.push(`  ${r.method.padEnd(7)} ${r.fullPath}`);
    lines.push("");
  }

  if (writeFile) fs.writeFileSync(outputPath, lines.join("\n"));

  // Print to terminal too
  for (const [file, fileRoutes] of Object.entries(byFile)) {
    console.log(`\n  📄  ${file}`);
    for (const r of fileRoutes)
      console.log(`       ${r.method.padEnd(7)} ${r.fullPath}`);
  }

  console.log(`\n📦  Total routes : ${routes.length}`);
  if (writeFile) console.log(`✅  Saved        : ${outputPath}`);
  console.log(`\n👉  Run with --format postman to generate a collection.\n`);
}
