// test/helpers/compare.js
// Copyright (c) 2025 Raja Debnath (https://github.com/Raja-Debnath)
// MIT License

/**
 * Key for an expected route entry: { method, path }
 */
function expectedKey(route) {
  return `${route.method} ${route.path}`;
}

/**
 * Key for a scanned route: { method, fullPath }
 */
function actualKey(route) {
  return `${route.method} ${route.fullPath}`;
}

/**
 * Compare scanned routes against a fixture's expectations.
 *
 * @param {Array<{ method, fullPath }>} actual
 * @param {{ routes?: Array<{ method, path }>, forbidden?: Array<{ method, path }>, unmounted?: Array<{ method, path }>, unregistered?: Array<{ method, path }> }} expected
 */
export function compareRoutes(actual, expected = {}) {
  const expectedList = expected.routes ?? [];
  const forbiddenList = expected.forbidden ?? [];

  const expectedKeys = expectedList.map(expectedKey);
  const forbiddenKeys = new Set(forbiddenList.map(expectedKey));
  const expectedSet = new Set(expectedKeys);

  const actualKeys = [...new Set(actual.map(actualKey))];

  const tp = [];
  const fp = [];
  const fn = [];

  for (const key of actualKeys) {
    if (forbiddenKeys.has(key)) fp.push(key);
    else if (expectedSet.has(key)) tp.push(key);
    else fp.push(key);
  }

  const actualSet = new Set(actualKeys);
  for (const key of expectedKeys) {
    if (!actualSet.has(key)) fn.push(key);
  }

  const precision = tp.length + fp.length > 0
    ? tp.length / (tp.length + fp.length)
    : (expectedKeys.length > 0 ? 0 : 1);

  const recall = expectedKeys.length > 0
    ? tp.length / expectedKeys.length
    : 1;

  return { tp, fp, fn, precision, recall };
}

/**
 * Round to two decimals for readable reports.
 */
export function pct(value) {
  return Math.round(value * 10000) / 100;
}
