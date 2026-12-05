# Known failures

Things `route-scan` does not do, and why. If you hit one of these, the tool is
telling you the truth rather than guessing.

## Route discovery

**A path or prefix that cannot be read is not guessed.**
`app.get(pathFromEnv, h)` and `app.use(process.env.API_PREFIX, router)` have
no static URL. Nothing is reported at a guessed path — the route is listed
under `skipped` with the reason `dynamic-path` or `dynamic-prefix`. A path
that is a string constant — in this file or imported from another — *is*
resolved.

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

**Instances reached through `this`.**
```js
class Api { constructor() { this.app = express(); } setup() { this.app.get("/x", h); } }
```
Only instances held in a top-level `const` are followed.

**Instances stored on an object are followed one level.**
```js
const ctx = { app: express() };
ctx.app.get("/x", h);          // found
ctx.nested.app.get("/x", h);  // not found
```
A plain object literal is resolved. An instance assigned to a property later
(`ctx.app = express()`) is not.

**A router nothing mounts has no known prefix.**
A router file that no `app.use()` reaches is still reported, flagged
`unmounted: true` — the route exists even when the mount point cannot be
traced. `--no-orphans` skips them. A router in a file that *nothing* imports
is treated as an entry point and reported without the flag.

**A controller whose module list is built at runtime is reported as a
candidate.**
`controllers: [...getControllers()]` is resolved when the function returns
arrays of names. When the choice depends on the environment, every branch is
reported, so one of them may not be live.

**A routing abstraction built on Express hides its routes.**
```js
class RolesRouter extends PromiseRouter {
  mountRoutes() { this.route("GET", "/roles", handler); }
}
```
`this.route(...)` is not an Express registration, so it is not a route the
scanner can see. Only the routes that go through `router.get(...)` are found.

**A path constant from `node_modules` is not followed.**
A constant from one of your own workspace packages or from a `tsconfig` path
alias is resolved. A constant from a third-party package in `node_modules`
is not — its value is not in the repository.

**Globally mounted middleware is not traced.**
`app.use(requireAuth)` protects every route below it, but the scanner only
sees auth evidence attached to the route's own registration. Such routes are
reported as *not* protected. This affects the auth inference in
`route-scan diff`, not the route list itself.

**A NestJS controller that no module registers is reported, and flagged.** It
may be registered at runtime, so the route is not dropped. `--no-orphans`
skips it. When a project has no `@Module` at all, every controller is
reported without the flag.

**NestJS global prefix excludes are matched literally.**
`app.setGlobalPrefix("api", { exclude: ["health"] })` keeps `/health` off the
prefix. The excluded path is compared against the controller path and method
path, not resolved through a wildcard.

**NestJS decorators are read from `@nestjs/common`.** A decorator re-exported
through your own barrel (`export { Get } from "@nestjs/common"`) is not
recognised as a route decorator.

## Parameters

**A query param with no name is not reported.**
```ts
@Get() list(@Query() filters: Filters) {}
```
`@Query()` without a name means *all* query params. Their names cannot be
known statically, so none are reported — nothing is invented.

**A header read through a variable is not reported.**
```ts
@Get() read(@Headers("x-request-id") id: string) {}   // found
@Get() read(@Headers() headers: Record<string, string>) {}  // not found
```
The same holds for a header read off an Express request through a
computed key: `req.headers[name]` is not a named header.

**A NestJS body bound to a plain object is not a schema.**
`@Body() body: { a: string }` is an inline type, not a class. It is read
as a shape when the type annotation is present, but a body typed `any` or
`unknown` resolves to no schema.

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

**A file upload is written as a JSON body.** A route whose handler reads a
file through `multer` (`upload.single("file")`) is a `multipart/form-data`
request, but the scanner does not follow the middleware to the body type. The
body is emitted as JSON — replace it by hand, or drop the body key.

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
