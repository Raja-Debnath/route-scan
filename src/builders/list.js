// src/builders/list.js
// Copyright (c) 2025 Raja Debnath (https://github.com/Raja-Debnath)
// MIT License

import fs from "fs";

/**
 * Print routes as formatted text and save to file.
 * Used when --list flag is passed.
 * @param {Array<{ method, fullPath, file }>} routes
 * @param {string} projectName
 * @param {string} outputPath
 */
export function listRoutes(routes, projectName, outputPath) {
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

  lines.push("─".repeat(55));
  lines.push("");
  lines.push("PASTE THIS INTO ANY AI CHAT (ChatGPT / Claude / Gemini):");
  lines.push("─".repeat(55));
  lines.push("");
  lines.push(`Generate a Postman Collection v2.1 JSON for the project "${projectName}".`);
  lines.push("Rules:");
  lines.push("- Group routes into folders by resource (infer from paths)");
  lines.push("- Name each request cleanly e.g. 'Get All Orders', 'Delete User by ID'");
  lines.push("- Replace :param with {{param}} Postman variables");
  lines.push("- Use {{baseUrl}} as the host");
  lines.push("- No pre-request scripts, no test scripts, no dummy body data");
  lines.push("- Output ONLY raw valid Postman v2.1 JSON, nothing else");
  lines.push("");
  lines.push("Routes:");
  for (const r of routes)
    lines.push(`${r.method.padEnd(7)} ${r.fullPath}`);

  fs.writeFileSync(outputPath, lines.join("\n"));

  // Print to terminal too
  for (const [file, fileRoutes] of Object.entries(byFile)) {
    console.log(`\n  📄  ${file}`);
    for (const r of fileRoutes)
      console.log(`       ${r.method.padEnd(7)} ${r.fullPath}`);
  }

  console.log(`\n📦  Total routes : ${routes.length}`);
  console.log(`✅  Saved        : ${outputPath}`);
  console.log(`\n👉  Open the file → copy the prompt at the bottom → paste into any AI\n`);
}
