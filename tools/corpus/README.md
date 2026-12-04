# Corpus tools

Scripts that measure the scanner against real open-source projects.

They expect a corpus of cloned repositories at `/tmp/corpus`. Point them
elsewhere by editing `ROOT` at the top of each script.

| script | what it answers |
|---|---|
| `diff-project.mjs <project>` | What the scanner finds in one project against the handlers in its source — what is missed, what is extra |
| `pattern-census.mjs` | How often each route pattern appears across the corpus, and how many route-shaped calls the scanner does not take |

```bash
mkdir -p /tmp/corpus
git clone --depth 1 https://github.com/novuhq/novu /tmp/corpus/novu

node tools/corpus/diff-project.mjs /tmp/corpus/novu
node tools/corpus/pattern-census.mjs
```

The corpus root defaults to `/tmp/corpus`; set `CORPUS_ROOT` to change it.

The census counts every call that looks like a route registration — including
the ones that are not, such as `app.get(Logger)` (a NestJS dependency lookup),
`map.get(key)` and `req.get("X-Header")`. The `MISSED` column counts the
route-shaped calls the scanner did not report; a non-zero value there is the
signal to investigate.
