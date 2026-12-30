# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Project

Headlamp plugin for Intel GPU device plugin visibility and monitoring. Read-only — monitors GpuDevicePlugin CRDs, GPU-capable nodes, pods requesting Intel GPU resources, and power draw via Prometheus. No cluster write operations.

- **Plugin name**: `intel-gpu`
- **Target**: Headlamp >= v0.33.0 (first with `ConfigStore`)
- **Data sources**: GpuDevicePlugin CRDs (`deviceplugin.intel.com/v1`), Nodes, Pods (all namespaces), Prometheus (node-exporter i915 and xe hwmon)
- **Reference plugin**: `../headlamp-kube-vip-plugin`

## Commands

```bash
pnpm install --frozen-lockfile
pnpm run audit
pnpm run i18n --check
pnpm start          # dev server with hot reload
pnpm run build      # production build
pnpm run package    # package for headlamp
pnpm run tsc        # TypeScript type check (no emit)
pnpm run lint       # ESLint
pnpm run lint:fix   # ESLint with auto-fix
pnpm run format     # Prettier write
pnpm run format:check # Prettier check
pnpm test           # vitest run
pnpm run test:watch # vitest watch mode
pnpm run test:coverage        # vitest with coverage thresholds, as in CI
pnpm run validate:artifacthub # ArtifactHub metadata matches package.json
```

All tests and `tsc` must pass before committing. Add user-visible changes under **Unreleased** in `CHANGELOG.md`.

## Architecture

```
src/
├── index.tsx                          # Registrations: sidebar, routes, detail sections, Nodes column, settings
├── api/
│   ├── k8s.ts                         # Types and pure helpers: detection, GPU counts, allocation, pod problems
│   ├── GpuDevicePluginResource.ts     # KubeObject class for the CRD
│   ├── IntelGpuDataContext.tsx        # Hooks and shared provider for the plugin's pages
│   ├── metrics.ts                     # GPU power from Prometheus
│   └── pluginConfig.ts                # Settings (ConfigStore) and Prometheus candidates
├── components/
│   ├── OverviewPage.tsx, DevicePluginsPage.tsx, NodesPage.tsx, PodsPage.tsx, MetricsPage.tsx
│   ├── NodeDetailSection.tsx, PodDetailSection.tsx   # On Headlamp's own Node and Pod pages
│   ├── SettingsPage.tsx               # Settings → Plugins → intel-gpu
│   ├── integrations/NodeColumns.tsx   # "Intel GPU" column in the native Nodes table
│   └── common/                        # Links, bars, labels, messages
└── test/                              # Component stubs and fixtures shared by the tests
```

## Data flow

- Nodes and GpuDevicePlugins: `useList()`, watched.
- Pods: `useList({ refetchInterval })`, polled. Never watch all pods; busy clusters send several events a second.
- Detail sections: check the resource in `index.tsx` before mounting, and list only that node's pods.
- Errors keep their HTTP status. Only a 404 means "CRD not installed".

See `docs/architecture/adr/005-watch-crds-poll-pods.md`. Without the CRD, GPU nodes and pods are still shown.

## Things that are easy to get wrong

- **Slots are not GPUs.** Node capacity is physical GPUs × `sharedDevNum`. Use `getNodeGpuCount` and `getNodeGpuSlots`.
- **Allocation** has one implementation, `getGpuAllocation`. Use it everywhere.
- **`gpu.intel.com/monitoring`** gives access to metrics. It does not take up a GPU.
- **Prometheus `chip` labels** are PCI paths and repeat across identical nodes. Always combine them with `instance`.
- **GPU type** comes from PCI ids. NFD's `B_Series` family covers discrete and integrated GPUs.

## Key constants (src/api/k8s.ts)

- API group: `deviceplugin.intel.com`
- API version: `v1`
- GPU resources: `gpu.intel.com/i915`, `gpu.intel.com/xe`, `gpu.intel.com/millicores`, `gpu.intel.com/memory.max`
- Resource prefix: `gpu.intel.com/`
- Node labels: `intel.feature.node.kubernetes.io/gpu`, `gpu.intel.com/device-id.<class>-<id>.count` (NFD); `node-role.kubernetes.io/gpu` and `igpu` only refine the type
- Device plugin pods: label `app=intel-gpu-plugin`
- Prometheus services: `kube-prometheus-stack-prometheus`, `prometheus-operated`, `prometheus` (monitoring namespace, port 9090) — configurable via plugin settings (see `src/api/pluginConfig.ts`)

## Code conventions

- Functional React components only — no class components
- All imports from `@kinvolk/headlamp-plugin/lib` and `@kinvolk/headlamp-plugin/lib/CommonComponents`
- No additional UI libraries (no MUI direct imports, no Ant Design, etc.)
- TypeScript strict mode — no `any`, use `unknown` + type guards at API boundaries
- `IntelGpuDataProvider` wraps the pages that need shared data in `index.tsx`; Metrics and the detail sections do not use it
- Headlamp does not define `--mui-palette-*` CSS variables. Inherit colours (`inherit`, `currentColor`, `opacity`) or let CommonComponents supply them
- A route's `name` is the browser title and what `<Link routeName>` looks up
- Tests: vitest + @testing-library/react, mock with `vi.mock('@kinvolk/headlamp-plugin/lib', ...)`
- `vitest.setup.ts` provides a spec-compliant `localStorage` shim for Node 22+ compatibility

## Testing

Stubs for `CommonComponents` and fixtures live in `src/test/`:

```typescript
vi.mock('@kinvolk/headlamp-plugin/lib/CommonComponents', () => import('../test/commonComponents'));
vi.mock('../api/IntelGpuDataContext', () => ({ useIntelGpuContext: vi.fn() }));

vi.mocked(useIntelGpuContext).mockReturnValue(makeContext({ gpuNodes: [makeNode()] }));
```
