# Security Policy

## Reporting a vulnerability in vetdeps

Please do not open a public issue for a security problem in `vetdeps` itself.

Use GitHub's private reporting:

[**Report a vulnerability privately**](https://github.com/Tisankan-dev/vetdeps/security/advisories/new)

Or email **tisankanvc@gmail.com** with `vetdeps security` in the subject line.

Please include what you found, how to reproduce it, and what an attacker could do with it. You will get an acknowledgement within 72 hours.

## Reporting a malicious package on npm

That is not a `vetdeps` vulnerability and it is not something this project can fix. Report it directly:

- npm: <https://www.npmjs.com/support>
- OpenSSF malicious packages: <https://github.com/ossf/malicious-packages>

Once an advisory lands in OSV with a `MAL-` identifier, `vetdeps` picks it up automatically with no release needed.

## What vetdeps does with your data

Nothing leaves your machine except package names that are already public.

- **No telemetry.** No analytics, no phone home, no install ping.
- **Only public package names are queried.** Anything resolving to a registry other than `registry.npmjs.org` is skipped entirely and never sent to any public API. Your internal module names stay internal.
- **The queried endpoints** are `registry.npmjs.org`, `api.npmjs.org` and `api.osv.dev`. Nothing else.
- **The cache** at `~/.cache/vetdeps` holds public registry metadata only.

## Scope

In scope: anything that lets `vetdeps` execute unintended code, leak private package names, or report a malicious package as safe.

Out of scope: a false positive or a missed detection. Those are real defects and matter a lot, but they go in public issues so the reasoning is visible. Use the [false positive](https://github.com/Tisankan-dev/vetdeps/issues/new?template=false_positive.yml) or [missed detection](https://github.com/Tisankan-dev/vetdeps/issues/new?template=missed_detection.yml) template.
