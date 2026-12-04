# route-scan — Product Audit Report

**Repo:** `/home/raja/Desktop/route-scanner` · `@raja-debnath/route-scan` v1.0.0 · MIT · 575 LOC source · one runtime dep (`glob`)
**Date:** 2026-12-04 · **Mode:** read-only audit, no code changed

---

## 1. Verdict

**Go — but not yet. Two weeks of foundation work before a single paid feature is built.**

The idea is sound and the market slot is open. The current implementation is not sellable: on a normal Express layout with mounted routers, the scanner produces **0% correct routes**. A paying customer would get a Postman collection full of wrong URLs on day one, and the whole product dies on first use.

Nothing here is a rewrite-from-zero. The CLI shell, output builders and packaging are fine. The scanner core needs replacing, and the packaging needs to move to public npm.

---

## 2. What the product is today

A zero-config CLI that scans an Express.js project and emits a Postman Collection v2.1 JSON.

| Area | State |
|---|---|
| CLI | `bin/cli.js` — banner, `--list`, `--port`, `--help`, positional path |
| Scanner | `src/parsers/express.js` — pure regex, no AST |
| Output | `src/builders/postman.js` (collection), `src/builders/list.js` (text + "paste into ChatGPT" prompt) |
| Package | `@raja-debnath/route-scan`, single dep `glob@^11`, Node >= 18 |
| Tests / CI / lint | **none** |
| Publish | GitHub Packages only (`.npmrc` pins the scope) — `npx` impossible for a customer |
| Docs | README 196 lines, out of sync with code; no CHANGELOG, CONTRIBUTING, badges, GIF |

---

## 3. Measured findings (I ran the scanner; numbers below are measured, not estimated)

### 3.1 Scanner accuracy

Two corpora, ground truth extracted independently.

**Corpus A — synthetic Express app with mounted routers** (`app.use('/api/users', userRouter)`, ESM + CJS mix, chained `router.route().get().put().delete()`, named-export router):

| Version | Correct | False positives | Missed | Precision | Recall |
|---|---|---|---|---|---|
| `HEAD` (committed) | 10 / 12 | 2 | 2 | **83%** | **83%** |
| Working tree (uncommitted) | **0 / 12** | 10 | 12 | **0%** | **0%** |

**Corpus B — real OSS code**: `expressjs/express` → `examples/` (43 JS files, 37 unique routes).

| Metric | Working tree |
|---|---|
| True positives | 31 |
| False positives | 2 (`GET /:sub`, `GET Referrer`) |
| Missed | 6 (`/api/v1/*`, `/api/v2/*`, `/user/:id{/:op}`, `/api/*`) |
| Precision / recall | **94% / 84%** |

Corpus B is the easy case (flat apps, no nesting). Corpus A is the real-world shape, and there the tool is at zero.

### 3.2 Confirmed defects

**Critical — wrong output (blocks selling):**

1. **Working-tree regression: prefix map keyed by the wrong file.** `src/parsers/express.js:73-76` stores the mount prefix under the *importing* file's relative path instead of the *imported router's* path. Result: every router loses its prefix, and the mounting file's own routes inherit the **last** `app.use` prefix. Measured: `/health` became `/api/orders/health`. The committed version (`HEAD`) did this correctly — the uncommitted "fix" broke it.
2. **False positives from `req.get()` / `res.get()`** — `ROUTE_REGEX` at `src/parsers/express.js:17` matches any `.get('...')`, including `req.get('Referrer')`. Emitted as a real route.
3. **`app.all()` missed entirely** — `all` is not in the method alternation.
4. **Named imports unresolved** — `import { adminRouter } from './admin'` never matches `IMPORT_REGEX` (`src/parsers/express.js:23`); prefix lost.
5. **Inline `require()` in `app.use()` unresolved** — `app.use('/api/v1', require('./controllers/api_v1'))` produces no prefix. This is the single most common Express mounting style.
6. **Bare relative imports unresolved** — `IMPORT_REGEX` requires a `/` in the specifier, so `import user from './user'` never maps.
7. **Router variable name ≠ file name** — `module.exports = apiv1` in `api_v1.js` breaks basename-based mapping.
8. **Nested routers unresolved** — `router.use('/sub', subRouter)` is not followed transitively; only one level.
9. **HEAD dedupe silently drops routes** — `src/parsers/express.js:186` (HEAD) keyed on `method:fullPath`, so two routers with the same method+path collapse into one. Measured on corpus B: 37 unique routes reported as **33** — four routes vanished. The working tree fixed the key but then produced 62 rows containing duplicates.

**High — product-breaking:**

10. **Not on public npm.** `.npmrc` pins `@raja-debnath:` to `npm.pkg.github.com`. A customer cannot `npx route-scan`; every install needs a GitHub PAT (`README.md:17-38`). This kills adoption before accuracy even matters. `route-scan` is confirmed **free** on npm (404); `routescan` and `apiscope` are taken.
11. **Bearer auth on every request, including `/login`.** Collection-level `auth` (`src/builders/postman.js:89-92`) means the login call sends `Authorization: Bearer ` with an empty token. A generated collection that cannot log in is a broken collection.
12. **`--list` output tells the user to paste their routes into ChatGPT** (`src/builders/list.js:40-54`). Your own tool ships users to a competitor/alternative instead of converting.
13. **No tests at all.** Zero. Every one of the nine defects above was findable in ten minutes with three fixture files.

