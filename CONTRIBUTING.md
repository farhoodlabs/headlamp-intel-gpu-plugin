# Contributing

Contributions are welcome! Please follow these guidelines.

## Development Setup

Use Node.js 22.13 or later and the pnpm version in `package.json`. The example uses
Corepack with Node 22. If your Node distribution omits Corepack, install the pinned
pnpm version with `npm install --global pnpm@10.34.10` instead.

```bash
git clone https://github.com/farhoodlabs/headlamp-intel-gpu-plugin.git
cd headlamp-intel-gpu-plugin
nvm use
corepack enable pnpm
pnpm install --frozen-lockfile
pnpm start
```

Commit `pnpm-lock.yaml` with dependency changes. Keep Vitest and its V8 coverage
provider on the same version. The Headlamp SDK includes optional tools that this
plugin does not run. The pnpm overrides omit Storybook, the SDK test runner and
the old translation parser. We use Vitest directly and extract literal `t()` calls
with TypeScript. Run `pnpm run i18n` after editing UI strings and translate new keys.

The SDK build uses the process, buffer and stream polyfills. The patch removes
the unused crypto alias from both module formats of `node-stdlib-browser` so its
unused dependency can be omitted. Review the patch and overrides on SDK upgrades.
CI audits the entire lockfile, including build tools, without an advisory allowlist.

## Before Submitting a PR

```bash
pnpm run audit
pnpm run i18n --check
pnpm run tsc                  # TypeScript type check
pnpm run lint                 # ESLint
pnpm run format:check         # Prettier
pnpm run test:coverage        # All tests must pass, with coverage above the thresholds
pnpm run validate:artifacthub # ArtifactHub metadata matches package.json
```

## Code Style

- TypeScript strict mode (no `any`)
- Functional React components only
- All UI from `@kinvolk/headlamp-plugin/lib/CommonComponents`
- Tests with vitest + @testing-library/react

## Pull Requests

Open pull requests against `main`; there are no other long-lived branches. The `topology-hygiene`
check must pass before merging: it keeps cluster-internal service names out of this public repository.
Add a line under **Unreleased** in [CHANGELOG.md](CHANGELOG.md) for anything a user would notice.

## Releases

Run **Release** on `main` with the new version number. Leave `dry_run` checked to
test the package, release notes and Artifact Hub metadata without publishing.
To publish, run it again with `dry_run` unchecked. Follow the link in the job
summary to open the version pull request. Artifact Hub lists the release after
that pull request is merged.

## Commit Messages

Use conventional commit format:
- `feat:` new features
- `fix:` bug fixes
- `chore:` maintenance
- `docs:` documentation
