# Changelog

All notable changes to this project are documented here.

The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

### Added

- The query params and the headers of a route are read from the code. A
  NestJS handler names them — `@Query('locale')`, `@Headers('idempotency-key')`
  — and an Express handler reads them off the request. All four output
  formats carry them: Bruno writes a `params:query` and a `headers` block,
  Postman writes the query and the header, OpenAPI declares them as
  parameters, and the curl and httpie scripts pass them on the url and as
  a header.
- The Bruno collection carries a `bruno.json`, so Bruno opens the folder as a
  collection. Without it, the folder is not importable.
- Path params of a Bruno request are declared in a `params:path` block and the
  url uses Bruno's `:name` placeholders, so they show up as editable params.
- Every Bruno request carries a `docs` block with the route and the file and
  line it came from.
- Every generated `.bru` file is checked against Bruno's own language parser
  in the test suite, so an unopenable collection fails the build.
- `--no-color` prints the output without the symbols.

### Fixed

- The Bruno files were written in a form Bruno cannot read. The request block
  held the payload and the credentials inline (`body: json { … }`,
  `auth: bearer { … }`); Bruno expects a single-line flag there and the
  payload and the credentials in their own `body:json` and `auth:bearer`
  blocks. The collection file also carried a `request` block, which is not a
  block Bruno knows. Bruno showed a red marker on every file.
- The auth of a request now follows the code before the path. A NestJS route
  that asks for authentication — `@RequireAuthentication`, `@RequireRoles`,
  `@UseGuards(…)` — gets a token even when its path says otherwise, and an
  explicit `@Public()` gets none. A route under a `public` segment or on an
  operational path — `/health`, `/ready`, `/metrics` — is treated as open.
  Every builder reads the same decision now, so the Postman collection, the
  OpenAPI spec and the scripts agree with Bruno.
- `--no-bodies` was ignored by `route-scan diff`.
- The `--json` output did not carry the query params and the headers.

Defects found by an adversarial corpus of hand-written edge-case APIs
(74 cases across Express, TypeScript and NestJS). All are now covered by
regression fixtures.

- Express method names are matched case-insensitively, so `app.GET(...)` is
  recognised as a route.
- Computed member access is followed: `app["get"]("/x", h)` is a route.
- `const express = require("express").default` is recognised as the library.
- `import express = require("express")` (TypeScript import-equals) is
  recognised.
- Generic type arguments no longer hide the call: `express.Router<Params>()`
  and `app.get<Params>("/x", h)` are routes.
- `as` and `satisfies` expressions on an instance are unwrapped.
- An instance held on an object literal is followed: `const ctx = { app:
  express() }; ctx.app.get("/x", h)`.
- NestJS decorators imported under an alias (`import { Controller as Ctrl }`)
  are resolved to the decorator they name.
- NestJS decorators used through a namespace import (`@common.Get()`) are
  resolved.
- `@Controller({ path: "users" })` — the object form — is read.
- A NestJS controller that no `@Module` registers is reported, flagged
  `unregistered: true`, because it may be registered at runtime.
- `@Module({ controllers })` — the shorthand property — resolves the array
  from the file's own top-level variable.
- A NestJS controller inherits the route methods of its base class.
- `app.setGlobalPrefix("api", { exclude: ["health"] })` keeps the excluded
  paths off the prefix.
- A route path or mount prefix that is a string constant is resolved, in the
  same file or imported from another one.
- NestJS URI versioning is applied: `app.enableVersioning({ type:
  VersioningType.URI, defaultVersion: "1" })` puts `/v1` in front of every
  path, and `@Version("2")` overrides it for one method.
- `--include-optional`, `--no-bodies` and `--no-color` were parsed but never
  read. They now reach the scanner.
- A route path or mount prefix built from a constant, an object member, an
  enum, or a template literal of them is resolved:
  `` router.get(`${ApiPath.Users}/list`, h) ``.
- An `export enum` is now part of the export table, so its members resolve.
- A bare specifier that names a **workspace package** (`twenty-shared/types`)
  or a **tsconfig path alias** (`src/engine/foo`) is followed. Third-party
  packages are still never followed.
- `export * as ns from "./x"` no longer crashes the scanner.
- A JavaScript file with Flow type annotations is parsed, instead of being
  skipped.
- A file with a pathologically deep expression no longer kills the scan — it
  is recorded as a parse error and skipped.
- The parse cache is bounded, so scanning a large project no longer runs out
  of memory.
- The scan parses every file once. The Express facts and the NestJS facts
  come out of the same parse.
