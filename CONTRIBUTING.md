# Contributing

Use Node 22.13+ and pnpm 11.25.0. Fork the repository and work on a focused branch. Run these checks from its root.

```sh
pnpm install --frozen-lockfile
pnpm lint
pnpm typecheck
pnpm test
pnpm build
pnpm exec playwright install chromium
pnpm e2e
```

The browser test launches the bundled demo on loopback port 4789 and regenerates docs/demo.png. CHROMIUM can specify a system executable. Review screenshot changes before committing. Live tests skip without Docker or the required cached image. To enable the exec integration test, pre-pull node:22-alpine on a disposable local engine. The test starts a listener in one temporary container and removes it in a finally block.

For a rule, add a collector and stable ID in packages/core. Document evidence, confidence, limitations and a safe recommendation in RULES.md. Test both a match and a counterexample. Use sanitized fixtures only. Explain platform coverage and skipped tests in your PR.

## Maintainers

Before release, verify npm namespace ownership, the package contents, platform CI and the GitHub npm environment's reviewer protections. Configure npm trusted publishing for swarupcs/networkexplain, release.yml and environment npm. A first publication may require separate npm setup. Enable the repository variable NPM_RELEASE_ENABLED only after authorization. The workflow checks the version tag against package.json, requires CI and uses OIDC provenance. Never commit a token.
