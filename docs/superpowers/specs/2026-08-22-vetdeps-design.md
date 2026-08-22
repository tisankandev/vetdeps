# vetdeps - design spec

Date: 2026-08-22
Status: approved, ready for implementation planning
Owner: Tisankan Jeyakumar

---

## 1. Problem

npm supply chain attacks are the single most discussed topic in the Node ecosystem
right now. Measured on Hacker News for 2025 to 2026:

| Story | Points | Comments |
| --- | --- | --- |
| Shai-Hulud malware attack, tinycolor and 40+ packages | 1233 | 1019 |
| Postmortem: TanStack npm supply chain compromise | 1097 | 465 |
| GitLab discovers widespread npm supply chain attack | 420 | 258 |
| Post mortem: axios npm supply chain compromise | 291 | 142 |
| Keyv and friends compromised in Shai-Hulud attack | 251 | 138 |

A newer variant has appeared on top of it, called slopsquatting. AI coding tools
suggest package names that do not exist about 19.7% of the time, measured across a
576,000 sample academic study. 43% of those hallucinated names repeat across
identical prompts, so an attacker can predict them and register them in advance.
Documented 2026 incidents include `react-codeshift`, which reached 237 GitHub
repositories through AI generated agent skill files, and `unused-imports`, a squat
on `eslint-plugin-unused-imports`.

The reason this is now dangerous is simple. AI agents install packages without
asking. The human verification step that used to catch a wrong package name is
gone.

## 2. Why existing tools do not solve it

### 2.1 The cooldown idea is already solved, do not rebuild it

pnpm 11 ships `minimumReleaseAge` enabled by default at 1440 minutes. npm added a
native `min-release-age` config in 11.10.0 in February 2026. Any package built
around "only install versions older than N days" is dead on arrival.

### 2.2 The existing slopsquat guards all failed

Twelve packages already occupy this niche. Weekly downloads measured 2026-08-22:

```
agentinel              202
import-guardian-mcp     76
slopcheck               62
munack-cli              20
registry-guard          13
@phantomdep/core        11
slopsquat-guard          9
slopcop                  7
ai-hallucination-guard   4
```

Not one of them broke through. The diagnosis matters more than the numbers:

1. They are scanners you have to remember to run. Any tool that depends on a new
   human habit loses to the habit that already exists.
2. They target the human. The installer in 2026 is the agent.
3. They sell fear instead of daily value.

### 2.3 The technical mistake they share

Most of them check whether a package exists. That check is worthless now.
Verified 2026-08-22 against three documented AI hallucinated names:

```
react-codeshift   -> HTTP 200
react-fetch-hook  -> HTTP 200
unused-imports    -> HTTP 200
```

All three exist, because attackers already registered them. An existence check
returns "safe" on exactly the packages that will hurt you.

The signal that actually separates good from bad is reputation:

| Package | Created | Downloads/week | Reality |
| --- | --- | --- | --- |
| `react-codeshift` | 2026-01-14 | 1 | hallucinated, 1 version |
| `unused-imports` | 2025-10-27 | 201 | squats the real package |
| `eslint-plugin-unused-imports` | 2019-09-18 | 7,780,771 | legitimate |
| `jscodeshift` | 2015-03-25 | 5,710,927 | legitimate |
| `react-fetch-hook` | 2018-12-18 | 15,329 | legitimate despite the invented sound |

`react-fetch-hook` is the important row. It sounds made up and it is completely
fine. Any rule of the form "new or odd sounding name equals bad" produces false
positives, and a security tool that cries wolf gets uninstalled.

## 3. What vetdeps is

One sentence: **vetdeps tells you whether a package you are about to install is the
one you think it is.**

Not whether it exists. Whether it is trustworthy.

## 4. Engine

### 4.1 Signals

Collected per package plus exact version.

| # | Signal | Source | Verified working |
| --- | --- | --- | --- |
| 1 | Known malware | OSV.dev `querybatch`, version precise | yes, flagged `@ctrl/tinycolor@4.1.1` as MAL-2025-47141 and correctly cleared `eslint-config-prettier@3.3.1` |
| 2 | Existence | registry 404 | yes |
| 3 | Age, version count | registry packument, unknown packages only | yes |
| 4 | Adoption | downloads API, up to 128 packages per request | yes |
| 5 | Install scripts | `hasInstallScript` in the abbreviated manifest | yes, no tarball download needed |
| 6 | Provenance | `repository` field, Sigstore attestation | yes |
| 7 | Name confusion | bundled popular-name corpus, rules below | to build |

Signal 2 is necessary but never sufficient. A 404 is decisive when it happens, but
as section 2.3 shows it almost never happens any more, because the attacker has
already registered the name. It stays in the list as a cheap decisive check, not as
the basis of the verdict.

#### Known limit of the malware signal, found during implementation 2026-08-22

The OSV `querybatch` endpoint returns only `id` and `modified` per advisory. It does
not return `summary`. The implementation therefore enriches each unique advisory id
through `/v1/vulns/{id}`, deduplicated, so a clean project still costs zero extra
requests.

