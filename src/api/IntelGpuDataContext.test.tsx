import { K8s } from '@kinvolk/headlamp-plugin/lib';
import { render, renderHook } from '@testing-library/react';
import React from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import DevicePluginsPage from '../components/DevicePluginsPage';
import NodesPage from '../components/NodesPage';
import OverviewPage from '../components/OverviewPage';
import { makeContainer, makeDevicePlugin, makeNode, makePod } from '../test/fixtures';
import { GpuCluster } from './cluster';
import { GpuDevicePluginResource } from './GpuDevicePluginResource';
import {
  describeListError,
  DevicePluginsProvider,
  GpuPodsProvider,
  IntelGpuDataProvider,
  POD_REFRESH_INTERVAL_MS,
  useIntelGpuContext,
  useNodeGpuPods,
} from './IntelGpuDataContext';

vi.mock('@kinvolk/headlamp-plugin/lib/CommonComponents', () => import('../test/commonComponents'));
const { useNodes, usePods, usePlugins } = vi.hoisted(() => ({
  useNodes: vi.fn(),
  usePods: vi.fn(),
  usePlugins: vi.fn(),
}));

vi.mock('@kinvolk/headlamp-plugin/lib', () => ({
  K8s: {
    ResourceClasses: { Node: { useList: useNodes }, Pod: { useList: usePods } },
    cluster: { KubeObject: class {}, getAllowedNamespaces: vi.fn(() => []) },
    useSelectedClusters: () => ['main'],
  },
}));

/** Headlamp wraps API objects in classes that hold the JSON in jsonData */
const wrap = (...items: unknown[]) => items.map(jsonData => ({ jsonData }));
const apiError = (status: number, message = 'boom') =>
  Object.assign(new Error(message), { status });

function renderContext() {
  return renderHook(() => useIntelGpuContext(), { wrapper: IntelGpuDataProvider }).result.current;
}

beforeEach(() => {
  vi.clearAllMocks();
  Object.assign(GpuDevicePluginResource, { useList: usePlugins });
  useNodes.mockReturnValue([[], null]);
  usePods.mockReturnValue([[], null]);
  usePlugins.mockReturnValue([[], null]);
});

describe('useIntelGpuContext', () => {
  it('throws when used outside the provider', () => {
    const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {});
    expect(() => renderHook(() => useIntelGpuContext())).toThrow(
      'useIntelGpuContext must be used within an IntelGpuDataProvider'
    );
    consoleError.mockRestore();
  });
});

describe('IntelGpuDataProvider', () => {
  it('renders children', () => {
    const { getByText } = render(<IntelGpuDataProvider>child</IntelGpuDataProvider>);
    expect(getByText('child')).toBeInTheDocument();
  });

  it('sorts cluster objects into GPU nodes, GPU pods and plugin pods', () => {
    const daemonPod = makePod('intel-gpu-plugin-x', {
      labels: { app: 'intel-gpu-plugin' },
      containers: [{ name: 'c' }],
    });
    useNodes.mockReturnValue([wrap(makeNode(), { metadata: { name: 'cpu-only' } }), null]);
    usePods.mockReturnValue([
      wrap(makePod(), daemonPod, makePod('web', { containers: [{ name: 'c' }] })),
      null,
    ]);
    usePlugins.mockReturnValue([wrap(makeDevicePlugin()), null]);

    const context = renderContext();
    expect(context.gpuNodes.map(n => n.metadata.name)).toEqual(['gpu-node-1']);
    expect(context.gpuPods.map(p => p.metadata.name)).toEqual(['workload']);
    expect(context.pluginPods.map(p => p.metadata.name)).toEqual(['intel-gpu-plugin-x']);
    expect(context.devicePlugins.map(p => p.metadata.name)).toEqual(['discrete']);
    expect(context).toMatchObject({
      crdStatus: 'available',
      pluginInstalled: true,
      loading: false,
      error: null,
    });
  });

  it('polls pods instead of watching every pod in the cluster', () => {
    renderContext();
    expect(usePods).toHaveBeenCalledWith({ refetchInterval: POD_REFRESH_INTERVAL_MS });
  });

  it('is loading until nodes and pods arrive, without waiting for the CRD', () => {
    useNodes.mockReturnValue([null, null]);
    expect(renderContext().loading).toBe(true);

    useNodes.mockReturnValue([[], null]);
    usePlugins.mockReturnValue([null, null]);
    expect(renderContext()).toMatchObject({ loading: false, crdStatus: 'loading' });
  });

  it('stops loading and explains when nodes or pods cannot be listed', () => {
    useNodes.mockReturnValue([null, apiError(403, 'nodes is forbidden')]);
    usePods.mockReturnValue([null, apiError(500)]);
    expect(renderContext()).toMatchObject({
      loading: false,
      error: 'You do not have permission to list nodes. Could not load pods: boom',
    });
  });

  it.each([
    [404, 'missing', null],
    [403, 'error', 'You do not have permission to list GpuDevicePlugins.'],
    [503, 'error', 'Could not load GpuDevicePlugins: boom'],
  ])('HTTP %i on the CRD means %s', (status, crdStatus, crdError) => {
    usePlugins.mockReturnValue([null, apiError(status)]);
    expect(renderContext()).toMatchObject({ crdStatus, crdError, error: null });
  });
});

