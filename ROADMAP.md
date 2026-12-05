# route-scan — Roadmap

**Scope: Express + NestJS · 4 output formats · fully offline · zero server.**

Framing: this is a **portfolio project that pays for itself**. Two goals, in order — (1) a tool I use every time I touch an API, (2) a small passive income line. Everything that does not serve goal 1 gets cut, no matter how good it looks on a roadmap.

Full technical plan: `plan/audit-report.md` and `~/.claude/plans/lets-decide-the-pricing-parallel-hummingbird.md`.

---

## Principles

1. **Accuracy before features.** A wrong route is worse than a missing one. The published precision/recall number is the product's marketing.
2. **Everything local, offline, free.** No account, no network, no telemetry, no server — ever. Code never leaves the machine because there is nowhere for it to go.
3. **One format at a time.** Each output ships and is stable before the next starts.
4. **No fabricated data.** If a request body cannot be resolved from the code, emit nothing. A wrong body is a bug; a missing body is honest.
5. **Paid = licence for local depth.** Nothing that needs a server. If a feature needs one, find the local-only version or cut it.
6. **Maintenance budget: ≤ 2 hours/month** after launch. Every feature must earn its upkeep.

---

## Product surface (final)

**Frameworks:** Express (JS + TS) · NestJS (JS + TS)

**Output formats (4):**

| # | Format | Output |
|---|---|---|
| 1 | **Postman** | Collection v2.1 JSON — `<name>.postman_collection.json` |
| 2 | **Bruno** | `.bru` files per request + `environments/local.bru` — `<out>/bruno/` |
| 3 | **OpenAPI 3.1** | Spec JSON — `<name>.openapi.json` |
| 4 | **curl / httpie** | Runnable shell scripts — `<name>.curl.sh`, `<name>.httpie.sh` |

**Free tier (MIT, forever):** route discovery, all 4 formats, request bodies inferred from own code, local git diff, local CI gate.

**Paid tier (no server):** licence key, offline-verified, for local depth — spec drift check, contract test generation, response schema inference, more frameworks, monorepo scan, commercial licence terms. Prices decided at P0.

---

## Milestones

**Status: M0–M5 shipped · current version `v1.4.0` · next up M6 (reach) and M7 (launch).**

| Milestone | Version | Status | Gate result |
|---|---|---|---|
| M0 — Unblock | 1.0.1 | ✅ done | mounted-router fixture 100% · no `Authorization` on `/login` · no AI-tool text in `--list` · output never written into the scanned repo |
| M1 — Accuracy engine | 1.1.0 | ✅ done | **85/85 routes, 100% precision, 100% recall across 32 fixtures** · deterministic across runs |
| M2 — NestJS | 1.2.0 | ✅ done | `nestjs-basic` fixture at 1.00/1.00 · global prefix applied · module `controllers` resolved |
| M3 — Request bodies | 1.4.0 | ✅ done | Zod, Joi, TypeScript DTO and JSON Schema bodies inferred · zero fabricated bodies · optional fields omitted by default |
| M4 — Local diff | 1.4.0 | ✅ done | added / removed / changed + every breaking rule detected on a temp repo · merge-base correct · working tree untouched · no checkout, no network |
| M5 — Formats 2–4 | 1.3.0 | ✅ done | Bruno, OpenAPI 3.1, curl and httpie all emit · `bash -n` clean · no invented response schemas |
| M5.1 — Format fidelity | 1.4.1 | ✅ done | every `.bru` file parses with Bruno's own parser · the four formats carry the same params — path, query, headers, body · one auth decision in every builder |
| M6 — Reach | 1.4.0 | 🟡 in progress | CI workflow, `docs/`, `CHANGELOG.md` done · demo GIF and README accuracy check still open |
| M7 — Launch | — | ⏳ planned | — |

### M0 — Unblock · `v1.0.1` ✅

Stop shipping wrong output. Make `npx` work. Fix the CLI surface.

