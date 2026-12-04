// src/diff/git.js
// Copyright (c) 2025 Raja Debnath (https://github.com/Raja-Debnath)
// MIT License

import { execFileSync } from "node:child_process";

/**
 * Run a git command. Arguments are passed as an array — never as a shell
 * string — so nothing in a path or ref can be interpreted by a shell.
 *
 * @param {string[]} args
 * @param {string} cwd
 * @returns {{ ok: boolean, stdout: string, stderr: string }}
 */
export function git(args, cwd) {
  try {
    const stdout = execFileSync("git", args, {
      cwd,
      encoding: "utf-8",
      maxBuffer: 64 * 1024 * 1024,
      stdio: ["ignore", "pipe", "pipe"],
    });
    return { ok: true, stdout, stderr: "" };
  } catch (err) {
    return {
      ok: false,
      stdout: err.stdout?.toString() ?? "",
      stderr: err.stderr?.toString() ?? err.message,
    };
  }
}

/**
 * Is this directory a git repository?
 */
export function isRepo(cwd) {
  const result = git(["rev-parse", "--is-inside-work-tree"], cwd);
  return result.ok && result.stdout.trim() === "true";
}

/**
 * Resolve a ref to a commit sha. Returns null when the ref does not exist.
 */
export function resolveRef(ref, cwd) {
  const result = git(["rev-parse", "--verify", "--quiet", `${ref}^{commit}`], cwd);
  if (!result.ok) return null;
  const sha = result.stdout.trim();
  return sha || null;
}

/**
 * The branch a diff should compare against: main, master, or their remotes.
 */
export function defaultBase(cwd) {
  const candidates = ["main", "master", "origin/main", "origin/master"];
  for (const candidate of candidates) {
    if (resolveRef(candidate, cwd)) return candidate;
  }
  return null;
}

/**
 * Merge base of two refs.
 */
export function mergeBase(a, b, cwd) {
  const result = git(["merge-base", a, b], cwd);
  if (!result.ok) return null;
  const sha = result.stdout.trim();
  return sha || null;
}

/**
 * Every file in a ref, as repo-relative paths.
 */
export function listFiles(ref, cwd) {
  const result = git(["ls-tree", "-r", "--name-only", ref], cwd);
  if (!result.ok) return [];
  return result.stdout.split("\n").map(l => l.trim()).filter(Boolean);
}

/**
 * Contents of one file at a ref.
 */
export function showFile(ref, filePath, cwd) {
  const result = git(["show", `${ref}:${filePath}`], cwd);
  if (!result.ok) return null;
  return result.stdout;
}

/**
 * Contents of many files at a ref, in one git call.
 *
 * Uses `git cat-file --batch`, which answers one request per line with the
 * object header followed by the raw content.
 *
 * @param {string} ref
 * @param {string[]} paths - repo-relative paths
 * @param {string} cwd
 * @returns {Map<string, string>} path → content
 */
export function showFiles(ref, paths, cwd) {
  const out = new Map();
  if (!paths.length) return out;

  const input = paths.map(p => `${ref}:${p}`).join("\n") + "\n";

  let stdout;
  try {
    stdout = execFileSync("git", ["cat-file", "--batch"], {
      cwd,
      input,
      encoding: null,
      maxBuffer: 256 * 1024 * 1024,
      stdio: ["pipe", "pipe", "pipe"],
    });
  } catch {
    return out;
  }

  const buffer = Buffer.isBuffer(stdout) ? stdout : Buffer.from(stdout);
  let offset = 0;

  for (const path of paths) {
    const newline = buffer.indexOf(0x0a, offset);
    if (newline === -1) break;

    const header = buffer.toString("utf-8", offset, newline);
    offset = newline + 1;

    const parts = header.split(" ");
    const size = Number(parts[parts.length - 1]);
    if (!Number.isFinite(size)) break;

    const content = buffer.toString("utf-8", offset, offset + size);
    offset += size + 1; // content + trailing newline

    out.set(path, content);
  }

  return out;
}
