// tools/corpus/pattern-census.mjs
// How often each route pattern appears in the corpus, and how many
// route-shaped calls the scanner does not take.
//
//   node tools/corpus/pattern-census.mjs
//
// Copyright (c) 2025 Raja Debnath (https://github.com/Raja-Debnath)
// MIT License

import fs from "node:fs";
import path from "node:path";

import { scanProjectReport } from "../../src/index.js";
import { CORPUS_ROOT, parseFile, sourceFiles } from "./lib.mjs";

const METHODS = ["get", "post", "put", "patch", "delete", "options", "head", "all"];

const repos = fs.readdirSync(CORPUS_ROOT, { withFileTypes: true })
  .filter(entry => entry.isDirectory())
  .map(entry => entry.name)
  .sort();

const columns = ["calls", "literal", "const", "template", "other", "this.x", "use(var)", "computed", "this.route", "MISSED"];
const rows = [];

for (const repo of repos) {
  const dir = path.join(CORPUS_ROOT, repo);
  const counts = Object.fromEntries(columns.map(name => [name, 0]));

  // The routes the scanner reported, by file and line.
  const report = await scanProjectReport(dir, { includeBodies: false });
  const reported = new Set(report.routes.map(r => `${path.join(dir, r.file)}:${r.line}`));

  for (const file of sourceFiles(dir)) {
    const source = fs.readFileSync(file, "utf-8");
    const isNest = source.includes("@nestjs/");
    const isExpress = /require\(["']express["']\)|from ["']express["']/.test(source);
    if (!isNest && !isExpress) continue;

    const ast = parseFile(file);
    if (!ast) continue;

    const walk = (node) => {
      if (!node || typeof node !== "object") return;
      if (Array.isArray(node)) {
        for (const child of node) walk(child);
        return;
      }

      if (node.type === "CallExpression" && node.callee?.type === "MemberExpression") {
        const { property, computed } = node.callee;
        const name = computed ? null : property?.name;
        const receiver = node.callee.object;

        if (computed && receiver?.type === "Identifier") counts.computed++;
        if (name === "route" && receiver?.type === "ThisExpression") counts["this.route"]++;

        if (name === "use" && receiver?.type === "Identifier") {
          const first = node.arguments[0];
          if (first && first.type !== "StringLiteral") counts["use(var)"];
        }

        if (METHODS.includes(name)) {
          counts.calls++;
          const first = node.arguments[0];
          if (first?.type === "StringLiteral") counts.literal++;
          else if (first?.type === "TemplateLiteral") counts.template++;
          else if (first?.type === "Identifier") counts.const++;
          else counts.other++;

          if (receiver?.type === "MemberExpression" && receiver.object?.type === "ThisExpression") counts["this.x"]++;

          // A route-shaped call the scanner did not take.
          const receiverName = receiver?.type === "Identifier" ? receiver.name : null;
          const routeShaped = receiverName && /^(app|router|server|api|r|instance|express)/i.test(receiverName);
          if (routeShaped && !reported.has(`${file}:${node.loc?.start?.line}`)) counts.MISSED++;
        }
      }

      for (const key of Object.keys(node)) {
        if (key === "loc" || key === "start" || key === "end") continue;
        walk(node[key]);
      }
    };

    walk(ast.program);
  }

  rows.push({ repo, counts });
}

const header = ["repo".padEnd(18), ...columns.map(name => name.padStart(11))].join("");
console.log(header);
console.log("─".repeat(header.length));

const totals = Object.fromEntries(columns.map(name => [name, 0]));
for (const row of rows) {
  console.log([row.repo.padEnd(18), ...columns.map(name => String(row.counts[name]).padStart(11))].join(""));
  for (const name of columns) totals[name] += row.counts[name];
}
console.log("─".repeat(header.length));
console.log(["TOTAL".padEnd(18), ...columns.map(name => String(totals[name]).padStart(11))].join(""));
