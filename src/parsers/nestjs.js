// src/parsers/nestjs.js
// Copyright (c) 2025 Raja Debnath (https://github.com/Raja-Debnath)
// MIT License

import path from "path";
import t from "@babel/types";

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
 * Local names that stand for a NestJS decorator, and the decorator they mean.
 *
 *   import { Controller as Ctrl } from "@nestjs/common"  → Ctrl means Controller
 *   import * as common from "@nestjs/common"              → common.Get means Get
 */
function decoratorAliases(ast) {
  const aliases = new Map();
  const namespaces = new Set();

  for (const statement of ast.program.body) {
    if (!t.isImportDeclaration(statement)) continue;
    if (statement.source.value !== "@nestjs/common") continue;

    for (const specifier of statement.specifiers) {
      if (t.isImportNamespaceSpecifier(specifier)) {
        namespaces.add(specifier.local.name);
        continue;
      }
      if (t.isImportSpecifier(specifier)) {
        const imported = specifier.imported.name ?? specifier.imported.value;
        aliases.set(specifier.local.name, imported);
      }
    }
  }

  return { aliases, namespaces };
}

/**
 * The call of a named decorator, when the node carries it.
 *
 *   @Get(":id") @Version("2")  → the @Version call
 */
function findDecorator(node, wanted, aliases, namespaces) {
  for (const decorator of node.decorators || []) {
    const expression = decorator.expression;
    if (!t.isCallExpression(expression)) continue;
    if (canonicalName(expression.callee, aliases, namespaces) !== wanted) continue;
    return expression;
  }
  return null;
}

/**
 * Canonical name of the decorator on a class or method.
 *
 * Handles @Controller("users"), @Controller, @Ctrl("users") (aliased) and
 * @common.Get() (namespace import).
 */
function decoratorName(node, aliases, namespaces, wanted = null) {
  for (const decorator of node.decorators || []) {
    const expression = decorator.expression;
    const name = t.isCallExpression(expression)
      ? canonicalName(expression.callee, aliases, namespaces)
      : canonicalName(expression, aliases, namespaces);
    if (!name) continue;
    if (wanted === null || name === wanted) return name;
  }

  return null;
}

/**
 * The query and header params a handler reads.
 *
 *   @Query('categoryId')  → a query param
 *   @Headers('idempotency-key')  → a header
 *
 * The decorator may be imported under an alias or used through a namespace,
 * so the name is resolved the same way a route decorator is.
 *
 * @param {object} method - the method AST node
 * @param {Map<string,string>} aliases
 * @param {Set<string>} namespaces
 * @returns {{ query: string[], headers: string[] }}
 */
function handlerParamsOf(method, aliases, namespaces) {
  const query = [];
  const headers = [];

  for (const param of method?.params ?? []) {
    for (const decorator of param.decorators || []) {
      const expression = decorator.expression;
      if (!t.isCallExpression(expression)) continue;

      const name = canonicalName(expression.callee, aliases, namespaces);
      if (name !== "Query" && name !== "Headers") continue;

      const argument = expression.arguments[0];
      const value = literalString(argument);
      if (!value) continue;

      if (name === "Query") query.push(value);
      else headers.push(value);
    }
  }

  return { query: [...new Set(query)], headers: [...new Set(headers)] };
}

/**
 * Canonical name behind a decorator reference.
 */
function canonicalName(reference, aliases, namespaces) {
  if (t.isIdentifier(reference)) {
    return aliases.get(reference.name) ?? reference.name;
  }

  if (t.isMemberExpression(reference) && !reference.computed) {
    // common.Get() — the namespace carries no meaning, the property does.
    if (t.isIdentifier(reference.object) && namespaces.has(reference.object.name)) {
      return reference.property.name;
    }
    if (t.isIdentifier(reference.property)) return reference.property.name;
  }

  return null;
}

/**
 * Path argument of a decorator.
 *
 * Supports the string form (@Controller("users")), the object form
 * (@Controller({ path: "users" })) and no argument at all.
 */
