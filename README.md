# route-scan

> Zero-config CLI to scan Express.js projects and generate Postman collections instantly.

[![npm version](https://img.shields.io/npm/v/route-scan.svg)](https://www.npmjs.com/package/route-scan)
[![license](https://img.shields.io/npm/l/route-scan.svg)](./LICENSE)
[![author](https://img.shields.io/badge/author-Raja%20Debnath-blue)](https://github.com/Raja-Debnath)

---

## What it does

Point it at any Express.js project. It scans all your route files, detects prefixes from `app.use()` automatically (no config, no hardcoded file names), and generates a ready-to-import Postman Collection v2.1 JSON in seconds.

---

## Install

```bash
npm install -g route-scan
```

Or use without installing:

```bash
npx route-scan .
```

---

## Usage

```bash
# Generate Postman collection (default)
route-scan [path-to-project]

# Just list all routes as text (useful for pasting into AI)
route-scan [path-to-project] --list
```

**Examples:**

```bash
# Scan current directory
route-scan .

# Scan a specific project
route-scan /home/raja/projects/invoxa

# List routes only
route-scan . --list
```

---

## Output

**Default** (`route-scan .`):

Creates `route-scanner/[projectname].postman_collection.json` inside your project root.

```
your-project/
└── route-scanner/
    └── your-project.postman_collection.json   ← import this into Postman
```

**With `--list`** (`route-scan . --list`):

Creates `route-scanner/[projectname].routes.txt` with all routes listed + a ready-made AI prompt at the bottom.

---

## What's in the Postman collection

- ✅ Routes grouped into folders by resource (`Auth`, `Orders`, `Users` etc.)
- ✅ Smart request names — `Get All Orders`, `Get Order By Id`, `Update Order Status`, `Login`, `Register`
- ✅ Path params auto-converted — `:id` → `{{id}}`
- ✅ `Authorization: Bearer {{token}}` header on every request
- ✅ Collection variables: `baseUrl`, `token`, and all path params pre-registered
- ✅ No test scripts, no pre-request scripts, no dummy data — clean and minimal

---

## Import into Postman

1. Run `route-scan .`
2. Open Postman → **Import** → select `route-scanner/[projectname].postman_collection.json`
3. Go to the collection → **Variables** tab
4. Set `baseUrl` to `http://localhost:3000` (or your port)
5. After login, paste your JWT into `token`
6. Done — all routes ready to test

---

## Supported project structures

Works with any Express.js project regardless of:
- Folder structure (flat, `src/`, `server/src/`, nested, monorepo)
- Entry file name (`app.js`, `server.js`, `main.js`, `bootstrap.js` — any name)
- Module system (ESM `import` or CommonJS `require`)
- Route style (`router.get()`, `router.route().get().post()`)

---

## Roadmap

- [ ] TypeScript project support
- [ ] Python / FastAPI support
- [ ] Fastify support
- [ ] Environment variable support (`--port`, `--base-url`)

---

## Author

**Raja Debnath** — [github.com/Raja-Debnath](https://github.com/Raja-Debnath)

---

## License

MIT © 2025 Raja Debnath