More important is what this signal can and cannot do. `MAL-` is the OpenSSF
malicious-packages feed and is the only machine-readable "this is malware" marker OSV
offers. GHSA advisories are mostly ordinary CVEs, so they are surfaced as information
and only count as malware when the summary says so outright.

This means a compromise that received only a GHSA whose wording avoids the word
malicious is not flagged as malware. `event-stream` is the worked example: the most
famous npm supply chain attack there is returns only `GHSA-mh6f-8j2x-4483`, with the
summary "Critical severity vulnerability that affects event-stream and flatmap-stream".
It is still reported as an advisory, just not as malware.

Do not paper over this by loosening the keyword match. Catching that class properly
needs source analysis, which section 10 puts out of scope for v1. CVE scanning remains
`npm audit`'s job, not ours.

All sources are public, free and need no API key or account.

### 4.2 Name confusion rules

Plain edit distance is not sufficient and this is the core insight of the project.
`unused-imports` and `eslint-plugin-unused-imports` are 15 edits apart, so every
typosquat tool built on Levenshtein misses the most common real case.

Four rules:

- **R1 typo distance.** Damerau-Levenshtein from a popular name, with the allowed
  distance scaled to name length. Short names are naturally close to each other, so
  a fixed threshold of 2 produces false positives. The scale is: under 5 characters
  requires an exact match and never fires, 5 to 9 characters allows distance 1, and
  10 or more allows distance 2. This was not a theoretical concern. Testing flagged
  the legitimate package `znv` as a typo of `ajv`, and the length scale removed it.
- **R2 affix confusion, in both directions.** Checks four cases against the known
  ecosystem affixes `eslint-plugin-`, `eslint-config-`, `babel-plugin-`,
  `rollup-plugin-`, `vite-plugin-`, `webpack-`, `postcss-`, `remark-`,
  `gatsby-plugin-`, `-loader`, `-cli`, `-js`, `-node`, `-plugin`: prefix added,
  prefix dropped, suffix added, suffix dropped. Dropping the prefix is the most
  common LLM hallucination shape and is what catches `unused-imports`. The reverse
  direction matters too, and is what correctly resolves `node-fetch-js` to
  `node-fetch` rather than to an unrelated neighbour.
- **R3 scope drop.** `@scope/name` flattened to `scope-name` or to `name`.
- **R4 separator and word order.** `_` against `-`, reordered words.

**The adoption gate.** Every rule fires only when the candidate has less than 1% of
the matched popular package's weekly downloads. This is what prevents false
positives. A package that is itself in the popular corpus is never flagged by these
rules. `react-fetch-hook` stays silent because its adoption is real.

### 4.2.1 Measured results

The rules were prototyped and run against real attack names and real legitimate
packages before this spec was finalised. Name rules alone:

```
caught 5/7 attacks | false positives 0/12 legit
```

Caught: `unused-imports` via prefix drop, `expres` and `lodahs` via typo distance,
`types-node` via scope drop, `node-fetch-js` via suffix add.

Missed by name rules: `react-codeshift` and `eslint-plugin-prettier-extra`. Both are
conflations rather than near misses, so no name rule can reach them. Both are caught
by the age and adoption signals instead, since `react-codeshift` has one weekly
download and was created in January 2026. This is the reason the engine layers seven
signals rather than betting on name matching alone.

Zero false positives across twelve legitimate packages, including deliberately hard
cases: the invented sounding `react-fetch-hook`, the very short `ky`, `ora` and
`znv`, and the niche `lightship`. Zero false positives is the property that decides
adoption, because a security tool that cries wolf is uninstalled within a day.

### 4.3 Popular-name corpus

Source resolved: `npm-high-impact`, which publishes the high impact packages of npm
and currently lists **17,338 names**. Verified 2026-08-22 that it contains the
legitimate targets `eslint-plugin-unused-imports`, `jscodeshift`, `@ctrl/tinycolor`
and `express`, and does not contain the squats `unused-imports` and
`react-codeshift`. That is exactly the shape the rules need.

It is a **build-time source only**. The corpus is baked into `src/data/popular.json`
by a release script, so `npm-high-impact` never appears in `dependencies` and the
zero runtime dependency rule in section 7 holds. Bundling also means the common case
needs no network call and works offline.

## 5. Verdicts and output

Three states. No invented 0-100 score, because a number nobody can audit is a
number nobody trusts.

- **critical** - known malware, or the package does not exist. Blocks.
- **warn** - name confusion with an adoption gap, brand new package, near zero
  adoption, or install scripts on an otherwise unknown package. Reports. Blocks
  only under `--strict`.
- **ok** - passes.

Every verdict states its reason with the evidence inline, for example:

```
unused-imports 201/wk vs eslint-plugin-unused-imports 7,780,771/wk
```

Reasons, not scores. The output is designed to be readable in a screenshot,
because the screenshot is how the package spreads.