function decoratorPathArg(call, aliases, namespaces, constants, file, graph) {
  if (!call) return null;

  const argument = call.arguments[0];
  if (!argument) return "";

  const value = literalString(argument);
  if (value !== null) return value;

  // @Controller(["/a", "/b"]) — the controller answers on both paths.
  if (t.isArrayExpression(argument)) {
    const paths = [];
    for (const element of argument.elements) {
      if (!element) continue;
      const resolved = decoratorPathArg(
        { arguments: [element] }, aliases, namespaces, constants, file, graph
      );
      if (typeof resolved === "string") paths.push(resolved);
      else if (Array.isArray(resolved)) paths.push(...resolved);
    }
    return paths.length ? paths : null;
  }

  // A constant, an enum member or a template literal of them.
  if (graph && file) {
    const resolved = graph.resolveString(argument, file);
    if (resolved !== null) return resolved;
  }

  // @Controller(BASE) — a constant of this file
  if (constants && t.isIdentifier(argument) && constants.has(argument.name)) {
    return constants.get(argument.name);
  }

  // @Controller({ path: "users" }) — and @Controller({ version: VERSION_NEUTRAL }),
  // which has no path at all.
  if (t.isObjectExpression(argument)) {
    let sawPath = false;
    for (const prop of argument.properties) {
      if (!t.isObjectProperty(prop)) continue;
      const key = t.isIdentifier(prop.key) ? prop.key.name : prop.key.value;
      if (key !== "path") continue;
      sawPath = true;
      const pathValue = literalString(prop.value) ??
        (graph && file ? graph.resolveString(prop.value, file) : null);
      if (pathValue !== null) return pathValue;
    }
    if (!sawPath) return "";
  }

  return null;
}

/**
 * Whether a decorator asks for an authenticated caller.
 *
 *   RequireAuthentication, RequirePermissions, RequireSellerPermission,
 *   RequireRoles — the route asks who the caller is.
 *
 *   Public, Anonymous, SkipAuth — the route asks for nothing.
 */
const AUTH_REQUIRED_DECORATORS = /^(require|needs?|authenticated)/i;
const AUTH_OPTIONAL_DECORATORS = /^(public|anonymous|open|skipauth|allowanonymous|noauth)/i;
const AUTH_GUARD_NAMES = /auth|jwt|session|token/i;

/**
 * The auth a node asks for, from the decorators on it.
 *
 * @returns {{ required: boolean | null, evidence: string[] }}
 */
function authFromDecorators(node, aliases, namespaces) {
  const evidence = [];
  let required = null;

  for (const decorator of node.decorators || []) {
    const expression = decorator.expression;
    const name = t.isCallExpression(expression)
      ? canonicalName(expression.callee, aliases, namespaces)
      : canonicalName(expression, aliases, namespaces);
    if (!name) continue;

    if (AUTH_OPTIONAL_DECORATORS.test(name)) {
      required = false;
      evidence.push(name);
      continue;
    }

    if (AUTH_REQUIRED_DECORATORS.test(name)) {
      required = true;
      evidence.push(name);
      continue;
    }

    // @UseGuards(JwtAuthGuard) — a guard that checks the caller.
    if (name === "UseGuards" && t.isCallExpression(expression)) {
      for (const argument of expression.arguments) {
        if (!t.isIdentifier(argument)) continue;
        if (!AUTH_GUARD_NAMES.test(argument.name)) continue;
        required = true;
        evidence.push(`UseGuards(${argument.name})`);
      }
    }
  }

  return { required, evidence };
}

/**
 * True when a decorator asks for no version — VERSION_NEUTRAL.
 */
function isVersionNeutral(node) {
  if (!node || !t.isIdentifier(node)) return false;
  return node.name === "VERSION_NEUTRAL";
}

/**
 * The paths a setGlobalPrefix call excludes.
 *
 *   { exclude: ["health"] }                 → ["health"]
 *   { exclude: [...UNPREFIXED_ROUTES] }      → ["health", "ready", "metrics"]
 *
 * The second form is a list of objects — `{ path: 'health', method: ... }`.
 */
