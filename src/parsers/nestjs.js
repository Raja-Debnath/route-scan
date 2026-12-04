// src/parsers/nestjs.js
// Copyright (c) 2025 Raja Debnath (https://github.com/Raja-Debnath)
// MIT License

import path from "path";

import { parseFile } from "./ast/parse-file.js";
import { literalString } from "./ast/module-facts.js";
import { joinPath } from "./mount-tree.js";
import { inferFolderName, extractParams } from "./naming.js";

/** Decorator names that register an HTTP route. */
const METHOD_DECORATORS = {
  Get: "GET",
  Post: "POST",
  Put: "PUT",
  Patch: "PATCH",
  Delete: "DELETE",
  Options: "OPTIONS",
  Head: "HEAD",
  All: "ALL",
};

/**
 * Name of the decorator on a class or method.
 * Handles @Controller("users") and @Controller.
 */
function decoratorName(node) {
  const decorators = node.decorators || [];
  for (const decorator of decorators) {
    const expression = decorator.expression;
    if (t_isCall(expression)) {
      const callee = expression.callee;
      if (callee && callee.type === "Identifier") return callee.name;
    } else if (expression && expression.type === "Identifier") {
      return expression.name;
    }
  }
  return null;
}

function t_isCall(node) {
  return node && node.type === "CallExpression";
}

/**
 * First argument of a decorator call, as a string.
 */
function decoratorStringArg(node) {
  const decorators = node.decorators || [];
  for (const decorator of decorators) {
    const expression = decorator.expression;
    if (!t_isCall(expression)) continue;
    const value = literalString(expression.arguments[0]);
    if (value !== null) return value;
  }
  return null;
}

/**
 * Unwrap `export class X` / `export default class X` to the class node.
 */
function classNodeOf(node) {
  if (!node) return null;
  if (node.type === "ClassDeclaration") return node;
  if (node.type === "ExportNamedDeclaration" || node.type === "ExportDefaultDeclaration") {
    const decl = node.declaration;
    if (decl && decl.type === "ClassDeclaration") return decl;
  }
  return null;
}

/**
 * Extract NestJS facts from one file.
 *
 * @returns {{
 *   controllers: Array<{ className, basePath, routes: Array<{ method, path, line }> }>,
 *   moduleControllers: string[],
 *   globalPrefixes: string[],
 *   bootstrapModules: string[]
 * }}
 */
export function extractNestFacts(ast) {
  const controllers = [];
  const moduleControllers = [];
  const globalPrefixes = [];
  const bootstrapModules = [];

  for (const statement of ast.program.body) {
    const node = classNodeOf(statement);
    if (!node || !node.id) continue;

    // ── @Controller class ────────────────────────────────────────────────────
    if (decoratorName(node) === "Controller") {
      const basePath = decoratorStringArg(node) ?? "";
      const routes = [];

      for (const member of node.body.body) {
        if (member.type !== "ClassMethod") continue;
        const methodName = decoratorName(member);
        if (!methodName || !(methodName in METHOD_DECORATORS)) continue;

        const subPath = decoratorStringArg(member) ?? "";
        routes.push({
          method: METHOD_DECORATORS[methodName],
          path: subPath,
          line: member.loc?.start.line,
          handler: member,
        });
      }

      controllers.push({ className: node.id.name, basePath, routes });
      continue;
    }

    // ── @Module({ controllers: [...] }) ──────────────────────────────────────
    if (decoratorName(node) === "Module") {
      for (const decorator of node.decorators || []) {
        const expression = decorator.expression;
        if (!t_isCall(expression)) continue;
        const arg = expression.arguments[0];
        if (!arg || arg.type !== "ObjectExpression") continue;

        for (const prop of arg.properties) {
          if (prop.type !== "ObjectProperty") continue;
          const key = prop.key.type === "Identifier" ? prop.key.name : prop.key.value;
          if (key !== "controllers") continue;
          if (prop.value.type !== "ArrayExpression") continue;
          for (const element of prop.value.elements) {
            if (element && element.type === "Identifier") moduleControllers.push(element.name);
          }
        }
      }
    }
  }

  // ── global prefix and bootstrap module ─────────────────────────────────────
  walk(ast, node => {
    if (node.type !== "CallExpression") return;
    const callee = node.callee;
    if (!callee || callee.type !== "MemberExpression") return;
    const property = callee.property;
    if (!property || property.type !== "Identifier") return;

    if (property.name === "setGlobalPrefix") {
      const value = literalString(node.arguments[0]);
      if (value !== null) globalPrefixes.push(value);
    }

    if (property.name === "create" && callee.object?.type === "MemberExpression") {
      const owner = callee.object.object;
      if (owner?.type === "Identifier" && owner.name === "NestFactory") {
        const arg = node.arguments[0];
        if (arg && arg.type === "Identifier") bootstrapModules.push(arg.name);
      }
    }
  });

  return { controllers, moduleControllers, globalPrefixes, bootstrapModules };
}

/**
 * Walk every node of an AST without Babel traverse (keeps this module light).
 */
function walk(node, visit) {
  if (!node || typeof node !== "object") return;
  if (Array.isArray(node)) {
    for (const child of node) walk(child, visit);
    return;
  }
  if (typeof node.type !== "string") return;
  visit(node);
  for (const key of Object.keys(node)) {
    if (key === "loc" || key === "leadingComments" || key === "trailingComments") continue;
    walk(node[key], visit);
  }
}

/**
 * Scan a project for NestJS routes.
 *
 * @param {string[]} files - absolute paths
 * @param {string} projectPath
 * @returns {Array<object>} routes in the same shape as Express routes
 */
export function scanNestFiles(files, projectPath) {
  const allControllers = [];
  const moduleControllers = [];
  const globalPrefixes = [];
  const bootstrapModules = [];

  for (const file of files) {
    const parsed = parseFile(file);
    if (!parsed) continue;
    const facts = extractNestFacts(parsed.ast);

    const relFile = path.relative(projectPath, file);
    for (const controller of facts.controllers) {
      allControllers.push({ ...controller, file: relFile });
    }
    moduleControllers.push(...facts.moduleControllers);
    globalPrefixes.push(...facts.globalPrefixes);
    bootstrapModules.push(...facts.bootstrapModules);
  }

  if (!allControllers.length) return [];

  const globalPrefix = globalPrefixes.length ? globalPrefixes[0] : "";
  const registered = new Set(moduleControllers);
  // When no module wiring is found, keep every controller — better than nothing.
  const useRegistered = registered.size > 0;

  const routes = [];
  const seen = new Set();

  for (const controller of allControllers) {
    if (useRegistered && !registered.has(controller.className)) continue;

    const folder = inferFolderName(controller.file);
    const base = joinPath(globalPrefix, controller.basePath);

    for (const route of controller.routes) {
      const fullPath = joinPath(base, route.path);
      const key = `${route.method}:${fullPath}:${controller.file}:${route.line}`;
      if (seen.has(key)) continue;
      seen.add(key);

      routes.push({
        method:   route.method,
        path:     route.path,
        fullPath,
        file:     controller.file,
        folder,
        line:     route.line,
        params:   extractParams(fullPath),
        instance: controller.className,
        framework: "nestjs",
        handler: route.handler ?? null,
        body:     { source: "none", confidence: "none", schema: null, example: null },
        auth:     { required: null, evidence: [] },
        mount:    null,
      });
    }
  }

  return routes;
}
