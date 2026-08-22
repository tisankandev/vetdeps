# Contributing to vetdeps

Thanks for helping. This guide is short because the rules are short.

## Getting set up

```bash
git clone git@github.com:Tisankan-dev/vetdeps.git
cd vetdeps
npm install
npm run check
```

`npm run check` runs the type check, the build, and the full test suite. It must pass before you open a pull request.

```bash
npm run build     # compile to dist/ and copy the corpus
npm test          # run tests against the compiled output
npm run corpus    # regenerate the bundled popular-package corpus
```

Tests run against compiled output in `dist/`, not against the TypeScript sources, so run `npm run build` first if you are running a single test file.

## The two rules that are not negotiable

### 1. No runtime dependencies

`dependencies` in `package.json` is empty and stays empty. A supply chain security tool that ships its own dependency tree is a punchline, and it is a headline claim of this package.

Dev dependencies are fine. If you need a helper, write it. Node builtins and the global `fetch` cover everything so far.

### 2. A detection rule needs measured evidence

If you add or change a rule, the pull request must show two things:

1. **What it catches.** Real package names, with the real numbers.
2. **What it does not flag.** This is the important half.

A security tool that flags a legitimate package gets uninstalled the same day, so a false positive is treated as a defect, not a tuning preference. Every rule in the engine today was measured before it shipped, and two of them were changed because measurement proved them wrong:

- A fixed edit distance of 2 flagged `znv` as a typo of `ajv`. Distance now scales with name length.
- Affix rules that stripped an affix flagged `chalk-cli` as `chalk` and `vite-plugin-vue` as `vue`, both legitimate. Affix rules now only add.

Run the benchmark before and after your change:

```bash
npm run build
node --input-type=module -e '
const {findConfusableMatches}=await import("./dist/engine/similarity.js");
const {loadCorpus}=await import("./dist/engine/corpus.js");
const corpus=loadCorpus();
const legit=["react-fetch-hook","chalk-cli","vite-plugin-vue","znv","ky","ora","execa","hono","p-retry","lightship","dinero.js","migrate-mongo"];
const flagged=legit.filter(n=>findConfusableMatches(n,corpus).length>0);
console.log(flagged.length===0 ? "0 false positives" : "FALSE POSITIVES: "+flagged.join(", "));
'
```

If that prints anything other than `0 false positives`, the change is not ready.

## How the code is laid out

| Path | Responsibility |
| --- | --- |
| `src/engine/similarity.ts` | Name confusion rules. Pure, no I/O. |
| `src/engine/score.ts` | Facts to verdict. Pure, no I/O. |
| `src/engine/audit.ts` | Orchestration, batching, caching. |
| `src/engine/project.ts` | Lockfile reading and the private registry filter. |
| `src/engine/corpus.ts` | Loads the bundled name corpus. |
| `src/engine/cache.ts` | Disk cache that never throws. |
| `src/sources/*.ts` | One file per external API. Every one fails open. |
| `src/surfaces/*.ts` | CLI, report, preinstall guard, agent hook. |

Two design constraints run through all of it:

- **Every network source takes an injected `fetch`.** That is why the tests need no network and no mocking library. Keep it that way.
- **Every network source fails open.** A timeout, a rate limit, a 500 or malformed JSON must never throw and must never become a finding. Unknown is unknown, not risk.

## Tests

Written with the built-in `node:test` runner. No test framework, same zero dependency reason.

A test that encodes a bug you fixed should say so in a comment, so nobody quietly reverts it later:

```ts
// Regression: the prototype flagged the legitimate package znv as a typo of ajv.
// Short names are naturally close together, which is why distance scales with length.
```

## Commit messages

Lowercase imperative, `type(scope): what changed`, with a body explaining **why**. No emojis, no em-dashes, no AI attribution trailers.

```
fix(engine): stop flagging legitimate companion packages

Affix rules now only add an affix to the candidate, never strip one.
Stripping flagged chalk-cli as chalk and vite-plugin-vue as vue, both
legitimate, because <tool>-plugin-<x> and <tool>-cli are normal naming.
```

## Good first contributions

- A yarn berry (v2+) reader in `src/engine/project.ts`. The classic v1 reader is there as a pattern; berry's harder problem is that it usually drops the registry URL a private package needs to be told apart from a public one.
- More ecosystem prefixes in `src/engine/similarity.ts`, with evidence they catch something real and flag nothing legitimate.
- An MCP server surface, so any agent can query vetdeps directly.

## Reporting problems

- [False positive](https://github.com/Tisankan-dev/vetdeps/issues/new?template=false_positive.yml), the most valuable report
- [Missed detection](https://github.com/Tisankan-dev/vetdeps/issues/new?template=missed_detection.yml)
- [Bug](https://github.com/Tisankan-dev/vetdeps/issues/new?template=bug_report.yml)
- [Feature request](https://github.com/Tisankan-dev/vetdeps/issues/new?template=feature_request.yml)

A security problem in `vetdeps` itself goes to [SECURITY.md](./SECURITY.md), not a public issue.

## License

By contributing you agree that your contributions are licensed under the [MIT License](./LICENSE).
