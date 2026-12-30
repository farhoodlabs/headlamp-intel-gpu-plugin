/**
 * Unit tests for Intel GPU k8s helper functions.
 */

import { describe, expect, it } from 'vitest';
import {
  makeContainer,
  makeDevicePlugin,
  makeNode as makeSharedGpuNode,
  makePod,
  REJECTED,
  RUNNING,
  UNSCHEDULABLE,
} from '../test/fixtures';
import {
  filterGpuRequestingPods,
  filterIntelGpuNodes,
  formatAge,
  formatGpuCount,
  formatGpuResourceName,
  formatGpuType,
  getAllocationPercent,
  getGpuAllocation,
  getGpuContainers,
  getGpuResourceRows,
  getNodeGpuCount,
  getNodeGpuSlots,
  getNodeGpuType,
  getPodGpuRequests,
  getPodProblem,
  getPodRestarts,
  getRawObject,
  INTEL_GPU_NODE_LABEL,
  INTEL_GPU_RESOURCE,
  INTEL_GPU_XE_RESOURCE,
  type IntelGpuNode,
  type IntelGpuPod,
  isGpuRequestingPod,
  isGpuWorkloadPod,
  isIntelGpuNode,
  isNodeReady,
  parseQuantity,
  pluginStatusText,
  pluginStatusToStatus,
} from './k8s';

// ---------------------------------------------------------------------------
// Test helpers
// ---------------------------------------------------------------------------

function makeNode(overrides: Record<string, unknown> = {}): IntelGpuNode {
  return {
    apiVersion: 'v1',
    kind: 'Node',
    metadata: { name: 'test-node' },
    status: {},
    ...overrides,
  };
}

function makeGpuNode(type: 'discrete' | 'integrated' | 'generic' = 'discrete'): IntelGpuNode {
  const labels: Record<string, string> = {};
  if (type === 'discrete') labels['node-role.kubernetes.io/gpu'] = 'true';
  if (type === 'integrated') labels['node-role.kubernetes.io/igpu'] = 'true';
  if (type === 'generic') labels[INTEL_GPU_NODE_LABEL] = 'true';

  return {
    apiVersion: 'v1',
    kind: 'Node',
    metadata: { name: 'gpu-node', labels },
    status: {
      capacity: { [INTEL_GPU_RESOURCE]: '2' },
      allocatable: { [INTEL_GPU_RESOURCE]: '2' },
      conditions: [{ type: 'Ready', status: 'True' }],
    },
  };
}

function makeGpuPod(gpuResourceKey: string = INTEL_GPU_RESOURCE, amount = '1'): IntelGpuPod {
  return {
    apiVersion: 'v1',
    kind: 'Pod',
    metadata: { name: 'gpu-pod', namespace: 'default' },
    spec: {
      nodeName: 'gpu-node',
      containers: [
        {
          name: 'workload',
          resources: {
            requests: { [gpuResourceKey]: amount },
            limits: { [gpuResourceKey]: amount },
          },
        },
      ],
    },
    status: { phase: 'Running' },
  };
}

// ---------------------------------------------------------------------------
// isIntelGpuNode
// ---------------------------------------------------------------------------

describe('isIntelGpuNode', () => {
  it('returns true for nodes with discrete GPU label', () => {
    const node = makeGpuNode('discrete');
    expect(isIntelGpuNode(node)).toBe(true);
  });

  it('returns true for nodes with integrated GPU label', () => {
    const node = makeGpuNode('integrated');
    expect(isIntelGpuNode(node)).toBe(true);
  });

  it('returns true for nodes with generic Intel GPU label', () => {
    const node = makeGpuNode('generic');
    expect(isIntelGpuNode(node)).toBe(true);
  });

  it('returns true for nodes where NFD labelled a device id', () => {
    const labels = { 'gpu.intel.com/device-id.0300-56a6.present': 'true' };
    expect(isIntelGpuNode(makeNode({ metadata: { name: 'n', labels } }))).toBe(true);
  });

  it("returns false for another vendor's node with a GPU role label", () => {
    const node = makeNode({
      metadata: { name: 'nvidia', labels: { 'node-role.kubernetes.io/gpu': 'true' } },
      status: { capacity: { 'nvidia.com/gpu': '2' } },
    });
    expect(isIntelGpuNode(node)).toBe(false);
  });

  it('returns true for nodes with gpu.intel.com/* in capacity', () => {
    const node = makeNode({
      status: { capacity: { 'gpu.intel.com/i915': '1' } },
    });
    expect(isIntelGpuNode(node)).toBe(true);
  });

  it('returns false for nodes with no GPU labels or resources', () => {
    const node = makeNode({
      metadata: { name: 'regular-node', labels: {} },
      status: { capacity: { cpu: '8', memory: '16Gi' } },
    });
    expect(isIntelGpuNode(node)).toBe(false);
  });

  it('returns false for null/undefined', () => {
    expect(isIntelGpuNode(null)).toBe(false);
    expect(isIntelGpuNode(undefined)).toBe(false);
  });
});

