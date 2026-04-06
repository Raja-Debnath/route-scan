# route-scan

> Zero-config CLI to scan Express.js projects and generate Postman collections instantly — no API keys, no config files, no manual work.

**by Raja Debnath** · [github.com/Raja-Debnath](https://github.com/Raja-Debnath) · MIT License

---

## What it does

Point it at any Express.js project. It scans all your route files, detects prefixes from `app.use()` automatically, and generates a ready-to-import Postman Collection v2.1 JSON in seconds.

No config. No hardcoded file names. Works with any project structure.

---

## Install

> **Note:** This package is hosted on GitHub Packages. You need a GitHub Personal Access Token with `read:packages` scope to install it.

**Step 1 — Create a GitHub PAT**

Go to `github.com` → Settings → Developer Settings → Personal Access Tokens → Tokens (classic) → Generate new token

Check: ✅ `read:packages`

**Step 2 — Add token to your `~/.npmrc`**

```bash
echo "//npm.pkg.github.com/:_authToken=YOUR_GITHUB_TOKEN" >> ~/.npmrc
echo "@raja-debnath:registry=https://npm.pkg.github.com" >> ~/.npmrc
```

**Step 3 — Install globally**

```bash
npm install -g @raja-debnath/route-scan
```

---

## Usage

```
route-scan [path] [flags]
```

| Argument | Description | Default |
|----------|-------------|---------|
| `path`   | Path to your Express.js project root | `.` (current directory) |
| `--list` | List all routes as text instead of generating Postman JSON | off |

---

## Commands

### Generate Postman Collection (default)

```bash
route-scan .
route-scan /path/to/your/project
```

Scans your project, detects all routes and prefixes, generates a Postman Collection JSON.

**Output location:**
```
your-project/
└── route-scanner/
    └── your-project.postman_collection.json
```

**Terminal output:**
```
 ROUTE SCAN
 by Raja Debnath · github.com/Raja-Debnath/route-scan · v1.0.0

🔍  Scanning: /home/raja/Desktop/debnath-ops/server

  ✅  src/app.js — 2 route(s)
  ✅  src/shared/auth/auth.routes.js — 2 route(s)
  ✅  src/shared/customers/customers.routes.js — 3 route(s)
  ✅  src/saiamrit/orders/orders.routes.js — 6 route(s)
  ✅  src/saiamrit/menu/menu.routes.js — 6 route(s)
  ✅  src/saiamrit/inventory/inventory.routes.js — 10 route(s)
  ...

📦  Total routes : 50
📁  Folders      : Auth, Customers, Orders, Menu, Inventory, Dashboard ...
🔑  Variables    : baseUrl, token, id, orderId, staffId, businessId ...
✅  Saved        : /your-project/route-scanner/your-project.postman_collection.json

👉  Postman → Import → set {{baseUrl}} + {{token}} in Variables tab
```

---

### List routes as text

```bash
route-scan . --list
route-scan /path/to/your/project --list
```

Lists all routes grouped by file. Also saves a `.routes.txt` with a ready-made AI prompt at the bottom — paste into ChatGPT or Claude to generate a custom collection.

**Output location:**
```
your-project/
└── route-scanner/
    └── your-project.routes.txt
```

---

## What's inside the Postman Collection

- ✅ Folders grouped by resource — `Auth`, `Orders`, `Menu`, `Inventory` etc.
- ✅ Smart request names — `Get All Orders`, `Get Order By Id`, `Update Order Status`, `Login`, `Register`
- ✅ Path params auto-converted — `:id` → `{{id}}`, `:orderId` → `{{orderId}}`
- ✅ `Authorization: Bearer {{token}}` header pre-attached on every request
- ✅ Collection variables pre-registered — `baseUrl`, `token`, and all path params
- ✅ Clean and minimal — no test scripts, no pre-request scripts, no dummy body data

---

## Import into Postman

1. Run `route-scan .` inside your project
2. Open Postman → **Import** → select `route-scanner/[projectname].postman_collection.json`
3. Go to the collection → **Variables** tab
4. Set `baseUrl` → `http://localhost:3000` (or your port)
5. After login, paste your JWT into `token`
6. All routes ready to test ✅

---

## Supported project structures

Works regardless of:
- **Folder structure** — flat, `src/`, `server/src/`, nested, monorepo
- **Entry file name** — `app.js`, `server.js`, `main.js`, `bootstrap.js`, any name works
- **Module system** — ESM (`import`) or CommonJS (`require`)
- **Route style** — `router.get()` standard and `router.route().get().post()` chained

**Automatically ignored:** `node_modules`, `dist`, `build`, `generated`, minified files, test files, `.d.ts` type files, bundled frontend assets.

---

## Known Limitations

**1. Similar GET routes may share a name**

```
GET  /api/users        →  "Get All Users"
GET  /api/users/:id    →  "Get Users By Id"
```
Names are generated from path heuristics — they may not always be perfect. URLs in Postman will always be correct regardless. Rename manually after import if needed.

**2. Prefix detection via `app.use()`**

Works for standard patterns like:
```js
app.use('/api/orders', orderRouter)
```
Dynamic or programmatic route registration may not be detected.

**3. GitHub Packages requires auth to install**

Every user needs a GitHub token with `read:packages` to install. See the install steps above. This is a GitHub Packages limitation, not specific to this package.

**4. Express.js only for now**

TypeScript, Fastify, and Python/FastAPI support planned for future releases.

---

## Roadmap

- [ ] Improve GET route name disambiguation
- [ ] TypeScript project support
- [ ] Fastify support
- [ ] Python / FastAPI support
- [ ] `--port` flag to customize `baseUrl` port

---

## Author

**Raja Debnath** — Mumbai, India
[github.com/Raja-Debnath](https://github.com/Raja-Debnath)

---

## License

MIT © 2025 Raja Debnath