## 6. Surfaces

```bash
npx vetdeps                    # audit this project's lockfile
npx vetdeps unused-imports     # check one package before adding it
vetdeps install <pkgs...>      # vet, then delegate to the real package manager
vetdeps init                   # add the preinstall gate to package.json
vetdeps init --agent           # write the Claude Code / Cursor hook
vetdeps --ci                   # non-zero exit on critical
```

The preinstall gate and the agent hook are the entire strategy, and they are the
direct answer to why the twelve competitors flatlined. The gate fires on every
`npm install` in the project with no new human habit. The agent hook inspects Bash
commands matching an install of npm, pnpm, yarn or bun and blocks a critical
verdict before the agent runs it.

## 7. Non-negotiables

These are product positioning as much as engineering, and each one is a line in
the launch post.

1. **Zero runtime dependencies.** A supply chain security tool that ships its own
   dependency tree is a punchline. Node's built-in fetch, hand-rolled ANSI colour,
   hand-rolled argument parsing.
2. **Never leaks private package names.** Only packages that resolve to
   registry.npmjs.org are queried against public APIs. Anything resolving to a
   private registry is skipped silently. No company can adopt a security tool that
   transmits its internal module names to a third party.
3. **Zero telemetry.** No phone home, no analytics, no install-time ping. dotenv
   was punished by the community for less. Stated explicitly in the README.
4. **Fails open.** A registry outage, a rate limit or an offline laptop must never
   break an install. Warn and continue. Only `--strict` turns a failure to check
   into a failure to install.

## 8. Performance budget

The gate must be fast enough that nobody removes it. Target was under 2 seconds warm,
under 5 seconds cold.

**Measured 2026-08-22 on a real 550 package lockfile** (express, typescript, eslint,
webpack, jest, react, react-dom, vite):

| | Before the fix | After |
| --- | --- | --- |
| Cold | 56.7s | **2.07s** |
| Warm | 6.9s | **0.89s** |

The first measurement was 11x over budget and would have killed the product. Nobody
keeps a 57 second preinstall hook, and a deleted hook protects nobody. Three causes,
all found by measuring rather than reasoning:

1. Download counts were fetched for all 550 packages, including the 519 already in the
   bundled corpus. A corpus member can never produce a warning, so those requests could
   not change any verdict. Pure waste.
2. 175 of those were scoped names, which the bulk endpoint cannot batch, so they went
   out one request at a time.
3. The download and advisory loops were both sequential.

Advisories are still fetched for every package, corpus members included, because
popular packages are exactly the ones that get compromised. That is what happened to
chalk, debug, tinycolor and axios.

One subtlety found while fixing this: npm's downloads endpoint returns `null` for an
unknown package inside a multi-name batch, but 404s for the same package requested
alone. Filtering corpus members changed batch composition and exposed it, briefly
making a verdict depend on how packages were grouped. Both paths now record zero, and
a test pins the invariant.

How it gets there:

- Packages present in the bundled corpus need no network call at all, which covers
  the majority of a typical tree.
- OSV `querybatch` handles 100 packages per request. Measured 0.7 seconds for a
  batch round trip.
- The downloads API accepts up to 128 unscoped packages per request.
- Full packuments are fetched only for unknown packages, which are small by
  definition. Abbreviated manifests are 58% smaller than full ones and carry
  `hasInstallScript`.
- Disk cache at `~/.cache/vetdeps` with a TTL, so repeat runs are effectively
  instant.
- Bounded concurrency on all fetches, with backoff on 429.

## 9. Technology

- TypeScript, Node 20 or newer.
- Build with `tsc` only.
- Tests on the built-in `node:test` runner, so the dev surface stays small too.
- Library export dual ESM and CJS. CLI is ESM.

```
src/
  engine/    signals.ts  similarity.ts  score.ts  cache.ts
  sources/   osv.ts  registry.ts  downloads.ts
  surfaces/  cli.ts  guard.ts  agent-hook.ts
  data/      popular.json
```

## 10. Out of scope for v1

Stated explicitly so scope does not drift during implementation.

- No tarball download or source code analysis.
- No maintainer change detection.
- No MCP server. This is v1.1.
- No dashboard, no hosted service, no account, no paid tier.

Four checks that are right beat eight that are noisy.

## 11. Launch

The launch post leads with the verified finding rather than a pitch: three
documented AI hallucinated package names all return HTTP 200, so every guard built
on an existence check reports them as safe. Then the reputation table from section
2.3. Then one command the reader can run against their own repository.

The claim is concrete and independently checkable, which is what survives a
skeptical audience.

## 12. Open items

- npm publish requires `npm login`. The machine is currently unauthenticated,
  confirmed by `npm whoami` returning 401.
- Corpus source is resolved, see section 4.3. Remaining question is refresh cadence.
  Proposal: regenerate on every minor release, since a stale corpus degrades slowly
  rather than failing, and a package that just became popular is not a squat risk.