// ---------------------------------------------------------------------------
// filterIntelGpuNodes
// ---------------------------------------------------------------------------

describe('filterIntelGpuNodes', () => {
  it('filters out non-GPU nodes', () => {
    const gpuNode = makeGpuNode('discrete');
    const regularNode = makeNode({ metadata: { name: 'regular' } });
    const result = filterIntelGpuNodes([gpuNode, regularNode]);
    expect(result).toHaveLength(1);
    expect(result[0].metadata.name).toBe('gpu-node');
  });

  it('handles empty array', () => {
    expect(filterIntelGpuNodes([])).toHaveLength(0);
  });
});

// ---------------------------------------------------------------------------
// getNodeGpuType
// ---------------------------------------------------------------------------

describe('getNodeGpuType', () => {
  it('returns discrete for GPU node role label', () => {
    expect(getNodeGpuType(makeGpuNode('discrete'))).toBe('discrete');
  });

  it('returns integrated for iGPU node role label', () => {
    expect(getNodeGpuType(makeGpuNode('integrated'))).toBe('integrated');
  });

  it('returns unknown for generic Intel GPU label', () => {
    expect(getNodeGpuType(makeGpuNode('generic'))).toBe('unknown');
  });

  it('returns unknown for nodes with no labels', () => {
    const node = makeNode({ status: { capacity: { [INTEL_GPU_RESOURCE]: '1' } } });
    expect(getNodeGpuType(node)).toBe('unknown');
  });
});

// ---------------------------------------------------------------------------
// getNodeGpuCount
// ---------------------------------------------------------------------------

describe('getNodeGpuSlots', () => {
  it('sums i915 and xe capacity and ignores monitoring', () => {
    const capacity = {
      [INTEL_GPU_RESOURCE]: '12',
      [INTEL_GPU_XE_RESOURCE]: '2',
      'gpu.intel.com/monitoring': '1',
    };
    expect(getNodeGpuSlots(makeNode({ status: { capacity } }))).toBe(14);
    expect(getNodeGpuSlots(makeNode())).toBe(0);
  });
});

describe('getNodeGpuCount', () => {
  const unlabelled = (name = 'gpu-node-1', labels = {}) =>
    makeSharedGpuNode(name, { metadata: { name, labels } });

  it('counts physical GPUs from the NFD labels, not shared capacity', () => {
    expect(getNodeGpuCount(makeSharedGpuNode())).toBe(1);
    expect(formatGpuCount(makeSharedGpuNode())).toBe('1 (12 slots)');
  });

  it('adds up different PCI classes', () => {
    const labels = {
      'gpu.intel.com/device-id.0300-4680.count': '1',
      'gpu.intel.com/device-id.0380-56c0.count': '2',
    };
    expect(getNodeGpuCount(unlabelled('n', labels))).toBe(3);
  });

  it('divides capacity by sharedDevNum when NFD does not run', () => {
    expect(getNodeGpuCount(unlabelled(), [makeDevicePlugin()])).toBe(1);
  });

  it('finds the device plugin by node selector when its status names no nodes', () => {
    const plugin = makeDevicePlugin({ status: undefined });
    const node = unlabelled('other', { 'node-role.kubernetes.io/gpu': 'true' });
    expect(getNodeGpuCount(node, [plugin])).toBe(1);
    expect(getNodeGpuCount(unlabelled('other'), [plugin])).toBeNull();
  });

  it('says how many slots there are when the number of GPUs is unknown', () => {
    expect(getNodeGpuCount(unlabelled())).toBeNull();
    expect(formatGpuCount(unlabelled())).toBe('12 slots');
    expect(formatGpuCount(makeNode())).toBe('—');
  });

  it('leaves slots out when GPUs are not shared', () => {
    const node = makeSharedGpuNode('n', { status: { capacity: { [INTEL_GPU_RESOURCE]: '1' } } });
    expect(formatGpuCount(node)).toBe('1');
  });
});

