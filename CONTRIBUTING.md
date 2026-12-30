# Contributing

Contributions are welcome! Please follow these guidelines.

## Development Setup

You need Node.js 22 to 25; `.nvmrc` pins the version CI uses. Headlamp's plugin CLI does not start on
Node 26 yet ([#111](https://github.com/privilegedescalation/headlamp-intel-gpu-plugin/issues/111)).

```bash
nvm use
git clone https://github.com/privilegedescalation/headlamp-intel-gpu-plugin.git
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

## Commit Messages

Use conventional commit format:
- `feat:` new features
- `fix:` bug fixes
- `chore:` maintenance
- `docs:` documentation
