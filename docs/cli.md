# CLI reference

```
route-scan [path] [options]
route-scan diff [path] [options]
```

`path` defaults to the current directory.

## Scan options

| Flag | Type | Default | Meaning |
|---|---|---|---|
| `-f, --format <fmt>` | string | `postman` | `postman`, `list`, `bruno`, `openapi`, `curl`, `httpie` |
| `-l, --list` | flag | — | shorthand for `--format list` |
| `-o, --out <dir>` | string | `./route-scan-output` | output directory |
| `-p, --port <n>` | number | `3000` | port used to build `{{baseUrl}}` |
| `--base-url <url>` | string | — | full base URL, overrides `--port` |
| `--json` | flag | — | machine-readable route list on stdout, writes no files |
| `--no-bodies` | flag | — | skip request-body inference |
| `--include-optional` | flag | — | include optional fields in generated bodies |
| `--no-orphans` | flag | off | skip routers no mount reaches — they are reported by default and flagged `unmounted` |
| `--no-color` | flag | off | plain output, no symbols |
| `-q, --quiet` | flag | — | suppress progress output |
| `-v, --verbose` | flag | — | per-file progress output |
| `-h, --help` | flag | — | help |
| `-V, --version` | flag | — | version |

`--port` accepts `8080` and `--port=8080`. Values outside 1–65535 exit `2`.

## Diff options

| Flag | Type | Default | Meaning |
|---|---|---|---|
| `--base <ref>` | string | `main` or `master` | branch to compare against |
| `--head <ref>` | string | `HEAD` | ref to compare |
| `--no-merge-base` | flag | merge base on | compare against the branch tip instead of the merge base |
| `--include-worktree` | flag | off | compare `HEAD` with the working tree |
| `--fail-on-breaking` | flag | off | exit `3` when breaking changes are found |
| `--json` | flag | — | machine-readable change report |

The default comparison point is `merge-base(<base>, HEAD)`, so commits that landed on the base branch after your branch was created are not reported as your changes.

## Exit codes

| Code | Meaning |
|---|---|
| `0` | success |
| `1` | runtime failure (path missing, not a git repository, unknown ref) |
| `2` | usage error (unknown flag, bad `--port`, bad `--format`, extra argument) |
| `3` | breaking changes found — only with `--fail-on-breaking` |

## Output files

| Format | Files |
|---|---|
| `postman` | `<project>.postman_collection.json` |
| `bruno` | `bruno/bruno.json`, `bruno/collection.bru`, `bruno/environments/local.bru`, one `.bru` per request |
| `openapi` | `<project>.openapi.json` |
| `curl` | `<project>.curl.sh` |
| `httpie` | `<project>.httpie.sh` |
| `list` | `<project>.routes.txt` |

## Variables

Every artifact uses the same variable names:

- `baseUrl` — where the API lives
- `token` — bearer token for protected routes
- one variable per path parameter, named after the parameter
- one variable per query parameter, named after the parameter
- one variable per header the route reads, named after the header with the
  dashes turned into underscores — `idempotency-key` becomes `idempotency_key`
