# Supported patterns

Everything on this page is covered by a fixture in `test/fixtures/`, and the
benchmark in `scripts/benchmark.mjs` fails the build if any of it regresses.

## Express — route registration

```js
app.get("/health", handler);
app.post("/users", validate(schema), handler);
router.put("/users/:id", handler);
app.all("/webhook", handler);            // reported as ALL
router.route("/orders").get(h).post(h);  // chained
app.GET("/upper", handler);              // method names are case-insensitive
app["get"]("/computed", handler);        // computed member access
app.get(`/template`, handler);           // template literal, no expressions
```

Only calls on a real `express()` or `express.Router()` instance count as route
registrations. `req.get("Referrer")`, `res.get("X-Foo")` and `axios.get("/x")`
are not routes.

## Express — imports

```js
import router from "./routes/users";          // default import
import { router } from "./routes/users";      // named import
import { router as users } from "./routes";   // renamed import
const router = require("./routes/users");     // CommonJS
app.use("/api", require("./routes/users"));   // inline require
export { router as users };                   // renamed export
export * from "./routes/users";               // star re-export
```

Bare specifiers (`import router from "express-router"`) are third-party
packages and are never followed. Two exceptions are followed, because they
point at your own code:

```js
import { ApiPath } from "twenty-shared/types";   // a workspace package
import { X } from "src/engine/foo";              // a tsconfig path alias
```

A workspace package is found through the `package.json` files in the
repository; a path alias through the `paths` of the nearest `tsconfig.json`.

## Express — instances

The scanner follows an instance to the name it is bound to.

```js
const app = express();
const router = express.Router();
const ctx = { app: express() };   // ctx.app is followed one level
```

## Express — paths and prefixes

A path or a mount prefix can be a string constant.

```js
const USERS_PATH = "/users";
app.get(USERS_PATH, handler);          // found
app.use(PREFIX, router);                // PREFIX = "/api"
```

A constant from another file is followed too:

```js
const { USERS_PATH } = require("./paths");
```

A path may also be built from an object member, an enum, or a template
literal of them:

```js
const ApiPath = { Users: "users" };        // or  enum ApiPath { Users = "users" }
router.get(`${ApiPath.Users}/list`, h);     // → "/users/list"
```

A prefix the scanner cannot read — `process.env.API_PREFIX`, a template with
a value from the environment — means the real URL is unknown. Nothing is
reported at a guessed path; the route is listed under `skipped` with the
reason `dynamic-prefix`.

## Express — mounting

```js
app.use("/api", router);        // prefix /api
app.use("/api/", router);       // trailing slash is normalised
app.use(router);               // no prefix
app.use("/v1", router);
app.use("/v2", router);        // one router, two mounts → two routes
```

A router mounted twice produces one route per mount point, with the full path
of each.

## NestJS

A decorator that comes before `@Controller` does not hide it — the decorator is
matched by name, not by position.

A controller may answer on more than one path:

```ts
@Controller(["/v1/users", "/v2/users"])   // both paths are reported
```

A controller list may be a spread, a variable, or the return of a function:

```ts
@Module({ controllers: [...getControllers()] })   // both branches are reported
```

A dynamic module is read too — the controllers in a returned object count:

```ts
export const UsersModule = {
  forRoot(): DynamicModule {
    return { module: UsersModuleDefinition, controllers: [UsersController] };
  },
};
```

A controller that no module declares is still reported, flagged
`unregistered: true` — it may be registered at runtime.

**The global prefix, the version and the excluded paths**

```ts
app.setGlobalPrefix(API_PREFIX, { exclude: [...UNPREFIXED_ROUTES] });
app.enableVersioning({ type: VersioningType.URI, defaultVersion: API_VERSION });
```

The prefix, the version and the excluded paths are read even when they come
from a constant or from a list of objects. The URL is built the way NestJS
builds it: the prefix, then the version, then the controller path —
`/api/v1/users`. A path the exclude list names keeps its own URL:
`/health`.

`@Controller({ version: VERSION_NEUTRAL })` asks for no version: the route is
served at `/health`, not at `/v1/health`.

**The auth a route asks for**

