# ADR 005: Watch Nodes and CRDs, Poll Pods

**Status**: Proposed

**Date**: 2026-12-30

**Deciders**: Pending team review

**Supersedes**: [ADR 002](002-dual-data-fetching.md); amends [ADR 001](001-react-context-state.md), [ADR 003](003-graceful-crd-degradation.md) and [ADR 004](004-native-view-integration.md)

---

## Context

An audit of v1.1.0 on a cluster with 6 nodes and about 340 pods found problems with how data was loaded:

- `Pod.useList({ namespace: '' })` watches every pod in the cluster. Headlamp reconnects a list watch whenever the list's `resourceVersion` advances, so a page opened about 40 WebSockets in 20 seconds.
- The provider was mounted on every Node page, and the check for an Intel GPU ran inside it. Nodes without a GPU caused the same load.
- GpuDevicePlugins and plugin pods were fetched once with `ApiProxy`, so they went stale while the rest updated. The Refresh button only refetched those two.
- The CRD request had its own `catch` for every failure. Missing permissions and timeouts were shown as "CRD not installed".

ADR 002 rejected a resource class for the CRD as complex and coupled to Headlamp's internals. `KubeObject` has since become the documented way to use a CRD in a plugin, and takes four static fields.

---

## Decision

1. **Nodes and GpuDevicePlugins** use `useList()` and are watched. They change rarely. GpuDevicePlugins get a `KubeObject` class, `GpuDevicePluginResource`.
2. **Pods** use `useList({ refetchInterval: 30_000 })`, which polls instead of watching. The device plugin's own pods are taken from the same list.
3. **Sections on Headlamp's pages** check the resource in `index.tsx` before mounting anything. The Node section lists only that node's pods, with a field selector, and does not use the shared provider.
4. **The Metrics page** does not use the provider either.
5. **Errors** keep their HTTP status. Only a 404 means the CRD is not installed. A list that fails counts as loaded, so its error is shown with whatever did load.

---

## Consequences

- ✅ Pages of nodes and pods without an Intel GPU cause no requests
- ✅ One way of loading for all resources, with Headlamp's caching and multi-cluster support
- ✅ Pages update by themselves, so they need no Refresh button
- ✅ Users see which permission is missing
- ⚠️ Pods can be up to 30 seconds out of date
- ⚠️ `refetchInterval` needs Headlamp 0.30 or later
- ⚠️ Headlamp retries a failed list for about 7 seconds, so "CRD not installed" appears after a delay. The pages show nodes and pods meanwhile.

---

## Alternatives Considered

1. **Keep watching all pods** — Rejected. The load grows with the whole cluster's activity, not with the number of GPU pods.

2. **Watch only GPU pods** — Not possible. Kubernetes has no field selector for resource requests.

3. **Watch pods per GPU node** — Rejected for now. It needs one watch per node, and misses pods that are not scheduled yet, which are the ones worth showing.

---

## Changelog

| Date | Change |
|------|--------|
| 2026-12-30 | Proposed |
