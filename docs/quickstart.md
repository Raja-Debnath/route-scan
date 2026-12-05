# Quickstart

## Install

```bash
npx @raja-debnath/route-scan
```

No account, no API key, no network access. Node.js 18.3 or newer.

## Generate a Postman collection

```bash
cd my-express-api
npx @raja-debnath/route-scan
```

Output lands in `./route-scan-output/my-express-api.postman_collection.json`.

Open Postman → **Import** → drop the file in → set `baseUrl` and `token` in the collection's **Variables** tab → send.

## Pick another format

```bash
npx @raja-debnath/route-scan --format bruno     # .bru files + bruno.json + environments
npx @raja-debnath/route-scan --format openapi   # OpenAPI 3.1 JSON
npx @raja-debnath/route-scan --format curl      # runnable shell script
npx @raja-debnath/route-scan --format httpie    # runnable httpie script
npx @raja-debnath/route-scan --list              # plain text route list
```

Every format carries the same routes and the same parameters — the path
params, the query params, the headers and the body the scanner read from
your code.

## Open the Bruno collection

```bash
npx @raja-debnath/route-scan --format bruno --out ./api
```

Open the `api/bruno` folder in Bruno. The `local` environment holds `baseUrl`
and `token`; the requests are grouped in folders, one `.bru` file each.

## See what changed

```bash
cd my-express-api
npx @raja-debnath/route-scan diff
```

Compares your branch against `main` (the merge base) and reports added, removed and changed routes, with breaking changes called out.

```bash
# machine-readable
npx @raja-debnath/route-scan diff --json

# fail a CI job when the API breaks
npx @raja-debnath/route-scan diff --fail-on-breaking
```

Exit code `3` means breaking changes were found.

## Where output goes

- Default: `./route-scan-output/` in the current directory.
- Never inside the scanned project — if the current directory is inside the project, the output is placed next to it instead.
- `--out <dir>` overrides everything.