describe('getNodeGpuType from NFD device ids', () => {
  const nodeWith = (...ids: string[]) =>
    makeNode({
      metadata: {
        name: 'n',
        labels: Object.fromEntries(
          ids.map(id => [`gpu.intel.com/device-id.${id}.present`, 'true'])
        ),
      },
    });

  it.each([
    ['Arc A310', '0300-56a6', 'discrete'],
    ['Flex 170', '0380-56c0', 'discrete'],
    ['Max 1100', '0380-0bda', 'discrete'],
    ['Arc B580', '0300-e20b', 'discrete'],
    ['Alder Lake UHD', '0300-4680', 'integrated'],
    ['Coffee Lake UHD 630', '0300-3e92', 'integrated'],
    ['Panther Lake Arc B390, labelled B_Series', '0300-b080', 'integrated'],
    ['a device this version does not know', '0300-ffff', 'unknown'],
  ])('%s is %s → %s', (_name, id, type) => {
    expect(getNodeGpuType(nodeWith(id))).toBe(type);
  });

  it('calls a node with both kinds discrete', () => {
    expect(getNodeGpuType(nodeWith('0300-4680', '0300-56a6'))).toBe('discrete');
  });

  it('trusts the device id over a role label, and accepts empty role labels', () => {
    const labels = {
      'gpu.intel.com/device-id.0300-4680.present': 'true',
      'node-role.kubernetes.io/gpu': 'true',
    };
    expect(getNodeGpuType(makeNode({ metadata: { name: 'n', labels } }))).toBe('integrated');
    expect(
      getNodeGpuType(
        makeNode({ metadata: { name: 'n', labels: { 'node-role.kubernetes.io/igpu': '' } } })
      )
    ).toBe('integrated');
  });
});

describe('getGpuResourceRows', () => {
  it('shows reserved capacity', () => {
    const status = {
      capacity: { [INTEL_GPU_RESOURCE]: '12' },
      allocatable: { [INTEL_GPU_RESOURCE]: '10' },
    };
    expect(getGpuResourceRows(makeNode({ status }))).toEqual([
      { name: 'GPU (i915) allocatable', value: '10 of 12' },
    ]);
  });
});

// ---------------------------------------------------------------------------
// isNodeReady
// ---------------------------------------------------------------------------

describe('isNodeReady', () => {
  it('returns true when Ready condition is True', () => {
    const node = makeNode({
      status: { conditions: [{ type: 'Ready', status: 'True' }] },
    });
    expect(isNodeReady(node)).toBe(true);
  });

  it('returns false when Ready condition is False', () => {
    const node = makeNode({
      status: { conditions: [{ type: 'Ready', status: 'False' }] },
    });
    expect(isNodeReady(node)).toBe(false);
  });

  it('returns false when no conditions', () => {
    const node = makeNode({ status: {} });
    expect(isNodeReady(node)).toBe(false);
  });
});

// ---------------------------------------------------------------------------
// isGpuRequestingPod
// ---------------------------------------------------------------------------

describe('isGpuRequestingPod', () => {
  it('returns true for pods requesting i915 GPU', () => {
    expect(isGpuRequestingPod(makeGpuPod(INTEL_GPU_RESOURCE))).toBe(true);
  });

  it('returns true for pods requesting xe GPU', () => {
    expect(isGpuRequestingPod(makeGpuPod(INTEL_GPU_XE_RESOURCE))).toBe(true);
  });

  it('returns true for pods requesting millicores', () => {
    expect(isGpuRequestingPod(makeGpuPod('gpu.intel.com/millicores', '500'))).toBe(true);
  });

  it('returns false for pods with no GPU resources', () => {
    const pod: IntelGpuPod = {
      apiVersion: 'v1',
      kind: 'Pod',
      metadata: { name: 'no-gpu-pod' },
      spec: {
        containers: [
          {
            name: 'app',
            resources: {
              requests: { cpu: '1', memory: '1Gi' },
            },
          },
        ],
      },
    };
    expect(isGpuRequestingPod(pod)).toBe(false);
  });

  it('returns false for null', () => {
    expect(isGpuRequestingPod(null)).toBe(false);
  });
});

// ---------------------------------------------------------------------------
// filterGpuRequestingPods
// ---------------------------------------------------------------------------

describe('filterGpuRequestingPods', () => {
  it('filters out non-GPU pods', () => {
    const gpuPod = makeGpuPod();
    const regularPod: IntelGpuPod = {
      apiVersion: 'v1',
      kind: 'Pod',
      metadata: { name: 'regular' },
      spec: { containers: [{ name: 'app' }] },
    };
    const result = filterGpuRequestingPods([gpuPod, regularPod]);
    expect(result).toHaveLength(1);
    expect(result[0].metadata.name).toBe('gpu-pod');
  });
});

