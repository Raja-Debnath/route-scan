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
packages and are never followed.

## Express — mounting

```js
app.use("/api", router);        // prefix /api
app.use(router);               // no prefix
app.use("/v1", router);
app.use("/v2", router);        // one router, two mounts → two routes
```

A router mounted twice produces one route per mount point, with the full path
of each.

## NestJS

```ts
@Controller("users")
export class UsersController {
  @Get() findAll() {}
  @Get(":id") findOne() {}
  @Post() create() {}
  @Delete(":id") remove() {}
}
```

- `@Controller("path")` sets the base path.
- `@Get`, `@Post`, `@Put`, `@Patch`, `@Delete`, `@All`, `@Options`, `@Head` register routes.
- `app.setGlobalPrefix("api")` is applied to every controller.
- Controllers listed in `@Module({ controllers: [...] })` are resolved.

## TypeScript

`.ts`, `.tsx`, `.jsx`, `.mjs`, `.cjs` are all parsed.

```ts
const router: Router = express.Router();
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

## Authentication

Routes whose path contains an auth-like segment (`login`, `logout`, `register`,
`refresh`, `verify`, `forgot`, `reset`, `password`, `otp`, `callback`,
`authorize`, `signin`, `signout`, `signup`) get **no** auth in the generated
artifacts. Everything else gets a bearer token variable.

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