describe('useNodeGpuPods', () => {
  it("asks only for one node's pods", () => {
    const other = makePod('web', { containers: [{ name: 'c' }] });
    const exporter = makePod('exporter', { containers: [makeContainer('c', 'monitoring')] });
    usePods.mockReturnValue([wrap(makePod(), exporter, other), null]);

    const { result } = renderHook(() => useNodeGpuPods('gpu-node-1', 'main'));
    expect(usePods).toHaveBeenCalledWith({
      cluster: 'main',
      fieldSelector: 'spec.nodeName=gpu-node-1',
      refetchInterval: POD_REFRESH_INTERVAL_MS,
    });
    expect(result.current.items.map(p => p.metadata.name)).toEqual(['workload', 'exporter']);
    expect(K8s.ResourceClasses.Node.useList).not.toHaveBeenCalled();
  });
});

describe('describeListError', () => {
  it('handles errors that are not Error objects', () => {
    expect(describeListError('pods', 'offline')).toBe('Could not load pods: offline');
  });
});

it('does not claim free slots or recommend installation on a denied Pod list', () => {
  useNodes.mockReturnValue([wrap(makeNode()), null]);
  usePods.mockReturnValue([null, apiError(403)]);
  usePlugins.mockReturnValue([null, apiError(404)]);
  const page = render(
    <IntelGpuDataProvider>
      <OverviewPage />
      <NodesPage />
    </IntelGpuDataProvider>
  );
  expect(page.queryByText('Free slots')).toBeNull();
  expect(page.queryByText('Plugin Not Detected')).toBeNull();
  expect(page.queryByText('0/12 (0%)')).toBeNull();
  expect(page.queryByText('None')).toBeNull();
  expect(page.getByText('GPU (i915) allocatable')).toBeInTheDocument();
});
it('marks a successful namespace subset as incomplete', () => {
  useNodes.mockReturnValue([wrap(makeNode()), null]);
  vi.mocked(K8s.cluster.getAllowedNamespaces).mockReturnValueOnce(['demo']);
  const page = render(
    <IntelGpuDataProvider>
      <OverviewPage />
    </IntelGpuDataProvider>
  );
  expect(page.getByText('Limited visibility')).toBeInTheDocument();
  expect(page.queryByText('Free slots')).toBeNull();
});
it('isolates identical node names by cluster and sends links to their owner', () => {
  useNodes.mockReturnValue([wrap(makeNode()), null]);
  usePods.mockImplementation(({ cluster }) => [
    wrap(
      makePod(cluster, {
        containers: [makeContainer('app', 'i915', cluster === 'alpha' ? '1' : '2')],
      })
    ),
    null,
  ]);
  const page = render(
    <>
      {['alpha', 'beta'].map(c => (
        <GpuCluster.Provider value={c} key={c}>
          <IntelGpuDataProvider>
            <NodesPage />
          </IntelGpuDataProvider>
        </GpuCluster.Provider>
      ))}
    </>
  );
  for (const c of ['alpha', 'beta']) {
    expect(useNodes).toHaveBeenCalledWith({ cluster: c });
    expect(usePlugins).toHaveBeenCalledWith({ cluster: c });
    expect(page.getByRole('link', { name: c })).toHaveAttribute('data-cluster', c);
  }
  expect(page.getAllByText('1/12 (8%)')).toHaveLength(2);
  expect(page.getAllByText('2/12 (17%)')).toHaveLength(2);
});
it('subscribes only to pods on the Pods route', () => {
  render(<GpuPodsProvider>pods</GpuPodsProvider>);
  expect(usePods).toHaveBeenCalled();
  expect(useNodes).not.toHaveBeenCalled();
  expect(usePlugins).not.toHaveBeenCalled();
});
it('renders CRDs independently of node and pod loading', () => {
  usePlugins.mockReturnValue([wrap(makeDevicePlugin()), null]);
  usePods.mockReturnValue([null, null]);
  const page = render(
    <DevicePluginsProvider>
      <DevicePluginsPage />
    </DevicePluginsProvider>
  );
  expect(page.getByText('GpuDevicePlugin: discrete')).toBeInTheDocument();
  expect(useNodes).not.toHaveBeenCalled();
});

it('keeps valid cards when a CR has no configuration', () => {
  usePlugins.mockReturnValue([wrap({ metadata: { name: 'minimal' } }, makeDevicePlugin()), null]);
  const page = render(
    <IntelGpuDataProvider>
      <OverviewPage />
      <DevicePluginsPage />
    </IntelGpuDataProvider>
  );
  expect(page.getByText(/Configuration unavailable/)).toBeInTheDocument();
  expect(page.getByText('GpuDevicePlugin: discrete')).toBeInTheDocument();
});