| # | Work | Files |
|---|---|---|
| 0.1 | Fix mount-prefix resolution (mounted routers currently lose their prefix) | `src/parsers/express.js` |
| 0.2 | Public npm: drop the GitHub Packages scope pin, remove the committed `.tgz`, add `publishConfig`, `exports`, scripts, keywords | `package.json`, `.npmrc`, `.gitignore` |
| 0.3 | Scope bearer auth to protected routes only — `/login`, `/register`, `/refresh` must not send an empty `Authorization` | `src/builders/postman.js` |
| 0.4 | Delete the "paste this into ChatGPT" block — the tool is the AI-free path | `src/builders/list.js` |
| 0.5 | Robust flags: unknown flag → exit 2, `--port` validation, `--port=8080`, `--out`, `--format`, `--version`, `--json`, `--quiet`, `--verbose` | `src/utils/helpers.js`, `src/utils/errors.js` |
| 0.6 | Output to cwd by default (`--out` to override); never write inside the scanned repo. Version from `package.json`. No stdout side effects from the library | `bin/cli.js`, `src/utils/version.js` |
| 0.7 | README rewritten against real behaviour | `README.md` |

**Gate:** mounted-router fixture 100% precision · `/login` has no `Authorization` header · `--list` mentions no external AI tool · `npx` runs with no GitHub token · running inside a project creates no files in that project.

> M0.1 is likely absorbed into M1. If the AST rewrite lands first, no throwaway regex-graph code is written.

---

### M1 — Accuracy engine · `v1.1.0` ✅ · **the critical path**

The scanner becomes trustworthy. Everything else is built on this.

**Work**
- Replace the regex scanner with `@babel/parser` + `@babel/traverse` (JS + TS in one pass).
- Real import graph: default imports, named imports, inline `require()`, bare relative specifiers, `module.exports` renames, transitive nested `router.use()`.
- Receiver-identity check — only real `express()` / `express.Router()` instances count as route registrars. Kills `req.get('Referrer')`, `res.get('X-Foo')`, `axios.get('/x')` false positives.
- `app.all()` support.
- Mount composition: full path from root to leaf, one route per mount point.
- `node:test` suite + offline fixture corpus with `expected.json` per fixture + `scripts/benchmark.mjs` printing precision/recall.

**Gate:** aggregate **precision ≥ 0.95, recall ≥ 0.90** · seven defect-class fixtures at 1.00/1.00 · false-positive fixture at precision 1.00 · TypeScript fixture with zero parse errors · two runs byte-identical · 500-file project scans in under 5s · CI green on Node 18/20/22.

**This is the release that gets launched.** The accuracy number is the marketing.

---

### M2 — NestJS support · `v1.2.0` ✅

Same engine, second grammar.

**Work**
- Parse `@Controller('path')` decorators → controller class + base path.
- Parse `@Get('id')`, `@Post()`, `@Put(':id')`, `@Delete()`, `@Patch()`, `@All()` method decorators → route + path.
- Parse `@Module({ imports: [...] })` + `app.use`/Nest bootstrap prefix (`NestFactory.create(AppModule)` + `app.setGlobalPrefix('api')`).
- Resolve controller providers from module `controllers: []` arrays.
- Combine: global prefix + controller path + method path.

**Gate:** NestJS fixture at 1.00/1.00 · decorator variants covered (no-arg, path, path + status code) · global prefix applied · module `controllers` array resolved · NestJS + Express mixed in one repo handled.

---

### M3 — Request bodies from their own code · `v1.4.0` ✅

The collection you get can actually be called. Bodies derived from Zod / Joi / TypeScript interfaces / JSON Schema — statically, offline.

