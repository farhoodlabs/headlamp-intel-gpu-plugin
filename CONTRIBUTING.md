# Contributing

Contributions are welcome! Please follow these guidelines.

## Development Setup

You need Node.js 22 or later; `.nvmrc` pins the version CI uses.

```bash
nvm use
git clone https://github.com/farhoodlabs/headlamp-intel-gpu-plugin.git
cd headlamp-intel-gpu-plugin
npm install
npm start
```

## Before Submitting a PR

```bash
npm run tsc                  # TypeScript type check
npm run lint                 # ESLint
npm run format:check         # Prettier
npm run test:coverage        # All tests must pass, with coverage above the thresholds
npm run validate:artifacthub # ArtifactHub metadata matches package.json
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

Run the **Release** workflow with the new version number. It publishes the GitHub release and links to
a pull request that updates the version. ArtifactHub lists the release after that is merged.

## Commit Messages

Use conventional commit format:
- `feat:` new features
- `fix:` bug fixes
- `chore:` maintenance
- `docs:` documentation