function excludedPaths(node, file, graph) {
  const paths = [];
  if (!node) return paths;

  const array = graph && file ? graph.resolveNode(node, file) : node;
  if (!array || !t.isArrayExpression(array)) return paths;

  for (const element of array.elements) {
    if (!element) continue;

    // [...UNPREFIXED_ROUTES] — the list is somewhere else.
    if (t.isSpreadElement(element)) {
      paths.push(...excludedPaths(element.argument, file, graph));
      continue;
    }

    // { path: 'health', method: RequestMethod.GET }
    if (t.isObjectExpression(element)) {
      for (const prop of element.properties) {
        if (!t.isObjectProperty(prop)) continue;
        const key = t.isIdentifier(prop.key) ? prop.key.name : prop.key.value;
        if (key !== "path") continue;
        const value = literalString(prop.value) ??
          (graph && file ? graph.resolveString(prop.value, file) : null);
        if (value !== null) paths.push(value);
      }
      continue;
    }

    const value = literalString(element) ??
      (graph && file ? graph.resolveString(element, file) : null);
    if (value !== null) paths.push(value);
  }

  return paths;
}

/**
 * The controllers of a dynamic module.
 *
 *   export const DomainsModule = {
 *     forRoot(): DynamicModule {
 *       return { module: DomainsModuleDefinition, controllers: [DomainsController] };
 *     },
 *   };
 *
 * The controllers are not in a decorator, they are in a returned object.
 */
function dynamicModuleControllers(ast) {
  const names = [];

  walk(ast, node => {
    if (!t.isObjectExpression(node)) return;

    // A dynamic module always names the class it stands for.
    const isModule = node.properties.some(prop => {
      if (!t.isObjectProperty(prop)) return false;
      const key = t.isIdentifier(prop.key) ? prop.key.name : prop.key.value;
      return key === "module";
    });
    if (!isModule) return;

    for (const prop of node.properties) {
      if (!t.isObjectProperty(prop)) continue;
      const key = t.isIdentifier(prop.key) ? prop.key.name : prop.key.value;
      if (key !== "controllers") continue;
      names.push(...arrayElementsOf(prop.value, ast));
    }
  });

  return names;
}

/**
 * The names inside an array expression.
 *
 * Handles the shorthand form @Module({ controllers }) by looking the
 * identifier up in the file's own top-level variables.
 */
function arrayElementsOf(node, ast) {
  if (!node) return [];

  if (t.isArrayExpression(node)) {
    const names = [];
    for (const element of node.elements) {
      if (!element) continue;
      if (t.isIdentifier(element)) {
        names.push(element.name);
        continue;
      }
      // `controllers: [...getControllers()]`
      if (t.isSpreadElement(element)) {
        names.push(...arrayElementsOf(element.argument, ast));
      }
    }
    return names;
  }

  if (t.isIdentifier(node)) {
    for (const statement of ast.program.body) {
      const varStmt = t.isExportNamedDeclaration(statement) && t.isVariableDeclaration(statement.declaration)
        ? statement.declaration
        : statement;
      if (!t.isVariableDeclaration(varStmt)) continue;
      for (const decl of varStmt.declarations) {
        if (!t.isIdentifier(decl.id) || decl.id.name !== node.name) continue;
        return arrayElementsOf(decl.init, ast);
      }
    }
    return [];
  }

  // `getControllers()` — a local function that returns the list.
  if (t.isCallExpression(node) && t.isIdentifier(node.callee)) {
    const fn = localFunction(ast, node.callee.name);
    if (!fn) return [];

    const names = [];
    for (const statement of fn.body.body) {
      if (!t.isReturnStatement(statement) || !statement.argument) continue;
      names.push(...arrayElementsOf(statement.argument, ast));
    }
    return names;
  }

  return [];
}

/**
 * A function declared in this file.
 */
