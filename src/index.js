// src/index.js
// Copyright (c) 2025 Raja Debnath (https://github.com/Raja-Debnath)
// MIT License

export { scanProject, scanProjectReport, scanFiles, findSourceFiles } from "./parsers/express.js";
export { inferFolderName, extractParams } from "./parsers/naming.js";
export { scanNestFiles, extractNestFacts } from "./parsers/nestjs.js";
export { ImportGraph } from "./parsers/import-graph.js";
export { buildMountTree, composePrefixes, joinPath } from "./parsers/mount-tree.js";

export { buildPostmanCollection } from "./builders/postman.js";
export { buildBrunoCollection } from "./builders/bruno.js";
export { buildOpenApiSpec } from "./builders/openapi.js";
export { buildCurlScript, buildHttpieScript } from "./builders/curl.js";
export { listRoutes } from "./builders/list.js";
export { requestNameFor, singular } from "./builders/request-name.js";

export { diffProject } from "./diff/scan-diff.js";
export { diffRouteSets, exactKey, templateKey, skeletonKey, normalizePath } from "./diff/engine.js";
export { classifyChange } from "./diff/classify.js";
export { formatChanges, toJson } from "./diff/format.js";
export { gitSource } from "./sources/git-source.js";
export { dirSource } from "./sources/dir-source.js";

export { inferRequestBodies } from "./schemas/infer.js";
export { inferAuth } from "./parsers/auth.js";

export { parseArgs, resolvePaths, resolveOutputDir, ensureDir, cap, isAuthLikeRoute, FORMATS } from "./utils/helpers.js";
export { CliError } from "./utils/errors.js";
export { VERSION } from "./utils/version.js";
