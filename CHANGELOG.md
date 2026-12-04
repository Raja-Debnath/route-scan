# Changelog

All notable changes to this project are documented here.

The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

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
  (36 routes across 16 fixtures). `npm run benchmark` reproduces it and CI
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
