# Changelog

## Unreleased

## 1.2.1 — 2026-12-30

### Changed

- The Intel GPU column in the Nodes table comes right after Ready, so narrow windows no longer hide it first

## 1.2.0 — 2026-12-30

### Added

- Choose the Prometheus namespace, service and port in the plugin's settings
- GPU Pods shows why pods failed, cannot be scheduled or keep restarting
- Power readings for GPUs that use the xe driver
- Links to pods, nodes and DaemonSets, and sortable, filterable tables

### Changed

- Requires Headlamp 0.33 or later
- The Nodes table has one Intel GPU column instead of two, so it stays visible on narrower screens
- Pages update by themselves; only Metrics still has a refresh button
- The Node page section is only loaded for nodes with an Intel GPU, and pods are polled instead of watched

### Fixed

- Every node showed the same power draw when nodes have identical hardware
- GPU counts showed shared slots instead of physical GPUs
- Allocation differed between pages and counted finished and monitoring pods
- Nodes with another vendor's GPU could be listed as Intel GPU nodes
- Integrated and discrete GPUs are told apart without custom node labels
- Missing permissions and timeouts were reported as "CRD not installed", or showed a loader forever
- Text and allocation bars were hard to read in the dark theme

## 1.1.0 — 2026-04-21

### Changed

- The Metrics page shows its heading while data loads

### Fixed

- Requests for GpuDevicePlugins and plugin pods time out after 2 seconds instead of blocking the page

## 1.0.0 — 2026-03-21

First stable release. Earlier versions are described in the
[GitHub releases](https://github.com/farhoodlabs/headlamp-intel-gpu-plugin/releases).