```ts
@Get()
@RequireAuthentication()      // → auth required
findAll() {}

@Get("public")
@Public()                     // → auth not required
findPublic() {}

@Get("me")
@UseGuards(JwtAuthGuard)      // → auth required
me() {}
```

The decorator names are the signal: one that starts with `Require`, `Needs`
or `Authenticated` asks for a caller, one that starts with `Public`,
`Anonymous` or `SkipAuth` does not, and a guard whose name carries `auth`,
`jwt`, `session` or `token` asks for a caller. A route with no such
decorator is **unknown** — the scanner does not claim it is public.


```ts
@Controller("users")
export class UsersController {
  @Get() findAll() {}
  @Get(":id") findOne() {}
  @Post() create() {}
  @Delete(":id") remove() {}
}
```

- `@Controller("path")` sets the base path. `@Controller({ path: "path" })` works too.
- `@Get`, `@Post`, `@Put`, `@Patch`, `@Delete`, `@All`, `@Options`, `@Head` register routes.
- `app.setGlobalPrefix("api")` is applied to every controller.
- `app.setGlobalPrefix("api", { exclude: ["health"] })` keeps the excluded paths off the prefix.
- Controllers listed in `@Module({ controllers: [...] })` are resolved. A controller no module registers is not a route.
- A decorator imported under an alias (`import { Controller as Ctrl }`) or used through a namespace (`@common.Get()`) is resolved.
- A controller inherits the route methods of its base class.
- `app.enableVersioning({ type: VersioningType.URI, defaultVersion: "1" })` puts `/v1` in front of every path. `@Version("2")` overrides it for one method.
- A controller path that is a constant of the same file is resolved. A constant from another file is not, so that controller is not reported — its real URL is unknown.

## TypeScript

`.ts`, `.tsx`, `.jsx`, `.mjs`, `.cjs` are all parsed.

```ts
const router: Router = express.Router();
const generic = express.Router<{ Params: { id: string } }>();
const app = express() as Express;
const app2 = express() satisfies Express;
import express = require("express");
app.get<{ Params: { id: string } }>("/users/:id", handler);
```

## Request bodies

Bodies are read from the schemas in your own code — never invented.

| Source | Example |
|---|---|
| Zod | `const s = z.object({ name: z.string() })` then `s.parse(req.body)` |
| Joi | `const s = Joi.object({ name: Joi.string().required() })` then `s.validate(req.body)` |
| TypeScript | `@Body() dto: CreateUserDto` where the DTO is a class or an interface |
| JSON Schema | `const s = { type: "object", properties: { … }, required: [ … ] }` |

Supported modifiers: `.optional()`, `.nullable()`, `.default()`, `.min()`, `.max()`, `.int()`, `.email()`, `.url()`, `.uuid()`, `.datetime()`, `.enum([…])`, `.literal(…)`, `.array(…)`, `.object({…})`.

Sample values are type-derived placeholders — `"string"`, `0`, `false`, the first enum value, `user@example.com` for an email field. Optional fields are omitted unless `--include-optional` is passed.

Every route carries a confidence marker:

| Confidence | Meaning |
|---|---|
| `high` | every field has a concrete type |
| `medium` | some fields are unknown, the rest are concrete |
| `low` | nothing concrete |
| `none` | no schema resolved — **no body is emitted** |

## Query params and headers

A route carries more than a path and a body. The scanner reads the query
params and the headers from the code:

```ts
// NestJS — named in a decorator
async list(@Query("locale") locale: string, @Headers("idempotency-key") key: string) {}

// Express — read off the request
router.get("/x", (req, res) => req.query.locale);
```

A decorator imported under an alias, or used through a namespace, is
resolved: `@Q('locale')`, `@common.Query('locale')`.

The parameter names reach every artifact — a `params:query` block and a
`headers` block in Bruno, `url.query` and `request.header` in Postman,
`parameters` with `in: query` and `in: header` in OpenAPI, and the query on
the url and the header as a flag in the curl and httpie scripts.

A `@Query()` with no name means *all* query params — the names cannot be
known, so none are reported.

## Authentication

The auth of a route is decided by the code first, and by the path second.