**Medium — polish / packaging:**

14. `parseArgs` (`src/utils/helpers.js:12-37`): `-x` is swallowed as a project path; `--port abc` → `NaN` → `http://localhost:NaN` with no error; `--port=8080` unsupported; unknown `--flags` silently ignored; extra positionals silently dropped.
15. Banner hardcodes `v1.0.0` (`bin/cli.js:73`); no `--version` flag.
16. Output is written **inside the user's repo** (`<project>/route-scanner/`) — pollutes their git tree.
17. Stale `rajadebnath-route-scan-1.0.0.tgz` committed at repo root; package name inside predates the scope rename.
18. README out of sync: `--port` missing from the flags table, per-request `Authorization` claim (`:121`) contradicts collection-level auth, `--port` listed as an unchecked roadmap item (`:184`) though it ships.
19. `package.json` has no `exports` map, no `test`/`lint` scripts; `.npmignore` and `files` overlap inconsistently.
20. No `CHANGELOG`, `CONTRIBUTING`, issue templates, CI workflow, demo GIF, or docs site.

---

## 4. Market data (npm downloads, last month, measured)

| Package | Downloads/mo | Read |
|---|---|---|
| `express` | 878,979,669 | the install base you sell into |
| `swagger-autogen` | 738,138 | free OpenAPI-from-Express competitor — the real one |
| `openapi-diff` | 1,205,109 | **demand for "detect what changed in my API" is real and large** |
| `@useoptic/openapi-utilities` | 678,213 | same category, free |
| `express-to-postman` | **178** | your closest direct competitor — effectively dead |
| `oasdiff` | 119 (npm; popular as a Go binary) | breaking-change detection, spec-based |

Two conclusions:

- **The niche "Express source → Postman collection" is nearly empty** (express-to-postman: 178/mo). Low competition, but also low proven demand for the *generation* half.
- **The demand signal lives in change detection, not generation.** `openapi-diff` at 1.2M/mo and Optic at 678k/mo prove teams pay attention to API drift. They all start from an **OpenAPI spec**. route-scan's real wedge is: *diff the API without anyone writing a spec first* — that is the gap, and it is worth money.

---

## 5. Wedge options (you had not decided — here is the analysis)

