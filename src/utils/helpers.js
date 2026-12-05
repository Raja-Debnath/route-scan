// src/utils/helpers.js
// Copyright (c) 2025 Raja Debnath (https://github.com/Raja-Debnath)
// MIT License

import fs from "fs";
import path from "path";
import { parseArgs as nodeParseArgs } from "node:util";
import { CliError } from "./errors.js";

/**
 * Output formats route-scan can produce.
 */
export const FORMATS = ["postman", "list", "bruno", "openapi", "curl", "httpie"];

const OPTIONS = {
  help:      { type: "boolean", short: "h" },
  version:   { type: "boolean", short: "V" },
  list:      { type: "boolean", short: "l" },
  format:    { type: "string",  short: "f" },
  out:       { type: "string",  short: "o" },
  port:      { type: "string",  short: "p" },
  "base-url": { type: "string" },
  json:      { type: "boolean" },
  quiet:     { type: "boolean", short: "q" },
  verbose:   { type: "boolean", short: "v" },
  "no-color": { type: "boolean" },
  bodies:    { type: "boolean" },
  "no-bodies": { type: "boolean" },
  "include-optional": { type: "boolean" },
  "no-orphans": { type: "boolean" },
  base:       { type: "string" },
  head:       { type: "string" },
  "merge-base": { type: "boolean" },
  "no-merge-base": { type: "boolean" },
  "include-worktree": { type: "boolean" },
  "fail-on-breaking": { type: "boolean" },
};

/**
 * Parse CLI arguments.
 *
 * route-scan [path] [flags]
 * route-scan diff [path] [flags]
 *
 * @param {string[]} argv
 * @returns {{ command: "scan"|"diff", projectPath: string, flags: object }}
 */
export function parseArgs(argv) {
  let parsed;
  try {
    parsed = nodeParseArgs({
      args: argv,
      options: OPTIONS,
      allowPositionals: true,
      strict: true,
    });
  } catch (err) {
    throw new CliError(err.message);
  }

  const { values, positionals } = parsed;

  const flags = {
    help:    Boolean(values.help),
    version: Boolean(values.version),
    list:    Boolean(values.list),
    format:  values.format || null,
    out:     values.out || null,
    port:    null,
    baseUrl: values["base-url"] || null,
    json:    Boolean(values.json),
    quiet:   Boolean(values.quiet),
    verbose: Boolean(values.verbose),
    base:    values.base || null,
    head:    values.head || null,
    mergeBase: values["merge-base"] ?? !values["no-merge-base"],
    includeWorktree: Boolean(values["include-worktree"]),
    failOnBreaking: Boolean(values["fail-on-breaking"]),
    noColor: Boolean(values["no-color"]),
    bodies: values.bodies ?? null,
    noBodies: Boolean(values["no-bodies"]),
    includeOptional: Boolean(values["include-optional"]),
    skipOrphans: Boolean(values["no-orphans"]),
  };

  if (values.port !== undefined) {
    const port = Number(values.port);
    if (!Number.isInteger(port) || port < 1 || port > 65535) {
      throw new CliError(
        `Invalid value for --port: "${values.port}" (expected an integer between 1 and 65535)`
      );
    }
    flags.port = port;
  }

  if (flags.format && !FORMATS.includes(flags.format)) {
    throw new CliError(
      `Invalid value for --format: "${flags.format}" (expected one of: ${FORMATS.join(", ")})`
    );
  }

  let command = "scan";
  let rest = positionals;
  if (positionals[0] === "diff") {
    command = "diff";
    rest = positionals.slice(1);
  }
  if (rest.length > 1) {
    throw new CliError(`Unexpected argument "${rest[1]}"`);
  }

  return { command, projectPath: rest[0] || ".", flags };
}

/**
 * Resolve project path and derive output paths.
 *
 * Output goes to the current working directory by default. It is never placed
 * inside the scanned project, so running the tool never pollutes someone's repo.
 *
 * @param {string} projectPath
 * @param {{ out?: string }} [opts]
 */
export function resolvePaths(projectPath, opts = {}) {
  const resolvedProject = path.resolve(projectPath);
  const projectName     = path.basename(resolvedProject);
  const outputDir       = resolveOutputDir(resolvedProject, opts.out);

  return { resolvedProject, projectName, outputDir };
}

/**
 * Decide where generated files are written.
 * @param {string} projectRoot - absolute path of the scanned project
 * @param {string|null} outFlag - value of --out, if given
 */