// ---------------------------------------------------------------------------
// getPodGpuRequests
// ---------------------------------------------------------------------------

describe('getPodGpuRequests', () => {
  it('returns GPU resource requests from containers', () => {
    const pod = makeGpuPod(INTEL_GPU_RESOURCE, '2');
    const requests = getPodGpuRequests(pod);
    expect(requests[INTEL_GPU_RESOURCE]).toBe(2);
  });

  it('returns empty object for non-GPU pods', () => {
    const pod: IntelGpuPod = {
      apiVersion: 'v1',
      kind: 'Pod',
      metadata: { name: 'regular' },
      spec: { containers: [{ name: 'app', resources: { requests: { cpu: '1' } } }] },
    };
    expect(getPodGpuRequests(pod)).toEqual({});
  });

  it('sums requests across multiple containers', () => {
    const pod: IntelGpuPod = {
      apiVersion: 'v1',
      kind: 'Pod',
      metadata: { name: 'multi' },
      spec: {
        containers: [
          { name: 'a', resources: { requests: { [INTEL_GPU_RESOURCE]: '1' } } },
          { name: 'b', resources: { requests: { [INTEL_GPU_RESOURCE]: '2' } } },
        ],
      },
    };
    const requests = getPodGpuRequests(pod);
    expect(requests[INTEL_GPU_RESOURCE]).toBe(3);
  });
});

describe('getPodGpuRequests with init containers', () => {
  const requestsOf = (pod: IntelGpuPod) => getPodGpuRequests(pod)[INTEL_GPU_RESOURCE];

  it('does not add an init container that finishes before the app starts', () => {
    const pod = makePod('p', { initContainers: [makeContainer('init')] });
    expect(requestsOf(pod)).toBe(1);
  });

  it('uses the init container when it needs more than the app', () => {
    const pod = makePod('p', { initContainers: [makeContainer('init', 'i915', '3')] });
    expect(requestsOf(pod)).toBe(3);
  });

  it('adds sidecars, which run alongside the app and later init containers', () => {
    const sidecar = { ...makeContainer('sidecar'), restartPolicy: 'Always' };
    expect(requestsOf(makePod('p', { initContainers: [sidecar] }))).toBe(2);
    expect(
      requestsOf(makePod('p', { initContainers: [sidecar, makeContainer('init', 'i915', '4')] }))
    ).toBe(5);
  });

  it('falls back to limits, as Kubernetes does', () => {
    const container = { name: 'c', resources: { limits: { [INTEL_GPU_RESOURCE]: '2' } } };
    expect(requestsOf(makePod('p', { containers: [container] }))).toBe(2);
  });
});

describe('isGpuWorkloadPod', () => {
  it('tells GPU workloads from pods that only read metrics', () => {
    expect(isGpuWorkloadPod(makePod())).toBe(true);
    const exporter = makePod('exporter', { containers: [makeContainer('c', 'monitoring')] });
    expect(isGpuRequestingPod(exporter)).toBe(true);
    expect(isGpuWorkloadPod(exporter)).toBe(false);
  });
});

describe('getGpuContainers', () => {
  it('includes init containers and marks them', () => {
    const pod = makePod('p', { initContainers: [makeContainer('init')] });
    expect(getGpuContainers(pod).map(c => [c.name, c.isInit])).toEqual([
      ['init', true],
      ['main', false],
    ]);
  });
});

describe('getGpuAllocation', () => {
  const node = makeSharedGpuNode();

  it('counts slots, not pods', () => {
    const pods = [
      makePod('two', { containers: [makeContainer('c', 'i915', '2')] }),
      makePod('exporter', { containers: [makeContainer('c', 'monitoring')] }),
    ];
    expect(getGpuAllocation([node], pods)).toEqual({
      used: 2,
      allocatable: 12,
      free: 10,
      deficit: 0,
      incomplete: false,
    });
  });

  it('ignores finished pods, unscheduled pods and pods on other nodes', () => {
    const pods = [
      makePod('failed', { status: REJECTED }),
      makePod('done', { status: { phase: 'Succeeded' } }),
      makePod('waiting', { status: UNSCHEDULABLE, nodeName: '' }),
      makePod('elsewhere', { nodeName: 'gpu-node-2' }),
      makePod('starting', { status: { phase: 'Pending' } }),
    ];
    expect(getGpuAllocation([node], pods)).toEqual({
      used: 1,
      allocatable: 12,
      free: 11,
      deficit: 0,
      incomplete: false,
    });
  });

  it('turns into a percentage of what can be allocated', () => {
    expect(getAllocationPercent({ used: 5, allocatable: 36 })).toBe(14);
    expect(getAllocationPercent({ used: 0, allocatable: 0 })).toBe(0);
  });
});