**Work**
- `src/schemas/` — schema resolution (handler inspection → local schema → import graph → TS type annotation → JSON Schema literal).
- Sample values driven by the schema AST, constraints honoured (`z.string().min(2)` → `"ab"`, enum → first value, `.default()` → default, optional → omitted).
- Query params from `req.query` usage; path params stay `{{id}}` — no fake values.
- Confidence marker per route: `high` / `medium` / `low` / `none`. Unresolved → **no body emitted at all**.

**Gate:** ≥ 90% of routes with a resolvable schema get a `high`-confidence body · zero fabricated bodies · snapshot tests for one Zod and one Joi fixture.

---

### M4 — Local change detection · `v1.4.0` ✅

The recurring hook. Run it on a branch, see what changed in the API.

**Work**
- `src/sources/` — the scanner reads a virtual filesystem, so the same scanner runs against a git ref with no checkout and no writes into the repo.
- `route-scan diff` — merge-base aware (`merge-base(main, HEAD)` vs `HEAD`), git plumbing via `execFile`, zero network.
- Classification: added / removed / changed, with breaking rules for param renames, param count changes, method changes, new required body fields, body type changes, optional→required, new required query params, auth added.
- Auth inference is a documented heuristic; unknown is never reported as breaking.
- `--json` output for machine use; exit 3 on breaking changes only with `--fail-on-breaking`.

**Gate:** integration test on a temp git repo detects every change type and breaking rule · merge-base correct when the base branch advances · repo working tree clean after a run.

---

### M5 — Output formats 2, 3, 4 · `v1.3.0` ✅

Cover developers who do not use Postman.

| Format | Work | Gate |
|---|---|---|
| **Bruno** | `.bru` per request in resource folders + `environments/local.bru`; `auth: bearer` on protected routes, `auth: none` on auth routes; `body: json` only when resolved | Every file has `meta` + one method block; env vars match URLs; opens in the Bruno app |
| **OpenAPI 3.1** | Spec export; `requestBody` from M3 schemas; `components.schemas`; `security` per route; **no invented response schemas** | Validates against the vendored 3.1 schema in CI; every route once |
| **curl / httpie** | Runnable scripts; `BASE_URL`/`TOKEN` env defaults; body only when resolved | `bash -n` clean; every URL resolves against a local mock |

---

### M5.1 — Format fidelity · `v1.4.1` ✅

The four formats carry the same routes, the same parameters and the same auth.

- The Bruno collection is written in Bruno's own grammar: the request block
  holds only the url, the body type and the auth type; the payload, the
  credentials and the parameters live in their own blocks. Every generated
  file is parsed with Bruno's language parser in the test suite.
- The query params and the headers of a route are read from the code —
  `@Query('…')` and `@Headers('…')` in NestJS, `req.query.…` in Express — and
  reach all four formats.
- One auth decision for every builder: the code first, the path second.
- The OpenAPI spec declares its query and header parameters; the curl and
  httpie scripts pass them on the url and as a header.

**Gate:** every `.bru` file parses with Bruno's parser · the four formats
carry the same parameters · the auth of a route is the same in all of them.

---

### M6 — Reach · `v1.4.0` 🟡

Everything needed to be adopted and to stay adopted.

- CI workflow (Node 18/20/22) running tests + benchmark; benchmark fails the build below thresholds.
- Publish workflow on tag, npm provenance.
- `CHANGELOG.md`, `CONTRIBUTING.md`, `SECURITY.md`, issue templates.
- `docs/` — quickstart, CLI reference, **supported patterns**, **known failures**.
- Demo GIF + README with the measured accuracy number (CI fails if the README number drifts from the benchmark).
- **Attribution footer in every generated artifact** — the distribution loop.

---

### M7 — Launch & distribution · ongoing

**Goal:** be found. This is 90% of the outcome.

**Pre-launch**
- Publish the accuracy benchmark as a public page. Permanent, citable, hard to copy.
- 20-second demo GIF: one command → collection appears.
- README first line: `npx @raja-debnath/route-scan`.
- npm keywords, funding, homepage, provenance. Sponsors set up with tiers.

