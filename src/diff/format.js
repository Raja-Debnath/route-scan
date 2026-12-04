// src/diff/format.js
// Copyright (c) 2025 Raja Debnath (https://github.com/Raja-Debnath)
// MIT License

import { BREAKING, NON_BREAKING, INFO } from "./classify.js";

/**
 * Human-readable diff report.
 *
 * @param {{ changes: Array<object>, summary: object }} result
 * @param {{ base: string, head: string, mergeBase?: string }} context
 * @returns {string}
 */
export function formatChanges(result, context = {}) {
  const lines = [];

  const base = context.base || "base";
  const head = context.head || "HEAD";
  const merge = context.mergeBase ? ` (merge-base ${context.mergeBase.slice(0, 7)})` : "";

  lines.push(`API changes — ${base} → ${head}${merge}`);
  lines.push("");

  const groups = [
    { severity: BREAKING, title: "Breaking changes" },
    { severity: NON_BREAKING, title: "Non-breaking changes" },
    { severity: INFO, title: "Informational" },
  ];

  for (const group of groups) {
    const items = result.changes.filter(c => c.severity === group.severity);
    if (!items.length) continue;

    lines.push(`${group.title} (${items.length})`);

    for (const change of items) {
      const marker = change.severity === BREAKING ? "✖" : change.severity === NON_BREAKING ? "•" : "·";
      const label = change.type === "added" ? "added" : change.type === "removed" ? "removed" : "changed";
      lines.push(`  ${marker}  ${change.method} ${change.path} — ${label}`);
      for (const reason of change.reasons) lines.push(`       ${reason}`);
    }

    lines.push("");
  }

  const s = result.summary;
  lines.push(
    `Summary: ${s.added} added, ${s.removed} removed, ${s.changed} changed — ${s.breaking} breaking`
  );

  if (!result.changes.length) {
    lines.push("No API changes detected.");
  }

  return lines.join("\n");
}

/**
 * Machine-readable diff. Stable shape, stable key order.
 *
 * @param {{ changes: Array<object>, summary: object }} result
 * @param {{ base: string, head: string, mergeBase?: string }} context
 */
export function toJson(result, context = {}) {
  return {
    base: context.base ?? null,
    head: context.head ?? null,
    mergeBase: context.mergeBase ?? null,
    summary: result.summary,
    changes: result.changes.map(change => ({
      type: change.type,
      severity: change.severity,
      breaking: change.breaking,
      method: change.method,
      path: change.path,
      reasons: change.reasons,
      base: change.base,
      head: change.head,
    })),
  };
}