| Option | What it is | Verdict |
|---|---|---|
| **A. GitHub Action — PR route diff** | On every PR, comment what routes were added/removed/changed, flag breaking changes, flag new routes with no auth | **Recommended.** Fits your positioning, matches the measured demand in §4, and the diff engine is the asset — it reuses the scanner you must build anyway. Recurring revenue, per-repo pricing fits. Privacy angle (runs in the customer's CI, code never leaves) is a genuine differentiator against hosted AI tools. |
| B. OpenAPI 3.1 export | Spec generation from source | Commodity. `swagger-autogen` is free with 738k/mo. Useful as an *input format* for the diff engine, not as the product. |
| C. Collection update + postman→bruno converter | Rewrite an existing collection; convert between tools | Converts one-off, not recurring. Good as a paid add-on for existing users, weak as the wedge. |

**Recommendation:** A as the wedge, B as a second diff input, C as a later add-on.

**Pricing:** free MIT CLI → paid CI at **$10–19 per repository per month** (your plan). Anchor: Postman Team is $19/user/month and is now limited to one user on the free plan, so teams are cost-sensitive. $15/repo/month for a team of 5–10 engineers is defensible. Sell per-repo, not per-seat — the value is CI runs, and it avoids the "why does my colleague need a license" friction.

**Billing:** **Paddle** or **Lemon Squeezy** (both are merchant-of-record: they handle VAT/sales tax for you — mandatory if you sell globally from India). Use Paddle if you want to also sell a self-hosted runner later; Lemon Squeezy is simpler for a solo dev. Do **not** hand-roll Stripe tax.

---

## 6. Benchmark corpus — explained (you asked)

The benchmark is how you prove accuracy and stop shipping regressions. It works like this: pick 15–20 real Express projects, record the routes each one *should* have, run the scanner, compare.

There are two ways to get those projects into the process:

**Option 1 — commit trimmed copies into the repo.** For each project keep only the route files plus a hand-written `expected.json` listing method + path per route. Tests run offline, deterministically, with zero network, and a reviewer can read exactly what the scanner is expected to find. Cost: repo grows (trimmed copies of 15–20 projects ≈ 2–5 MB, fine), and the corpus rots as upstream repos change — you refresh it deliberately.

**Option 2 — fetch-on-demand script.** A script clones each project at a pinned commit SHA, runs the scanner, compares to `expected.json` stored in the repo. Cost: near-zero repo size, but needs network and CI minutes, and breaks if a repo is deleted or force-pushed.

**Recommendation — hybrid.** Commit the *trimmed route files + `expected.json`* for ~10 projects (small, fast, offline, the ones that break your parser: mounted routers, nested routers, TS, ESM, CJS, monorepo). Keep the full clone-and-compare script for the other ~10 as a nightly job, not a PR gate. This gives you a fast inner loop plus a weekly truth check.

---

## 7. Recommended sequence

**Phase 0 — Unblock (½ day, do before anything else)**
- Revert or repair the prefix-map regression in `src/parsers/express.js:43-81` (HEAD's basename mapping was right; the fix must key on the *imported router's* path).
- Delete the committed `.tgz`; move `.npmrc` scope to the public npm registry; publish `1.0.1`.
- Strip bearer auth from auth-like routes (`/login`, `/register`, `/signup`, `/refresh`, …) — keep it on the rest.
- Guard `--port` (`NaN` → error), add `--version`, fix README, remove the "paste into ChatGPT" block from `--list`.

**Phase 1 — Make it true (1–2 weeks)**
- Replace the regex scanner with **@babel/parser + @babel/traverse** (your choice, and the right one: it parses JS + TS + JSX in one pass, handles ESM and CJS, and gives you the import graph you need for nested-router resolution; tree-sitter would only pay off if Python/Go support lands, ts-morph drags in a full TS project model you don't need).
- Resolve the import graph properly: default imports, named imports, inline `require()`, bare relative specifiers, `module.exports` renames, `router.use()` nested mounts, `app.all()`.
- Only treat a call as a route when the receiver is a known Express app/router instance — kills the `req.get()` false positives.
- Add `node:test` (built-in, zero deps, already in Node 18+) for unit tests + a fixture corpus + an accuracy script that prints precision/recall.

**Phase 2 — Build the paid engine (1–2 weeks)**
- Route diff engine: given two route sets, classify added / removed / changed / breaking (method change, param added, path segment removed, auth removed).
- OpenAPI 3.1 export as a second diff input.

**Phase 3 — Sell (2 weeks)**
- GitHub Action with PR comment; license key validation via a small hosted endpoint (or offline-signed license files if you want zero-trust).
- Paddle/Lemon Squeezy billing; landing page with a 20-second terminal GIF; CHANGELOG, CONTRIBUTING, issue templates, CI workflow; demo video; launch on dev.to / Reddit / HN / Product Hunt **after** Phase 1 accuracy is published.

**Kill criteria — set these now, while you are objective:**
- If accuracy on the corpus is below **95% precision / 90% recall** after the AST rewrite, do not sell; fix or fold the project.
- If 20 interviews with Express teams produce fewer than 3 willing to pay ~$15/repo/mo, do not build the CI product.
- Do not do branding, landing page, or social launch before Phase 1 lands — a landing page that promises accuracy you do not have costs you the launch.

---

## 8. Risks

| Risk | Severity | Mitigation |
|---|---|---|
| Accuracy never reaches publishable quality (dynamic/programmatic route registration is genuinely undecidable) | High | Publish the measured number honestly; scope to static Express patterns; list unsupported patterns in the docs |
| Postman ships a first-party equivalent of the PR diff | Medium | Ship the source-based diff first; differentiate on privacy (runs in customer CI) |
| Audience too small — Express-only | Medium | Keep the parser architecture language-agnostic; add Fastify/Python only if the paid engine proves the willingness to pay |
| Solo-dev support burden | Medium | Price per repo, not per seat; document supported patterns to cap support |
| Nobody installs from GitHub Packages | High (today) | Phase 0 fixes this |

---

## 9. Files to change (Phase 0 + Phase 1 only)

- `src/parsers/express.js` — replace regex scanner with AST traversal + import-graph resolution; keep `scanProject()`'s public signature
- `src/parsers/imports.js` *(new)* — import/require graph, router export mapping, mount resolution
- `src/parsers/router.js` *(new)* — AST route extraction (method, path, receiver identity)
- `src/utils/helpers.js` — robust flag parsing, `--version`, `--port` validation
- `src/builders/postman.js` — auth scoping per route, name disambiguation
- `src/builders/list.js` — drop the "paste into AI" block
- `bin/cli.js` — version from `package.json`, error handling
- `test/` *(new)* — `node:test` unit tests + fixtures + `expected.json` corpus
- `scripts/benchmark.mjs` *(new)* — corpus clone + accuracy report
- `package.json` — `exports` map, `test`/`lint` scripts, `files` cleanup
- `README.md`, `CHANGELOG.md` *(new)*, `CONTRIBUTING.md` *(new)*, `.github/` *(new)*

---

## 10. Bottom line

Keep the project. The niche is empty and the demand for API-change detection is large and already monetized by other tools — but only for spec-first teams. Your unique position is **spec-free change detection**. The current scanner cannot deliver it: 0% accuracy on the layout most Express apps use. Two weeks of parser work plus a public-npm release converts this from a demo into something sellable; everything in §7 Phase 2+ is only worth doing after that.
