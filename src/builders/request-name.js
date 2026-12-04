// src/builders/request-name.js
// Copyright (c) 2025 Raja Debnath (https://github.com/Raja-Debnath)
// MIT License

import { cap, isAuthLikeRoute } from "../utils/helpers.js";

/**
 * Conservative singularisation, so POST /users reads "Create User".
 * Words ending in "us" or "ss" are left alone ("status", "address").
 */
export function singular(word) {
  if (!word) return word;
  if (/ies$/i.test(word)) return word.replace(/ies$/i, "y");
  if (/(sses|shes|ches|xes|zes)$/i.test(word)) return word.replace(/es$/i, "");
  if (/[^s]s$/i.test(word) && !/(us|ss|is)$/i.test(word)) return word.replace(/s$/i, "");
  return word;
}

/**
 * Human-readable request name for a route.
 *
 *   GET    /api/users      → "Get All Users"
 *   GET    /api/users/:id  → "Get Users By Id"
 *   POST   /api/users      → "Create User"
 *   POST   /api/v1/login   → "Login"
 *   PUT    /api/users/:id  → "Update User By Id"
 *   DELETE /api/users/:id  → "Delete User By Id"
 *
 * @param {string} method
 * @param {string} routePath
 */
export function requestNameFor(method, routePath) {
  const segments = routePath
    .replace(/^\/+/, "")
    .split("/")
    .filter(s => s && s !== "api" && s !== "v1" && s !== "v2" && s !== "v3");

  const statics   = segments.filter(s => !s.startsWith(":"));
  const params    = segments.filter(s => s.startsWith(":")).map(s => s.slice(1));
  const resource  = cap(statics[statics.length - 1] || "");
  const one       = cap(singular(statics[statics.length - 1] || ""));
  const parent    = cap(statics[statics.length - 2] || "");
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
      if (isAuthLikeRoute(routePath)) return cap(statics[statics.length - 1] || "Create");
      return `Create ${hasParam && isNested ? parent + " " : ""}${one}`;

    case "PUT":
      return `Update ${one}${hasParam ? " By " + paramName : ""}`;

    case "PATCH":
      if (isNested) return `Update ${parent} ${one}`;
      return `Patch ${one}${hasParam ? " By " + paramName : ""}`;

    case "DELETE":
      return `Delete ${one}${hasParam ? " By " + paramName : ""}`;

    default:
      return `${cap(method)} ${resource}`;
  }
}
