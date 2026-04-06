// src/builders/postman.js
// Copyright (c) 2025 Raja Debnath (https://github.com/Raja-Debnath)
// MIT License

import { cap } from "../utils/helpers.js";

// ── Request naming ────────────────────────────────────────────────────────────

const AUTH_ACTIONS = /^(register|login|logout|refresh|verify|signup|signin|signout|forgot|reset)$/i;

function toRequestName(method, routePath) {
  const segments = routePath
    .replace(/^\/+/, "")
    .split("/")
    .filter(s => s && s !== "api" && s !== "v1" && s !== "v2" && s !== "v3");

  const statics  = segments.filter(s => !s.startsWith(":"));
  const params   = segments.filter(s => s.startsWith(":")).map(s => s.slice(1));
  const resource = cap(statics[statics.length - 1] || "");
  const parent   = cap(statics[statics.length - 2] || "");
  const paramName = params.length ? cap(params[params.length - 1]) : "";
  const hasParam  = params.length > 0;
  const isNested  = statics.length >= 2;

  switch (method) {
    case "GET":
      if (hasParam && isNested) return `Get ${parent} ${resource}`;
      if (hasParam)             return `Get ${resource} By ${paramName}`;
      if (isNested)             return `Get ${parent} ${resource}`;
      return `Get All ${resource}`;

    case "POST":
      if (AUTH_ACTIONS.test(statics[statics.length - 1]))
        return cap(statics[statics.length - 1]);
      return `Create ${hasParam && isNested ? parent + " " : ""}${resource}`;

    case "PUT":
      return `Update ${resource}${hasParam ? " By " + paramName : ""}`;

    case "PATCH":
      if (isNested) return `Update ${parent} ${resource}`;
      return `Patch ${resource}${hasParam ? " By " + paramName : ""}`;

    case "DELETE":
      return `Delete ${resource}${hasParam ? " By " + paramName : ""}`;

    default:
      return `${cap(method)} ${resource}`;
  }
}

// ── URL builder ───────────────────────────────────────────────────────────────

function buildPostmanUrl(routePath) {
  const segments     = routePath.replace(/^\/+/, "").split("/").filter(Boolean);
  const pathSegments = segments.map(s => s.startsWith(":") ? `{{${s.slice(1)}}}` : s);
  return {
    raw:  `{{baseUrl}}${routePath.replace(/:([a-zA-Z_]+)/g, "{{$1}}")}`,
    host: ["{{baseUrl}}"],
    path: pathSegments,
  };
}

// ── Collection builder ────────────────────────────────────────────────────────

/**
 * Build a Postman Collection v2.1 JSON object from scanned routes.
 * @param {string} projectName
 * @param {Array<{ method, fullPath, folder }>} routes
 * @returns {object} Postman collection
 */
export function buildPostmanCollection(projectName, routes) {
  // Collect all unique path params across all routes
  const allParams = [
    ...new Set(
      routes.flatMap(r =>
        (r.fullPath.match(/:([a-zA-Z_]+)/g) || []).map(p => p.slice(1))
      )
    ),
  ];

  const variables = [
    { key: "baseUrl", value: "http://localhost:3000", type: "string" },
    { key: "token",   value: "",                      type: "string" },
    ...allParams.map(p => ({ key: p, value: "", type: "string" })),
  ];

  const authHeader = [{ key: "Authorization", value: "Bearer {{token}}", type: "text" }];

  // Group routes by folder
  const byFolder = {};
  for (const r of routes) {
    if (!byFolder[r.folder]) byFolder[r.folder] = [];
    byFolder[r.folder].push(r);
  }

  const item = Object.entries(byFolder).map(([folderName, folderRoutes]) => ({
    name: folderName,
    item: folderRoutes.map(r => ({
      name:    toRequestName(r.method, r.fullPath),
      request: {
        method: r.method,
        header: authHeader,
        url:    buildPostmanUrl(r.fullPath),
      },
      response: [],
    })),
  }));

  return {
    info: {
      name:   projectName,
      schema: "https://schema.getpostman.com/json/collection/v2.1.0/collection.json",
    },
    variable: variables,
    item,
  };
}