**The code decides.** A NestJS route that asks for authentication gets a
token; a route that says it is open gets none:

```ts
@RequireAuthentication()      // → token
@RequireRoles("admin")        // → token
@UseGuards(JwtAuthGuard)      // → token
@Public()                     // → no token
```

In Express, a guard or a handler whose name looks like an auth guard
(`authenticate`, `requireAuth`, `protect`, `verifyToken`, `jwt`, `session`)
gives the route a token.

**The path decides when the code says nothing.** A route whose path holds an
auth-like segment (`login`, `logout`, `register`, `refresh`, `verify`,
`forgot`, `reset`, `password`, `otp`, `callback`, `authorize`, `signin`,
`signout`, `signup`) is open, as is a route under a `public` segment
(`/api/v1/public/catalog`) or on an operational path (`/health`, `/ready`,
`/metrics`, `/ping`). Everything else gets a token.

Sending a token to an open route is harmless; leaving it out of a protected
route breaks the request — so an unknown route gets a token.

## Routers nothing mounts

A router that no `app.use()` reaches has no known prefix. It is still
reported, flagged `unmounted: true`, because the route exists even when the
mount point cannot be traced. `--no-orphans` skips them.

A router in a file that nothing imports is treated as an entry point and
reported without the flag.

## Change detection

`route-scan diff` reports:

| Change | Severity | Breaking |
|---|---|---|
| route added | info | no |
| route removed | breaking | yes |
| parameter renamed | breaking | yes |
| parameter count changed | breaking | yes |
| method removed from a path | breaking | yes |
| required body field added | breaking | yes |
| body field type changed | breaking | yes |
| body field became required | breaking | yes |
| body field became optional | non-breaking | no |
| optional body field added | non-breaking | no |
| query parameter added | breaking | yes |
| query parameter removed | non-breaking | no |
| auth requirement added | breaking | yes |
| auth requirement removed | non-breaking | no |
| handler moved | info | no |

## The four output formats

Every format carries the same routes and the same parameters — the path
params, the query params, the headers and the body the scanner resolved.

| format | path params | query params | headers | body |
|---|---|---|---|---|
| Postman | `{{id}}` in the url | `url.query` | `request.header` | `request.body` |
| Bruno | `params:path` | `params:query` | `headers` | `body:json` |
| OpenAPI 3.1 | `parameters` (`in: path`) | `parameters` (`in: query`) | `parameters` (`in: header`) | `requestBody` |
| curl / httpie | shell variables | on the url | a `-H` flag | `-d` / `key=value` |

A body is written only where a schema was resolved. Nothing is invented to
fill an empty one.

The auth of a request is the same in every format: an open route gets no
auth, every other route gets a bearer token.

## The Bruno collection

`route-scan --format bruno` writes a folder Bruno opens as a collection:

```
bruno/
├── bruno.json
├── collection.bru
├── environments/local.bru
└── <folder>/
    └── <request>.bru
```

Each request file follows Bruno's own layout — the request block holds only
the url, the body type and the auth type, everything else lives in its own
block:

```
meta {
  name: Get Seller Application
  type: http
  seq: 88
}

get {
  url: {{baseUrl}}/api/v1/seller/application/:sellerId
  body: none
  auth: bearer
}

params:path {
  sellerId: {{sellerId}}
}

auth:bearer {
  token: {{token}}
}

docs {
  GET /api/v1/seller/application/:sellerId
  Source: apps/api/src/surfaces/seller/seller-onboarding.controller.ts:555
}
```

| block | when it is written |
|---|---|
| `params:path` | the route has path params |
| `params:query` | the route reads query params — `@Query('locale')` in NestJS, `req.query.locale` in Express |
| `headers` | the route reads a header — `@Headers('idempotency-key')` in NestJS |
| `auth:bearer` | the route is protected |
| `body:json` | a request body was resolved from your schemas |
| `docs` | always — it holds the route and its source line |

The request block carries `body: none` when no schema was resolved. Nothing is
invented to fill it.

The `local` environment holds `baseUrl` and `token`. Set `baseUrl` to where
your server listens and paste your token into `token`.
