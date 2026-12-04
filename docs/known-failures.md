# Known failures

Things `route-scan` does not do, and why. If you hit one of these, the tool is
telling you the truth rather than guessing.

## Route discovery

**Dynamic paths are skipped.**
`app.get(\`/users/${id}\`, handler)` cannot be resolved statically. The route is
not emitted and the scan reports it as skipped with the reason `dynamic-path`.

**Programmatic registration is not tracked.**
```js
for (const m of ["get", "post"]) app[m]("/things", handler);   // not found
```
The receiver is not a known method name at parse time.

**Routers created inside a factory function.**
```js
function makeRouter() { return express.Router(); }
```
The instance is not bound to a name the mount graph can follow.

**Class methods that register routes.**
```js
class Api { setup() { this.app.get("/x", h); } }
```
The receiver is `this.app`, not a known instance.

**Globally mounted middleware is not traced.**
`app.use(requireAuth)` protects every route below it, but the scanner only
sees auth evidence attached to the route's own registration. Such routes are
reported as *not* protected. This affects the auth inference in
`route-scan diff`, not the route list itself.

## Request bodies

**Unresolved schemas produce no body.** Not a placeholder, not a guess — the
body key is simply absent from the artifact. Use `--json` to see the
confidence of every route.

**Only these schema shapes are read:** Zod, Joi, TypeScript classes and
interfaces, and JSON Schema object literals. A schema built at runtime
(`Object.assign`, spread of a dynamic object) is not resolvable.

**Nested schemas are read one level of Zod/Joi nesting deep.** Deeper
structures fall back to an `object` type with no properties.

**Response bodies are never inferred.** The scanner has no static knowledge of
what a handler returns. OpenAPI operations get a plain `200`.

## Change detection

**Only the git history is compared.** The working tree is included only with
`--include-worktree`.

**Body comparison needs both sides to have a resolved schema.** If the schema
only resolves on one side, the body is reported as added or removed, not
field-by-field.

**Auth comparison uses the same heuristic as the scanner** — see the global
middleware limitation above.

## Scope

**Express and NestJS only.** Fastify, Koa, Hapi and non-JavaScript frameworks
are not scanned.

**One package at a time.** Monorepos need one run per package.

**Files that fail to parse are skipped**, not fatal. A file with syntax the
Babel parser rejects is recorded in `parseErrors` and reported under
`--verbose`.