describe('getPodProblem', () => {
  const problemOf = (status: IntelGpuPod['status']) => getPodProblem(makePod('p', { status }));

  it('has nothing to report for healthy and finished pods', () => {
    expect(problemOf(RUNNING)).toBeNull();
    expect(problemOf({ phase: 'Succeeded' })).toBeNull();
  });

  it('reports why the kubelet rejected a pod', () => {
    expect(problemOf(REJECTED)).toEqual({ reason: REJECTED.reason, message: REJECTED.message });
  });

  it('reports why a pod cannot be scheduled', () => {
    expect(problemOf(UNSCHEDULABLE)?.message).toContain('Insufficient gpu.intel.com/i915');
  });

  it('reports the first container that is waiting or crashed', () => {
    const waiting = { reason: 'CrashLoopBackOff', message: 'back-off 5m0s' };
    expect(
      problemOf({
        phase: 'Running',
        containerStatuses: [{ name: 'c', ready: false, restartCount: 9, state: { waiting } }],
      })
    ).toEqual(waiting);
    expect(
      problemOf({
        phase: 'Failed',
        containerStatuses: [
          { name: 'c', ready: false, restartCount: 0, state: { terminated: { exitCode: 1 } } },
        ],
      })
    ).toEqual({ reason: 'Error', message: 'Container c' });
  });

  it('reports a running pod that is not ready', () => {
    const conditions = [{ type: 'Ready', status: 'False', reason: 'ContainersNotReady' }];
    expect(problemOf({ phase: 'Running', conditions })?.reason).toBe('ContainersNotReady');
    expect(problemOf({ phase: 'Pending' })?.reason).toBe('Pending');
  });
});

describe('getPodRestarts', () => {
  it('adds up all containers', () => {
    const containerStatuses = [2, 1].map((restartCount, i) => ({
      name: `c${i}`,
      ready: true,
      restartCount,
    }));
    expect(getPodRestarts(makePod('p', { status: { containerStatuses } }))).toBe(3);
    expect(getPodRestarts(makePod())).toBe(0);
  });
});

describe('getRawObject', () => {
  it('unwraps Headlamp objects and leaves plain ones alone', () => {
    const raw = makeSharedGpuNode();
    expect(getRawObject({ jsonData: raw })).toBe(raw);
    expect(getRawObject(raw)).toBe(raw);
    expect(getRawObject(null)).toBeNull();
  });
});

describe('parseQuantity', () => {
  it.each([
    ['12', 12],
    ['500m', 0.5],
    ['2Gi', 2 * 2 ** 30],
    ['1.5k', 1500],
    ['', 0],
    ['lots', 0],
    ['3Xi', 0],
    [undefined, 0],
  ])('%s → %s', (value, expected) => {
    expect(parseQuantity(value)).toBe(expected);
  });
});

// ---------------------------------------------------------------------------
// formatAge
// ---------------------------------------------------------------------------

describe('formatAge', () => {
  it('returns unknown for undefined', () => {
    expect(formatAge(undefined)).toBe('unknown');
  });

  it('handles invalid and future timestamps', () => {
    expect(formatAge('not a date')).toBe('unknown');
    expect(formatAge(new Date(Date.now() + 60_000).toISOString())).toBe('0s');
  });

  it('formats seconds', () => {
    const ts = new Date(Date.now() - 30 * 1000).toISOString();
    expect(formatAge(ts)).toBe('30s');
  });

  it('formats minutes', () => {
    const ts = new Date(Date.now() - 5 * 60 * 1000).toISOString();
    expect(formatAge(ts)).toBe('5m');
  });

  it('formats hours', () => {
    const ts = new Date(Date.now() - 3 * 60 * 60 * 1000).toISOString();
    expect(formatAge(ts)).toBe('3h');
  });

  it('formats days', () => {
    const ts = new Date(Date.now() - 2 * 24 * 60 * 60 * 1000).toISOString();
    expect(formatAge(ts)).toBe('2d');
  });
});

// ---------------------------------------------------------------------------
// formatGpuResourceName
// ---------------------------------------------------------------------------

