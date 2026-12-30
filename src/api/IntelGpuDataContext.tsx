/**
 * IntelGpuDataContext — the cluster data the plugin's pages share.
 *
 * Nodes and GpuDevicePlugins change rarely, so Headlamp watches them. Pods are polled:
 * GPU pods can be in any namespace, and a watch on every pod in a busy cluster gets an
 * event several times a second.
 */

import { K8s } from '@kinvolk/headlamp-plugin/lib';
import React, { createContext, useContext, useMemo } from 'react';
import { english, Translate, useT } from '../i18n';
import { useGpuCluster } from './cluster';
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
export function describeListError(
  resource: string,
  error: unknown,
  t: Translate = english
): string {
  const status = getErrorStatus(error);
  if (status === 401 || status === 403) {
    return t('You do not have permission to list {{resource}}.', { resource });
  }
  const detail = error instanceof Error ? error.message : String(error);
  return t('Could not load {{resource}}: {{detail}}', { resource, detail });
}

// ---------------------------------------------------------------------------
// Hooks
// ---------------------------------------------------------------------------

interface ListResult<T> {
  restricted?: boolean;
  items: T[];
  loading: boolean;
  error: string | null;
}

/** Nodes with an Intel GPU */
export function useIntelGpuNodes(): ListResult<IntelGpuNode> {
  const t = useT();
  const cluster = useGpuCluster();
  const [nodes, error] = K8s.ResourceClasses.Node.useList({ cluster });
  const items = useMemo(() => filterIntelGpuNodes((nodes ?? []).map(getRawObject)), [nodes]);
  return {
    items,
    loading: !nodes && !error,
    error: error ? describeListError('nodes', error, t) : null,
  };
}

/** GPU pods on one node */
export function useNodeGpuPods(nodeName: string, cluster?: string): ListResult<IntelGpuPod> {
  const t = useT();
  const [pods, error] = K8s.ResourceClasses.Pod.useList({
    cluster,
    fieldSelector: `spec.nodeName=${nodeName}`,
    refetchInterval: POD_REFRESH_INTERVAL_MS,
  });
  const items = useMemo(() => filterGpuRequestingPods((pods ?? []).map(getRawObject)), [pods]);
  return {
    items,
    loading: !pods && !error,
    restricted: K8s.cluster.getAllowedNamespaces(cluster).length > 0,
    error: error ? describeListError('pods', error, t) : null,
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
  podScope: 'complete' | 'restricted' | 'unavailable';
  nodeError: string | null;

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

type Children = { children: React.ReactNode };

function usePodData() {
  const t = useT();
  const cluster = useGpuCluster();
  const result = K8s.ResourceClasses.Pod.useList({
    cluster,
    refetchInterval: POD_REFRESH_INTERVAL_MS,
  });
  const [allPods, error] = result;
  const restricted = K8s.cluster.getAllowedNamespaces(cluster).length > 0;
  const loading = !error && (!allPods || result.isLoading);
  const podScope: IntelGpuContextValue['podScope'] =
    error || loading ? 'unavailable' : restricted ? 'restricted' : 'complete';
  const pods = useMemo(() => (allPods ?? []).map(getRawObject), [allPods]);
  return {
    pods,
    podScope,
    loading: Boolean(loading),
    error: error ? describeListError('pods', error, t) : null,
  };
}

function usePluginData() {
  const t = useT();
  const cluster = useGpuCluster();
  const [allPlugins, pluginError] = GpuDevicePluginResource.useList({ cluster });
  const devicePlugins = useMemo(
    () => (allPlugins ?? []).map(plugin => getRawObject(plugin) as GpuDevicePlugin),
    [allPlugins]
  );
  const crdStatus = getCrdStatus(allPlugins, pluginError);
  return {
    devicePlugins,
    crdStatus,
    crdError: crdStatus === 'error' ? describeListError('GpuDevicePlugins', pluginError, t) : null,
  };
}

type PluginData = ReturnType<typeof usePluginData>;
const noPlugins: PluginData = { devicePlugins: [], crdStatus: 'loading', crdError: null };

function PodDataProvider({
  children,
  plugins = noPlugins,
  nodes,
  daemonOnly,
}: Children & {
  plugins?: PluginData;
  nodes?: ListResult<IntelGpuNode>;
  daemonOnly?: boolean;
}) {
  const { pods, ...state } = usePodData();
  const gpuPods = useMemo(
    () => (daemonOnly ? [] : filterGpuRequestingPods(pods)),
    [daemonOnly, pods]
  );
  const needDaemonPods = plugins !== noPlugins;
  const pluginPods = useMemo(
    () => (needDaemonPods ? filterIntelGpuPluginPods(pods) : []),
    [needDaemonPods, pods]
  );
  const value: IntelGpuContextValue = {
    ...plugins,
    ...state,
    gpuPods,
    pluginPods,
    gpuNodes: nodes?.items ?? [],
    nodeError: nodes?.error ?? null,
    pluginInstalled: plugins.devicePlugins.length > 0 || pluginPods.length > 0,
    loading: Boolean(nodes?.loading || state.loading),
    error: [nodes?.error, state.error].filter(Boolean).join(' ') || null,
  };
  return <IntelGpuContext.Provider value={value}>{children}</IntelGpuContext.Provider>;
}

export function IntelGpuDataProvider({ children }: Children) {
  const nodes = useIntelGpuNodes();
  const plugins = usePluginData();
  return (
    <PodDataProvider nodes={nodes} plugins={plugins}>
      {children}
    </PodDataProvider>
  );
}

export function DevicePluginsProvider({ children }: Children) {
  const plugins = usePluginData();
  return (
    <PodDataProvider plugins={plugins} daemonOnly>
      {children}
    </PodDataProvider>
  );
}

export function GpuPodsProvider({ children }: Children) {
  return <PodDataProvider>{children}</PodDataProvider>;
}
