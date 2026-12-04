// src/parsers/usage.js
// Copyright (c) 2025 Raja Debnath (https://github.com/Raja-Debnath)
// MIT License

import t from "@babel/types";

/**
 * Query parameters a handler reads: req.query.page → "page".
 *
 * @param {object} handler - handler AST node, may be null
 * @returns {string[]}
 */
export function queryParamsOf(handler) {
  if (!handler) return [];

  const names = new Set();

  walkAst(handler, node => {
    if (!t.isMemberExpression(node)) return;
    if (node.computed) return;

    const object = node.object;
    if (!t.isMemberExpression(object) || object.computed) return;

    const owner = object.object;
    if (!t.isIdentifier(owner)) return;
    if (owner.name !== "req" && owner.name !== "request") return;

    const middle = object.property;
    if (!t.isIdentifier(middle) || middle.name !== "query") return;

    const key = node.property;
    if (t.isIdentifier(key)) names.add(key.name);
  });

  return [...names].sort();
}

/**
 * Minimal AST walker.
 */
export function walkAst(node, visit) {
  if (!node || typeof node !== "object") return;
  if (Array.isArray(node)) {
    for (const child of node) walkAst(child, visit);
    return;
  }
  if (typeof node.type !== "string") return;

  visit(node);

  for (const key of Object.keys(node)) {
    if (key === "loc" || key === "leadingComments" || key === "trailingComments") continue;
    walkAst(node[key], visit);
  }
}