function localFunction(ast, name) {
  for (const statement of ast.program.body) {
    const decl = t.isExportNamedDeclaration(statement) ? statement.declaration : statement;
    if (!t.isFunctionDeclaration(decl) || !decl.id) continue;
    if (decl.id.name !== name) continue;
    return decl;
  }
  return null;
}

/**
 * Route methods of a controller, including the ones it inherits.
 *
 * A NestJS controller extends a base class, and the decorated methods of that
 * base class are routes too.
 */
function decoratedMethods(classNode, aliases, namespaces, classes, constants, file, graph, seen = new Set()) {
  const methods = [];

  for (const member of classNode.body.body) {
    if (!t.isClassMethod(member)) continue;

    // The route decorator, matched by name — another decorator may come first.
    let methodName = null;
    for (const verb of Object.keys(METHOD_DECORATORS)) {
      if (decoratorName(member, aliases, namespaces, verb)) {
        methodName = verb;
        break;
      }
    }

    const versionCall = findDecorator(member, "Version", aliases, namespaces);
    const versionArgument = versionCall ? versionCall.arguments[0] : null;
    const version = versionArgument
      ? (literalString(versionArgument) ??
         (t.isIdentifier(versionArgument) && constants.has(versionArgument.name)
           ? constants.get(versionArgument.name)
           : null))
      : null;
    const versionNeutral = isVersionNeutral(versionArgument);

    if (!methodName || !(methodName in METHOD_DECORATORS)) continue;

    const call = findDecorator(member, methodName, aliases, namespaces);
    const argument = call ? call.arguments[0] : null;
    const resolvedPath = decoratorPathArg(call, aliases, namespaces, constants, file, graph);
    if (argument && resolvedPath === null) continue;

    // A method may answer on more than one path.
    const paths = resolvedPath === null
      ? []
      : Array.isArray(resolvedPath) ? resolvedPath : [resolvedPath];

    for (const methodPath of paths) {
      methods.push({
        methodName,
        path: methodPath,
        version,
        versionNeutral,
        auth: authFromDecorators(member, aliases, namespaces),
        member,
      });
    }
  }

  // Walk up the extends chain.
  const parent = classNode.superClass;
  if (t.isIdentifier(parent) && !seen.has(parent.name)) {
    seen.add(parent.name);
    const base = classes.get(parent.name);
    if (base) methods.push(...decoratedMethods(base, aliases, namespaces, classes, constants, file, graph, seen));
  }

  return methods;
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
export function extractNestFacts(ast, file = null, graph = null) {
  const controllers = [];
  const moduleControllers = [];
  const globalPrefixes = [];
  const globalPrefixExcludes = [];
  const bootstrapModules = [];
  const moduleCount = { value: 0 };
  const versioning = { type: null, defaultVersion: null };

  const { aliases, namespaces } = decoratorAliases(ast);

  // Module-level string constants: @Controller(BASE)
  const constants = new Map();
  for (const statement of ast.program.body) {
    if (!t.isVariableDeclaration(statement)) continue;
    for (const decl of statement.declarations) {
      if (!t.isIdentifier(decl.id)) continue;
      const value = literalString(decl.init);
      if (value !== null) constants.set(decl.id.name, value);
    }
  }

  // Every class in this file, so a controller can find its base class.
  const classes = new Map();
  for (const statement of ast.program.body) {
    const node = classNodeOf(statement);
    if (node && node.id) classes.set(node.id.name, node);
  }

  for (const statement of ast.program.body) {
    const node = classNodeOf(statement);
    if (!node || !node.id) continue;

    // ── @Controller class ────────────────────────────────────────────────────
    if (decoratorName(node, aliases, namespaces, "Controller")) {
      const call = findDecorator(node, "Controller", aliases, namespaces);
      const argument = call ? call.arguments[0] : null;
      const resolvedPath = decoratorPathArg(call, aliases, namespaces, constants, file, graph);

      // A path we cannot read — the real URL is unknown, so nothing is
      // reported for this controller.
      if (argument && resolvedPath === null) continue;

      // A controller may answer on more than one path.
      const basePaths = resolvedPath === null
        ? []
        : Array.isArray(resolvedPath) ? resolvedPath : [resolvedPath];
      if (!basePaths.length) continue;

      // @Controller({ version: VERSION_NEUTRAL }) — no version in the path.
      let versionNeutral = false;
      if (call && t.isObjectExpression(call.arguments[0])) {
        for (const prop of call.arguments[0].properties) {
          if (!t.isObjectProperty(prop)) continue;
          const key = t.isIdentifier(prop.key) ? prop.key.name : prop.key.value;
          if (key !== "version") continue;
          versionNeutral = isVersionNeutral(prop.value);
        }
      }

      const basePath = basePaths[0];
      const controllerAuth = authFromDecorators(node, aliases, namespaces);
      const routes = [];

      for (const member of decoratedMethods(node, aliases, namespaces, classes, constants, file, graph)) {
        const params = handlerParamsOf(member.member, aliases, namespaces);
        routes.push({
          method: METHOD_DECORATORS[member.methodName],
          path: member.path,
          version: member.version,
          versionNeutral: member.versionNeutral,
          auth: member.auth,
          line: member.member.loc?.start.line,
          handler: member.member,
          query: params.query,
          headers: params.headers,
        });
      }

      controllers.push({
        className: node.id.name,
        basePath,
        basePaths,
        versionNeutral,
        controllerAuth,
        routes,
      });
      continue;
    }

    // ── @Module({ controllers: [...] }) ──────────────────────────────────────
    if (decoratorName(node, aliases, namespaces, "Module")) {
      moduleCount.value++;
      moduleControllers.push(...dynamicModuleControllers(ast));
      for (const decorator of node.decorators || []) {
        const expression = decorator.expression;
        if (!t.isCallExpression(expression)) continue;
        const arg = expression.arguments[0];
        if (!arg || arg.type !== "ObjectExpression") continue;

        for (const prop of arg.properties) {
          if (prop.type !== "ObjectProperty") continue;
          const key = prop.key.type === "Identifier" ? prop.key.name : prop.key.value;
          if (key !== "controllers") continue;

          const elements = arrayElementsOf(prop.value, ast);
          for (const name of elements) moduleControllers.push(name);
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

    if (property.name === "enableVersioning") {
      const options = node.arguments[0];
      if (options && options.type === "ObjectExpression") {
        for (const prop of options.properties) {
          if (prop.type !== "ObjectProperty") continue;
          const key = prop.key.type === "Identifier" ? prop.key.name : prop.key.value;

          if (key === "type") {
            // VersioningType.URI
            const value = prop.value;
            if (value.type === "MemberExpression" && value.property.type === "Identifier") {
              versioning.type = value.property.name;
            }
          }

          if (key === "defaultVersion") {
            const value = literalString(prop.value) ??
              (graph && file ? graph.resolveString(prop.value, file) : null);
            if (value !== null) versioning.defaultVersion = value;
          }
        }
      }
    }

    if (property.name === "setGlobalPrefix") {
      const value = literalString(node.arguments[0]) ??
        (graph && file ? graph.resolveString(node.arguments[0], file) : null);
      if (value !== null) globalPrefixes.push(value);

      // app.setGlobalPrefix("api", { exclude: ["health"] })
      const options = node.arguments[1];
      if (options && options.type === "ObjectExpression") {
        for (const prop of options.properties) {
          if (prop.type !== "ObjectProperty") continue;
          const key = prop.key.type === "Identifier" ? prop.key.name : prop.key.value;
          if (key !== "exclude") continue;
          globalPrefixExcludes.push(...excludedPaths(prop.value, file, graph));
        }
      }
    }

    if (property.name === "create" && callee.object?.type === "MemberExpression") {
      const owner = callee.object.object;
      if (owner?.type === "Identifier" && owner.name === "NestFactory") {
        const arg = node.arguments[0];
        if (arg && arg.type === "Identifier") bootstrapModules.push(arg.name);
      }
    }
  });

  return {
    controllers,
    moduleControllers,
    globalPrefixes,
    globalPrefixExcludes,
    bootstrapModules,
    versioning,
    moduleCount: moduleCount.value,
  };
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
  const entries = [];

  for (const file of files) {
    const parsed = parseFile(file);
    if (!parsed) continue;
    entries.push({
      facts: extractNestFacts(parsed.ast),
      relFile: path.relative(projectPath, file),
    });
  }

  return nestRoutesFromFacts(entries, projectPath);
}

/**
 * Build NestJS routes from facts that were already extracted.
 *
 * @param {Array<{ facts: object, relFile: string }>} entries
 * @param {string} projectPath
 */
export function nestRoutesFromFacts(entries, projectPath) {
  const allControllers = [];
  const moduleControllers = [];
  const globalPrefixes = [];
  const globalPrefixExcludes = [];
  const bootstrapModules = [];
  const versionings = [];
  let moduleCount = 0;

  for (const { facts, relFile } of entries) {
    for (const controller of facts.controllers) {
      allControllers.push({ ...controller, file: relFile });
    }
    moduleControllers.push(...facts.moduleControllers);
    globalPrefixes.push(...facts.globalPrefixes);
    globalPrefixExcludes.push(...facts.globalPrefixExcludes);
    bootstrapModules.push(...facts.bootstrapModules);
    if (facts.versioning.type) versionings.push(facts.versioning);
    moduleCount += facts.moduleCount;
  }

  if (!allControllers.length) return [];

  const globalPrefix = globalPrefixes.length ? globalPrefixes[0] : "";

  // URI versioning puts the version in front of the path: /v1/users
  const versioning = versionings.find(v => v.type === "URI" && v.defaultVersion) || null;
  const defaultVersionPrefix = versioning ? `/v${versioning.defaultVersion}` : "";
  const registered = new Set(moduleControllers);
  // When at least one @Module exists, only controllers it declares are routes.
  // With no module at all, keep every controller — better than nothing.
  const useRegistered = moduleCount > 0;

  const routes = [];
  const seen = new Set();

  for (const controller of allControllers) {
    // A controller no module declares may still be registered at runtime, so
    // it is reported — flagged — rather than hidden.
    const unregistered = useRegistered && !registered.has(controller.className);

    const folder = inferFolderName(controller.file);

    const basePaths = controller.basePaths?.length ? controller.basePaths : [controller.basePath];

    for (const route of controller.routes) {
      for (const controllerPath of basePaths) {
        // A route excluded from the global prefix keeps its own path.
        const excluded = globalPrefixExcludes.some(exclude => {
          const target = exclude.replace(/^\//, "");
          const routePath = joinPath(controllerPath, route.path).replace(/^\//, "");
          return routePath === target || routePath.startsWith(target + "/");
        });

        const versionNeutral = route.versionNeutral || controller.versionNeutral;
        const versionPrefix = versionNeutral
          ? ""
          : route.version
            ? `/v${route.version}`
            : defaultVersionPrefix;

        // The version sits in front of the controller path, the global prefix
        // in front of the version: /api/v1/users.
        const versioned = joinPath(versionPrefix, joinPath(controllerPath, route.path));
        const fullPath = excluded ? versioned : joinPath(globalPrefix, versioned);

        // The method's own decorators win over the controller's.
        const methodAuth = route.auth ?? { required: null, evidence: [] };
        const controllerAuth = controller.controllerAuth ?? { required: null, evidence: [] };
        const routeAuth = methodAuth.required === null && methodAuth.evidence.length === 0
          ? controllerAuth
          : methodAuth;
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
          query:    route.query.map(name => ({ name, required: false, source: "decorator", confidence: "high" })),
          headers:  route.headers.map(name => ({ name, required: false, source: "decorator", confidence: "high" })),
          instance: controller.className,
          framework: "nestjs",
          unregistered,
          handler: route.handler ?? null,
          body:     { source: "none", confidence: "none", schema: null, example: null },
          auth:     routeAuth,
          mount:    null,
        });
      }
    }
  }

  return routes;
}