**Launch week**
- Day 1: dev.to deep-dive on the AST/import-graph work.
- Day 2: Show HN (US morning, no Monday, founder in-thread all day).
- Day 3: Product Hunt + personal network + relevant Reddit/Discord posts.
- Day 4–7: awesome-list PRs, directory submissions, public Postman workspace.

**After**
- One technical post every 6–8 weeks. Two short posts per month. Help in Express/NestJS communities.
- Track conversions by source. Double down on the one that works.

**Metrics:** npm downloads/mo (leading indicator) · npm page views · stars · sponsor MRR · licences · issues filed by others.

**Decision rule:** downloads under 1,000/mo at month 12 → the problem is marketing, not the product. Fix the distribution; do not build features.

---

## Dependency graph

```
M0 (publish + CLI)
 └── M1 (AST scanner + accuracy)        ← critical path
      ├── M2 (NestJS) ──┐
      ├── M3 (bodies) ──┼── M5 (Bruno, OpenAPI, curl) ── M6 (reach)
      └── M4 (diff)  ──┘
                                    └── M7 (launch + distribution)
```

M2, M3, M4 can run in parallel once M1 lands. M5's OpenAPI and curl formats depend on M3's schemas. M7 depends on M1's accuracy number.

---

## Paid tier (no server)

Reuses the M1/M3/M4 engines. Never forks them. Pricing decided at P0 from interviews, not before.

**SKUs**

| SKU | Price | Contents | Infra |
|---|---|---|---|
| Community | MIT, free | Everything local, forever | none |
| Pro licence | $39–59 one-time | Local depth: spec drift, contract tests, response schemas, monorepo, all formats | none |
| Business licence | $149–249/yr | Company use, invoice, commercial terms, best-effort support, priority patches | none |
| Supporter | $1–5/mo (Sponsors) | Credits, priority issues, early access | none |
| Services | day rate | Custom framework support, custom rules | your hours |

**Licensing mechanism:** signed token `rs1.<payload>.<ed25519 signature>`, public key embedded in the CLI, private key offline. Verified locally with `node:crypto`. **No activation server** — there is no server to ask who the customer is. No revocation (accept it).

**Paid feature order** (build when users ask, not before):
1. **Spec drift check** — compare scanned routes against a committed `openapi.yaml`. Best paid feature: teams pay for governance, and this is the governance-only version that needs no server.
2. **Contract test generation** — Vitest/Supertest files from routes + Zod schemas.
3. **Response schema inference** from Zod output types.
4. **More frameworks** (Fastify, Python) once the base is proven.
5. **Monorepo / multi-package scan.**
6. **Static API inventory** — HTML report committed to a docs branch. Not a live dashboard.

**Never built (need a server, and the model is proven wrong):** hosted PR comments, live dashboard, SSO, audit log, hosted registry. Optic ran exactly that business and was archived in January 2026.

**Payment:** Lemon Squeezy or Paddle (merchant of record, handles VAT). GitHub Sponsors for the $1–5/mo tier — no per-transaction fee, so a $1 charge survives.

**Kill criterion:** fewer than 3 of 20 interviewed teams commit to a pilot → do not build the paid tier at all. Ship the best open-source route scanner and treat it as a portfolio project.

---

## Explicitly not building

Hosted service · accounts · dashboard · SSO · audit log · licence revocation · telemetry · LLM-generated values · network access in the CLI · response-schema inference in the **free** tier · config file & plugin system · monorepo in the **free** tier · preserving manual edits to regenerated files.

---

## Kill criteria

- Accuracy below **0.95 precision / 0.90 recall** after M1 → fix or fold. Do not launch on a lower number.
- M2/M3/M4 cannot reach a quality a user would trust without reading the code → cut rather than ship misleading output.
- No adoption signal after M6 → stop investing in the free tier; decide whether to sell the scanner as-is for CI use.
- Feature adds more than ~15 minutes/month of upkeep → do not add it.
