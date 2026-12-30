/** API objects shaped like the ones a cluster running the Intel GPU operator returns. */

import { IntelGpuContextValue } from '../api/IntelGpuDataContext';
import { ContainerSpec, GpuDevicePlugin, IntelGpuNode, IntelGpuPod, PodStatus } from '../api/k8s';

/** A node with one Arc A310 that the device plugin shares between 12 containers */
export function makeNode(name = 'gpu-node-1', overrides: Partial<IntelGpuNode> = {}): IntelGpuNode {
  const gpus = { 'gpu.intel.com/i915': '12', 'gpu.intel.com/monitoring': '1' };
  return {
    kind: 'Node',
    metadata: {
      name,
      uid: `uid-${name}`,
      creationTimestamp: '2026-01-01T00:00:00Z',
      labels: {
        'intel.feature.node.kubernetes.io/gpu': 'true',
        'gpu.intel.com/family': 'A_Series',
        'gpu.intel.com/device-id.0300-56a6.count': '1',
        'gpu.intel.com/device-id.0300-56a6.present': 'true',
      },
    },
    status: {
      capacity: { cpu: '16', ...gpus },
      allocatable: { cpu: '16', ...gpus },
      conditions: [{ type: 'Ready', status: 'True' }],
      nodeInfo: { osImage: 'Ubuntu', kernelVersion: '7.0.0', kubeletVersion: 'v1.36.5' },
    },
    ...overrides,
  };
}

export function makeContainer(name: string, resource = 'i915', amount = '1'): ContainerSpec {
  const resources = { [`gpu.intel.com/${resource}`]: amount };
  return { name, resources: { requests: resources, limits: resources } };
}

export const RUNNING: PodStatus = {
  phase: 'Running',
  conditions: [{ type: 'Ready', status: 'True' }],
};

/** The status a kubelet sets when the device plugin has no healthy GPU to give */
export const REJECTED: PodStatus = {
  phase: 'Failed',
  reason: 'UnexpectedAdmissionError',
  message: 'Pod was rejected: Allocate failed due to no healthy devices present',
};

export const UNSCHEDULABLE: PodStatus = {
  phase: 'Pending',
  conditions: [
    {
      type: 'PodScheduled',
      status: 'False',
      reason: 'Unschedulable',
      message: '0/3 nodes are available: 3 Insufficient gpu.intel.com/i915.',
    },
  ],
};

export function makePod(
  name = 'workload',
  {
    nodeName = 'gpu-node-1',
    status = RUNNING,
    containers = [makeContainer('main')],
    initContainers,
    labels,
  }: {
    nodeName?: string;
    status?: PodStatus;
    containers?: ContainerSpec[];
    initContainers?: ContainerSpec[];
    labels?: Record<string, string>;
  } = {}
): IntelGpuPod {
  return {
    kind: 'Pod',
    metadata: {
      name,
      namespace: 'default',
      uid: `uid-${name}`,
      labels,
      creationTimestamp: '2026-01-01T00:00:00Z',
    },
    spec: { nodeName, containers, initContainers },
    status,
  };
}

export function makeDevicePlugin(
  overrides: Partial<GpuDevicePlugin> = {}
): GpuDevicePlugin & { spec: NonNullable<GpuDevicePlugin['spec']> } {
  return {
    kind: 'GpuDevicePlugin',
    metadata: { name: 'discrete', uid: 'uid-plugin', creationTimestamp: '2026-01-01T00:00:00Z' },
    spec: {
      image: 'intel/intel-gpu-plugin:0.37.3',
      sharedDevNum: 12,
      preferredAllocationPolicy: 'balanced',
      enableMonitoring: true,
      bypathMode: 'single',
      logLevel: 4,
      nodeSelector: { 'node-role.kubernetes.io/gpu': 'true' },
    },
    status: {
      controlledDaemonSet: { name: 'intel-gpu-plugin-discrete', namespace: 'intel' },
      desiredNumberScheduled: 1,
      numberReady: 1,
      nodeNames: ['gpu-node-1'],
    },
    ...overrides,
  };
}

export function makeContext(overrides: Partial<IntelGpuContextValue> = {}): IntelGpuContextValue {
  return {
    devicePlugins: [],
    crdStatus: 'available',
    crdError: null,
    pluginInstalled: true,
    nodeError: null,
    podScope: 'complete',
    gpuNodes: [],
    gpuPods: [],
    pluginPods: [],
    loading: false,
    error: null,
    ...overrides,
  };
}