- A NestJS decorator that comes **before** `@Controller` no longer hides the
  controller — the decorator is matched by name, not by position.
- A controller with several paths — `@Controller(["/v1/users", "/v2/users"])` —
  is reported under each of them.
- A dynamic module — `forRoot()` returning `{ module, controllers }` — is read.
- A controller list built by a function — `controllers: [...getControllers()]` —
  is resolved.
- A constant built from other values — `const P = `${ApiPath.X}/y`` — is
  resolved, and an exported constant is read like a local one.
- The **global prefix** and the **version** are read when they come from a
  constant: `app.setGlobalPrefix(API_PREFIX)` and
  `enableVersioning({ defaultVersion: API_VERSION })`.
- The **excluded paths** of a global prefix are read from a list of objects:
  `{ exclude: [...UNPREFIXED_ROUTES] }`.
- The URL is built the way NestJS builds it: prefix, then version, then the
  controller path — `/api/v1/users`.
- `VERSION_NEUTRAL` is understood: the route is served without a version.
- A file whose name carries a hyphen and a long suffix — `payment-service.js`,
  `ns-routes.js` — is no longer skipped as a build artefact. Only a hash-like
  suffix (long, mixed case, with a digit) is skipped now.
- A mount target that is a member of an imported namespace is followed:
  `app.use("/a", ns.default)`.
- The **auth a NestJS route asks for** is read from its decorators —
  `@RequireAuthentication`, `@RequirePermissions`, `@RequireRoles`,
  `@Public`, `@UseGuards(JwtAuthGuard)`. A route with no such decorator is
  reported as unknown, not as public.

### Changed

The scanner no longer reports a route at a **guessed** path. Three rules
apply, and they match what NestJS itself does:

- A mount prefix the scanner cannot read (`process.env.API_PREFIX`,
  `` `/api/${v}` ``) no longer produces a route at the root path. The route is
  skipped with the reason `dynamic-prefix`.
- A router that no `app.use()` reaches is reported again, flagged
  `unmounted: true`, because the route exists even when the mount point
  cannot be traced. `--no-orphans` skips them. A router in a file nothing
  imports is still reported — it may be the application itself.
- A NestJS controller whose path cannot be read is skipped instead of being
  reported at `/`.

## [1.4.0]

### Added

- `route-scan diff` — local change detection between two points in git history.
  - Merge-base aware by default, so commits that landed on the base branch are not reported.
  - Reports added, removed and changed routes, with breaking changes called out.
  - `--json` for machine use, `--fail-on-breaking` exits `3`.
  - Reads git refs without a checkout: nothing is written to the repository.
- Request bodies inferred from your own code — Zod, Joi, TypeScript DTOs and JSON Schema literals.
  - Every route carries a confidence marker: `high`, `medium`, `low` or `none`.
  - Unresolved schemas emit **no** body. Nothing is invented.
  - `--no-bodies` skips inference; `--include-optional` includes optional fields.
- NestJS support — `@Controller` base paths, method decorators, `setGlobalPrefix`, and `@Module({ controllers })` resolution.
- Output formats: Bruno (`.bru` files), OpenAPI 3.1, curl and httpie scripts.
- `--json` prints a machine-readable route list without writing any files.

### Changed

- The scanner was rebuilt on the Babel AST. It now follows the import graph
  (default, named, renamed and inline `require()` imports, re-export chains),
  composes full paths through the mount tree, and only counts calls on real
  `express()` / `express.Router()` instances as route registrations.
- Measured accuracy on the fixture suite: **100% precision, 100% recall**
  (53 routes across 19 fixtures). `npm run benchmark` reproduces it and CI
  fails below 0.95 precision / 0.90 recall.

### Fixed

- Mounted routers no longer lose their prefix, and a router mounted at two
  prefixes produces one route per mount point.
- Bearer auth is scoped to protected routes. `/login` and `/register` no longer
  send an empty `Authorization` header.
- Removed the "paste this into ChatGPT" block from the route list output.

## [1.0.1]

### Added

- Public npm publish setup: `publishConfig`, `exports` map, `files`, `engines`.
- Robust flag parsing through `node:util` `parseArgs` — unknown flags exit `2`.
- `--version`, `--out`, `--format`, `--json`, `--quiet`, `--verbose`.
- Output goes to `./route-scan-output/` by default, never inside the scanned project.

### Removed

- The GitHub Packages scope pin that required a PAT to install.

## [1.0.0]

- First release: regex-based route scanner with a Postman collection builder.