export function resolveOutputDir(projectRoot, outFlag) {
  if (outFlag) return path.resolve(process.cwd(), outFlag);

  const candidate = path.resolve(process.cwd(), "route-scan-output");
  const inside = candidate === projectRoot || candidate.startsWith(projectRoot + path.sep);
  if (!inside) return candidate;

  // cwd is inside the scanned project — write beside it instead of into it
  const sibling = path.resolve(path.dirname(projectRoot), "route-scan-output");
  if (sibling === candidate || sibling.startsWith(projectRoot + path.sep)) return candidate;
  return sibling;
}

/**
 * Ensure a directory exists, create it if not.
 */
export function ensureDir(dirPath) {
  if (!fs.existsSync(dirPath)) {
    fs.mkdirSync(dirPath, { recursive: true });
  }
}

/**
 * Capitalize and humanize a string.
 * camelCase / snake_case / kebab-case → Title Case Words
 */
export function cap(s) {
  if (!s) return "";
  return s
    .replace(/([a-z])([A-Z])/g, "$1 $2")
    .replace(/[_-]+/g, " ")
    .replace(/^\w/, c => c.toUpperCase());
}

/**
 * Route path segments that identify a public auth endpoint.
 * These must not carry a bearer token — sending an empty Authorization header
 * to /login is how a generated collection fails on first use.
 */
const AUTH_LIKE_SEGMENTS = new Set([
  "login", "logout", "signin", "signout",
  "register", "signup", "refresh", "verify",
  "forgot", "reset", "password", "otp",
  "callback", "authorize",
]);

/**
 * Path segments that mark a route as open to everyone.
 *
 * A route under /public is reachable without a token, whatever its name
 * says. The segment has to stand on its own: /api/v1/public/taxonomy is
 * public, but /api/v1/publisher is not.
 */
const PUBLIC_SEGMENTS = new Set(["public"]);

/**
 * Is this route a public auth endpoint?
 * Matches on any path segment, so /api/v1/auth/login is caught.
 * @param {string} routePath
 */
export function isAuthLikeRoute(routePath) {
  return String(routePath)
    .split("/")
    .filter(Boolean)
    .some(segment => AUTH_LIKE_SEGMENTS.has(segment.toLowerCase()));
}

/**
 * Is this route open to everyone?
 *
 * A path segment of "public" makes the route open. A route under an auth
 * path is not public — /public/auth/logout still needs a token.
 *
 * @param {string} routePath
 */
export function isPublicRoute(routePath) {
  const segments = String(routePath)
    .split("/")
    .filter(Boolean)
    .map(segment => segment.toLowerCase());

  if (!segments.some(segment => PUBLIC_SEGMENTS.has(segment))) return false;
  if (segments.some(segment => AUTH_LIKE_SEGMENTS.has(segment))) return false;

  return true;
}

/**
 * Path segments of the operational endpoints — the ones a probe or a
 * scraper calls without a token.
 */
const OPS_SEGMENTS = new Set([
  "health", "healthz", "ready", "readiness", "live", "liveness", "ping", "metrics",
]);

/**
 * Is this route an operational endpoint?
 *
 * @param {string} routePath
 */
export function isOpsRoute(routePath) {
  return String(routePath)
    .split("/")
    .filter(Boolean)
    .some(segment => OPS_SEGMENTS.has(segment.toLowerCase()));
}

/**
 * The auth a request should carry: "none" or "bearer".
 *
 * The code decides first. A route that asks for authentication — a guard in
 * Express, a decorator in NestJS — needs a token. A route that says it is
 * open — an explicit @Public() in NestJS — needs none.
 *
 * When the code says nothing, the path decides: an auth endpoint, a public
 * segment and an operational endpoint are open, everything else gets a
 * token. Sending a token to an open route is harmless; leaving it out of a
 * protected route breaks the request.
 *
 * @param {{ fullPath?: string, framework?: string, auth?: { required: boolean | null } }} route
 * @returns {"none" | "bearer"}
 */
export function authDecision(route) {
  const required = route.auth?.required;
  const path = route.fullPath || "";

  if (required === true) return "bearer";
  if (required === false && route.framework === "nestjs") return "none";

  if (isAuthLikeRoute(path)) return "none";
  if (isPublicRoute(path)) return "none";
  if (isOpsRoute(path)) return "none";

  return "bearer";
}