describe('formatGpuResourceName', () => {
  it('formats i915 resource', () => {
    expect(formatGpuResourceName('gpu.intel.com/i915')).toBe('GPU (i915)');
  });

  it('formats xe resource', () => {
    expect(formatGpuResourceName('gpu.intel.com/xe')).toBe('GPU (Xe)');
  });

  it('formats millicores resource', () => {
    expect(formatGpuResourceName('gpu.intel.com/millicores')).toBe('GPU Millicores');
  });

  it('returns raw suffix for unknown resources', () => {
    expect(formatGpuResourceName('gpu.intel.com/custom')).toBe('custom');
  });
});

// ---------------------------------------------------------------------------
// formatGpuType
// ---------------------------------------------------------------------------

describe('formatGpuType', () => {
  it('formats discrete', () => {
    expect(formatGpuType('discrete')).toBe('Discrete');
  });

  it('formats integrated', () => {
    expect(formatGpuType('integrated')).toBe('Integrated');
  });

  it('formats unknown', () => {
    expect(formatGpuType('unknown')).toBe('Unknown');
  });
});

// ---------------------------------------------------------------------------
// pluginStatusToStatus
// ---------------------------------------------------------------------------

describe('pluginStatusToStatus', () => {
  it.each([
    [3, 3, 'success'],
    [3, 2, 'warning'],
    [3, 0, 'error'],
    [0, 0, 'warning'],
  ])('%i desired, %i ready → %s', (desiredNumberScheduled, numberReady, expected) => {
    const status = { desiredNumberScheduled, numberReady };
    expect(pluginStatusToStatus(makeDevicePlugin({ status }))).toBe(expected);
  });
});

// ---------------------------------------------------------------------------
// pluginStatusText
// ---------------------------------------------------------------------------

describe('pluginStatusText', () => {
  it('shows ready/desired counts', () => {
    const plugin = {
      apiVersion: 'deviceplugin.intel.com/v1',
      kind: 'GpuDevicePlugin',
      metadata: { name: 'p' },
      spec: {},
      status: { desiredNumberScheduled: 3, numberReady: 2 },
    };
    expect(pluginStatusText(plugin)).toBe('2/3 ready');
  });

  it('shows no nodes scheduled when desired is 0', () => {
    const plugin = {
      apiVersion: 'deviceplugin.intel.com/v1',
      kind: 'GpuDevicePlugin',
      metadata: { name: 'p' },
      spec: {},
      status: { desiredNumberScheduled: 0, numberReady: 0 },
    };
    expect(pluginStatusText(plugin)).toBe('No nodes scheduled');
  });
});

it('preserves free capacity on healthy nodes and other drivers', () => {
  const nodes = [
    makeSharedGpuNode('a', {
      status: { allocatable: { [INTEL_GPU_RESOURCE]: '0', [INTEL_GPU_XE_RESOURCE]: '3' } },
    }),
    makeSharedGpuNode('b'),
  ];
  const pods = [makePod('worker', { nodeName: 'a' })];
  expect(getGpuAllocation(nodes, pods)).toMatchObject({ free: 15, deficit: 1, used: 1 });
  expect(getGpuAllocation([makeSharedGpuNode('a', { status: {} })], pods).incomplete).toBe(true);
});
it('accounts for shared WSL slots', () => {
  const r = { 'gpu.intel.com/dxg': '2' };
  const node = makeSharedGpuNode('gpu-node-1', { status: { capacity: r, allocatable: r } });
  expect(getNodeGpuSlots(node)).toBe(2);
  expect(
    getGpuAllocation([node], [makePod('compute', { containers: [makeContainer('c', 'dxg')] })])
  ).toMatchObject({ used: 1, free: 1 });
});
it('counts restarts for init containers', () => {
  const restart = { name: 'warmup', ready: false, restartCount: 5 };
  expect(getPodRestarts(makePod('p', { status: { initContainerStatuses: [restart] } }))).toBe(5);
});
it('does not guess a physical count from ambiguous sharing configurations', () => {
  const node = makeSharedGpuNode('gpu-node-1', { metadata: { name: 'gpu-node-1' } });
  expect(getNodeGpuCount(node, [makeDevicePlugin({ spec: { sharedDevNum: 5 } })])).toBeNull();
  expect(getNodeGpuCount(node, [makeDevicePlugin(), makeDevicePlugin()])).toBeNull();
  expect(getNodeGpuCount(node, [{ metadata: { name: 'minimal' } }])).toBeNull();
});
