/**
 * IntelGpuDataContext — the cluster data the plugin's pages share.
 *
 * Nodes and GpuDevicePlugins change rarely, so Headlamp watches them. Pods are polled:
 * GPU pods can be in any namespace, and a watch on every pod in a busy cluster gets an
 * event several times a second.
 */

import { K8s } from '@kinvolk/headlamp-plugin/lib';
import React, { createContext, useContext, useMemo } from 'react';
import { GpuDevicePluginResource } from './GpuDevicePluginResource';
import {
  filterGpuRequestingPods,
  filterIntelGpuNodes,
  filterIntelGpuPluginPods,
  getRawObject,
  GpuDevicePlugin,
  IntelGpuNode,
  IntelGpuPod,
} from './k8s';

export const POD_REFRESH_INTERVAL_MS = 30_000;

// ---------------------------------------------------------------------------
// Errors
// ---------------------------------------------------------------------------

function getErrorStatus(error: unknown): number | undefined {
  const status = (error as { status?: unknown } | null)?.status;
  return typeof status === 'number' ? status : undefined;
}

/** Says what could not be loaded and, for a permission problem, what to ask for. */
export function describeListError(resource: string, error: unknown): string {
  const status = getErrorStatus(error);
  if (status === 401 || status === 403) {
    return `You do not have permission to list ${resource}.`;
  }
  const detail = error instanceof Error ? error.message : String(error);
  return `Could not load ${resource}: ${detail}`;
}

// ---------------------------------------------------------------------------
// Hooks
// ---------------------------------------------------------------------------

interface ListResult<T> {
  items: T[];
  loading: boolean;
  error: string | null;
}

/** Nodes with an Intel GPU */
export function useIntelGpuNodes(): ListResult<IntelGpuNode> {
  const [nodes, error] = K8s.ResourceClasses.Node.useList();
  const items = useMemo(() => filterIntelGpuNodes((nodes ?? []).map(getRawObject)), [nodes]);
  return {
    items,
    loading: !nodes && !error,
    error: error ? describeListError('nodes', error) : null,
  };
}

/** GPU pods on one node */
export function useNodeGpuPods(nodeName: string, cluster?: string): ListResult<IntelGpuPod> {
  const [pods, error] = K8s.ResourceClasses.Pod.useList({
    cluster,
    fieldSelector: `spec.nodeName=${nodeName}`,
    refetchInterval: POD_REFRESH_INTERVAL_MS,
  });
  const items = useMemo(() => filterGpuRequestingPods((pods ?? []).map(getRawObject)), [pods]);
  return {
    items,
    loading: !pods && !error,
    error: error ? describeListError('pods', error) : null,
  };
}

// ---------------------------------------------------------------------------
// Context
// ---------------------------------------------------------------------------

/** "missing" means the API server says the CRD is not installed; any other failure is "error". */
export type CrdStatus = 'loading' | 'available' | 'missing' | 'error';

export interface IntelGpuContextValue {
  /** GpuDevicePlugin resources, usually one per GPU type or configuration */
  devicePlugins: GpuDevicePlugin[];
  crdStatus: CrdStatus;
  /** Why the GpuDevicePlugins could not be listed, when crdStatus is "error" */
  crdError: string | null;

  /** Nodes with an Intel GPU */
  gpuNodes: IntelGpuNode[];
  /** Pods requesting any Intel GPU resource, including monitoring-only ones */
  gpuPods: IntelGpuPod[];
  /** Pods of the device plugin's own DaemonSet */
  pluginPods: IntelGpuPod[];
  /** True if a GpuDevicePlugin or a device plugin pod was found */
  pluginInstalled: boolean;

  /** True until nodes and pods have either loaded or failed */
  loading: boolean;
  /** Why nodes or pods could not be listed */
  error: string | null;
}

const IntelGpuContext = createContext<IntelGpuContextValue | null>(null);

export function useIntelGpuContext(): IntelGpuContextValue {
  const ctx = useContext(IntelGpuContext);
  if (!ctx) {
    throw new Error('useIntelGpuContext must be used within an IntelGpuDataProvider');
  }
  return ctx;
}

function getCrdStatus(items: unknown[] | null, error: unknown): CrdStatus {
  if (error) return getErrorStatus(error) === 404 ? 'missing' : 'error';
  return items ? 'available' : 'loading';
}

export function IntelGpuDataProvider({ children }: { children: React.ReactNode }) {
  const nodes = useIntelGpuNodes();
  const [allPods, podError] = K8s.ResourceClasses.Pod.useList({
    refetchInterval: POD_REFRESH_INTERVAL_MS,
  });
  const [allPlugins, pluginError] = GpuDevicePluginResource.useList();

  const { gpuPods, pluginPods } = useMemo(() => {
    const pods = (allPods ?? []).map(getRawObject);
    return { gpuPods: filterGpuRequestingPods(pods), pluginPods: filterIntelGpuPluginPods(pods) };
  }, [allPods]);

  const devicePlugins = useMemo(
    () => (allPlugins ?? []).map(plugin => getRawObject(plugin) as GpuDevicePlugin),
    [allPlugins]
  );

  const crdStatus = getCrdStatus(allPlugins, pluginError);
  const loading = nodes.loading || (!allPods && !podError);
  const error =
    [nodes.error, podError && describeListError('pods', podError)].filter(Boolean).join(' ') ||
    null;

  const value = useMemo<IntelGpuContextValue>(
    () => ({
      devicePlugins,
      crdStatus,
      crdError: crdStatus === 'error' ? describeListError('GpuDevicePlugins', pluginError) : null,
      gpuNodes: nodes.items,
      gpuPods,
      pluginPods,
      pluginInstalled: devicePlugins.length > 0 || pluginPods.length > 0,
      loading,
      error,
    }),
    [devicePlugins, crdStatus, pluginError, nodes.items, gpuPods, pluginPods, loading, error]
  );

  return <IntelGpuContext.Provider value={value}>{children}</IntelGpuContext.Provider>;
}
