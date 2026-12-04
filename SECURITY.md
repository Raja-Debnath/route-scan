# Security policy

## Supported versions

| Version | Supported |
|---|---|
| 1.4.x | ✅ |
| < 1.4 | ❌ |

## Reporting a vulnerability

Email **raja.debnath.dev@gmail.com** with a description and steps to
reproduce. Do not open a public issue for a security report.

You can expect an acknowledgement within a few days and a fix or a mitigation
plan within two weeks.

## What this tool does and does not do

`route-scan` runs entirely on your machine:

- It reads your source files and, for `route-scan diff`, the contents of git
  refs. Nothing is uploaded anywhere.
- It makes **no network requests**. There is no account, no telemetry, no
  update check.
- It writes only to the output directory (`./route-scan-output/` by default,
  or wherever `--out` points). It never writes inside the project it scans.

The only data that leaves your machine is what you explicitly pipe out, for
example `route-scan --json | jq ...`.

## Dependencies

The runtime dependencies are `@babel/parser`, `@babel/traverse`,
`@babel/types` and `glob`. They are used to parse source files and to list
them. `route-scan diff` shells out to `git` using `execFile` with an argument
array — never a shell string — so paths and refs cannot be interpreted by a
shell.
