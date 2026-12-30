/**
 * Kubernetes type definitions and helper functions for Intel GPU device plugin resources.
 *
 * All K8s resource types are typed at the fields we actually use.
 * External data from the API is validated at the boundary before use.
 */

// ---------------------------------------------------------------------------
// Intel GPU device plugin constants
// ---------------------------------------------------------------------------

/** API group for Intel device plugin CRDs */
export const INTEL_DEVICE_PLUGIN_API_GROUP = 'deviceplugin.intel.com';
export const INTEL_DEVICE_PLUGIN_API_VERSION = 'v1';

/** Kubernetes extended resource names for Intel GPU */
export const INTEL_GPU_RESOURCE = 'gpu.intel.com/i915' as const;
export const INTEL_GPU_XE_RESOURCE = 'gpu.intel.com/xe' as const;
export const INTEL_GPU_MILLICORES_RESOURCE = 'gpu.intel.com/millicores' as const;
export const INTEL_GPU_MEMORY_RESOURCE = 'gpu.intel.com/memory.max' as const;

/** All Intel GPU resource names (prefix match) */
export const INTEL_GPU_RESOURCE_PREFIX = 'gpu.intel.com/';

/**
 * Resources that give a metrics exporter access to every GPU on a node. They do not
 * take up a GPU, so they never count towards allocation.
 */
export const INTEL_GPU_MONITORING_RESOURCES: readonly string[] = [
  'gpu.intel.com/monitoring',
  'gpu.intel.com/i915_monitoring',
  'gpu.intel.com/xe_monitoring',
];

/** Label set by the Intel rules for Node Feature Discovery on nodes with an Intel GPU */
export const INTEL_GPU_NODE_LABEL = 'intel.feature.node.kubernetes.io/gpu';

/**
 * Role labels some administrators add to tell discrete and integrated GPU nodes apart.
 * Nothing Intel ships sets them, and other vendors' nodes use the same names, so they
 * only refine the type of a node that is already known to have an Intel GPU.
 */
export const DISCRETE_GPU_NODE_ROLE = 'node-role.kubernetes.io/gpu';
export const INTEGRATED_GPU_NODE_ROLE = 'node-role.kubernetes.io/igpu';

// ---------------------------------------------------------------------------
// Generic Kubernetes object base shapes
// ---------------------------------------------------------------------------

export interface KubeObjectMeta {
  name: string;
  namespace?: string;
  creationTimestamp?: string;
  labels?: Record<string, string>;
  annotations?: Record<string, string>;
  uid?: string;
}

export interface KubeObject {
  apiVersion?: string;
  kind?: string;
  metadata: KubeObjectMeta;
}

/** Headlamp wraps API objects in classes that keep the original JSON in `jsonData`. */
export function getRawObject(resource: unknown): unknown {
  const raw = (resource as { jsonData?: unknown } | null | undefined)?.jsonData;
  return raw && typeof raw === 'object' ? raw : resource;
}

// ---------------------------------------------------------------------------
// GpuDevicePlugin CRD (deviceplugin.intel.com/v1)
// ---------------------------------------------------------------------------

export interface GpuDevicePluginSpec {
  image?: string;
  /** Number of containers that can share one GPU */
  sharedDevNum?: number;
  preferredAllocationPolicy?: string;
  enableMonitoring?: boolean;
  monitoringMode?: string;
  nodeSelector?: Record<string, string>;
  tolerations?: Array<{ key?: string; operator?: string; value?: string; effect?: string }>;
  allowIDs?: string;
  denyIDs?: string;
  bypathMode?: string;
  logLevel?: number;
  /** Removed from the CRD; operators before 0.33 still have it */
  resourceManager?: boolean;
}

export interface GpuDevicePluginStatus {
  controlledDaemonSet?: { name?: string; namespace?: string };
  /** Number of nodes the plugin should run on */
  desiredNumberScheduled?: number;
  /** Number of nodes the plugin is running and ready on */
  numberReady?: number;
  /** Nodes the plugin runs on */
  nodeNames?: string[];
}

export interface GpuDevicePlugin extends KubeObject {
  spec?: GpuDevicePluginSpec;
  status?: GpuDevicePluginStatus;
}

// ---------------------------------------------------------------------------
// Node (with GPU resource fields)
// ---------------------------------------------------------------------------

export interface NodeResources {
  [key: string]: string | undefined;
}

export interface NodeStatus {
  capacity?: NodeResources;
  allocatable?: NodeResources;
  conditions?: Array<{
    type: string;
    status: string;
    lastHeartbeatTime?: string;
    reason?: string;
    message?: string;
  }>;
  nodeInfo?: {
    kernelVersion?: string;
    osImage?: string;
    architecture?: string;
    kubeletVersion?: string;
  };
}

export interface NodeSpec {
  taints?: Array<{ key: string; effect: string; value?: string }>;
  unschedulable?: boolean;
}

export interface IntelGpuNode extends KubeObject {
  spec?: NodeSpec;
  status?: NodeStatus;
}

/** NFD publishes these per PCI class and device, e.g. gpu.intel.com/device-id.0300-56a6.count=1 */
const DEVICE_ID_LABEL = /^gpu\.intel\.com\/device-id\.[0-9a-f]{4}-([0-9a-f]{4})\.(count|present)$/;

/** Returns true if the node advertises Intel GPU resources, or NFD found an Intel GPU in it */
export function isIntelGpuNode(node: unknown): node is IntelGpuNode {
  if (!node || typeof node !== 'object') return false;
  const { metadata, status } = node as Partial<IntelGpuNode>;
  const labels = metadata?.labels ?? {};

  return (
    labels[INTEL_GPU_NODE_LABEL] === 'true' ||
    Object.keys(labels).some(key => DEVICE_ID_LABEL.test(key)) ||
    Object.keys(status?.capacity ?? {}).some(key => key.startsWith(INTEL_GPU_RESOURCE_PREFIX))
  );
}

export function filterIntelGpuNodes(items: unknown[]): IntelGpuNode[] {
  return items.filter(isIntelGpuNode);
}

/** Get all Intel GPU resource entries from a node's capacity/allocatable */
export function getGpuResources(resources: NodeResources | undefined): Record<string, string> {
  if (!resources) return {};
  const gpuResources: Record<string, string> = {};
  for (const [key, value] of Object.entries(resources)) {
    if (key.startsWith(INTEL_GPU_RESOURCE_PREFIX) && value !== undefined) {
      gpuResources[key] = value;
    }
  }
  return gpuResources;
}

/** One row per resource: "12", or "10 of 12" when part of the capacity is reserved */
export function getGpuResourceRows(node: IntelGpuNode): Array<{ name: string; value: string }> {
  const allocatable = getGpuResources(node.status?.allocatable);
  return Object.entries(getGpuResources(node.status?.capacity)).map(([key, capacity]) => {
    const available = allocatable[key] ?? 'Unknown';
    return {
      name: `${formatGpuResourceName(key)} allocatable`,
      value: available === capacity ? capacity : `${available} of ${capacity}`,
    };
  });
}

const SLOT_RESOURCES = [INTEL_GPU_RESOURCE, INTEL_GPU_XE_RESOURCE, 'gpu.intel.com/dxg'];

/**
 * How many containers can be given a GPU on this node. The device plugin advertises each
 * GPU `sharedDevNum` times, so this is not the number of GPUs.
 */
export function getNodeGpuSlots(node: IntelGpuNode): number {
  return SLOT_RESOURCES.reduce((sum, key) => sum + parseQuantity(node.status?.capacity?.[key]), 0);
}

/** The GpuDevicePlugin whose DaemonSet serves this node */
export function findNodeDevicePlugin(
  node: IntelGpuNode,
  plugins: GpuDevicePlugin[]
): GpuDevicePlugin | undefined {
  const labels = node.metadata.labels ?? {};
  const owners = plugins.filter(p => p.status?.nodeNames?.includes(node.metadata.name));
  const matches = owners.length
    ? owners
    : plugins.filter(plugin => {
        const selector = Object.entries(plugin.spec?.nodeSelector ?? {});
        return selector.length > 0 && selector.every(([key, value]) => labels[key] === value);
      });
  return matches.length === 1 ? matches[0] : undefined;
}

/**
 * Number of physical GPUs in the node: counted by NFD, or worked out from the shared
 * capacity when NFD does not run. Returns null when neither source can tell.
 */
export function getNodeGpuCount(
  node: IntelGpuNode,
  plugins: GpuDevicePlugin[] = []
): number | null {
  let counted = 0;
  for (const [key, value] of Object.entries(node.metadata.labels ?? {})) {
    if (DEVICE_ID_LABEL.exec(key)?.[2] === 'count') counted += parseInt(value, 10) || 0;
  }
  if (counted > 0) return counted;

  const plugin = findNodeDevicePlugin(node, plugins);
  const slots = getNodeGpuSlots(node);
  if (!plugin?.spec || !slots) return null;
  const shares = plugin.spec.sharedDevNum ?? 1;
  if (
    !Number.isInteger(shares) ||
    shares < 1 ||
    SLOT_RESOURCES.some(key => parseQuantity(node.status?.capacity?.[key]) % shares !== 0)
  ) {
    return null;
  }
  return slots / shares;
}

/** Physical GPUs, plus the slots they are shared into when that differs, e.g. "1 (12 slots)" */
export function formatGpuCount(node: IntelGpuNode, plugins: GpuDevicePlugin[] = []): string {
  const count = getNodeGpuCount(node, plugins);
  const slots = getNodeGpuSlots(node);
  if (count === null) return slots > 0 ? `${slots} slots` : '—';
  return slots > 0 && slots !== count ? `${count} (${slots} slots)` : String(count);
}

export type GpuType = 'discrete' | 'integrated' | 'unknown';

/**
 * First two hex digits of Intel GPU PCI device ids, from the Linux kernel's
 * include/drm/intel/pciids.h (Gen 7 and later). The NFD "family" label cannot be used
 * instead: B_Series covers both Battlemage cards and Panther Lake integrated GPUs.
 */
const DISCRETE_DEVICE_ID = /^(0b|49|56|67|e2)/;
const INTEGRATED_DEVICE_ID =
  /^(01|04|0a|0c|0d|0f|16|19|1a|22|31|3e|45|46|4c|4e|59|5a|64|7d|87|8a|9a|9b|a7|b0|b6|d7|fd)/;

/** A node with both kinds counts as discrete. */
export function getNodeGpuType(node: IntelGpuNode): GpuType {
  const labels = node.metadata.labels ?? {};
  const deviceIds = Object.keys(labels).flatMap(key => DEVICE_ID_LABEL.exec(key)?.[1] ?? []);

  if (deviceIds.some(id => DISCRETE_DEVICE_ID.test(id))) return 'discrete';
  if (deviceIds.some(id => INTEGRATED_DEVICE_ID.test(id))) return 'integrated';

  // Role labels are usually set without a value.
  const hasRole = (role: string) => labels[role] === '' || labels[role] === 'true';
  if (hasRole(DISCRETE_GPU_NODE_ROLE)) return 'discrete';
  if (hasRole(INTEGRATED_GPU_NODE_ROLE)) return 'integrated';
  return 'unknown';
}

export function formatGpuType(type: GpuType): string {
  switch (type) {
    case 'discrete':
      return 'Discrete';
    case 'integrated':
      return 'Integrated';
    default:
      return 'Unknown';
  }
}

// ---------------------------------------------------------------------------
// Pod (with GPU resource requests)
// ---------------------------------------------------------------------------

export interface ResourceRequirements {
  requests?: Record<string, string>;
  limits?: Record<string, string>;
}

export interface ContainerSpec {
  name: string;
  image?: string;
  resources?: ResourceRequirements;
  /** "Always" on an init container makes it a sidecar that keeps running */
  restartPolicy?: string;
}

export interface ContainerStatus {
  name: string;
  ready: boolean;
  restartCount: number;
  image?: string;
  state?: {
    running?: { startedAt?: string };
    waiting?: { reason?: string; message?: string };
    terminated?: { exitCode?: number; reason?: string; message?: string };
  };
}

export interface PodSpec {
  nodeName?: string;
  containers?: ContainerSpec[];
  initContainers?: ContainerSpec[];
}

export interface PodStatus {
  phase?: string;
  /** Set when the pod as a whole failed, e.g. UnexpectedAdmissionError or Evicted */
  reason?: string;
  message?: string;
  conditions?: Array<{ type: string; status: string; reason?: string; message?: string }>;
  initContainerStatuses?: ContainerStatus[];
  containerStatuses?: ContainerStatus[];
}

export interface IntelGpuPod extends KubeObject {
  spec?: PodSpec;
  status?: PodStatus;
}

/** App and init containers that ask for any Intel GPU resource, in the order they run */
export function getGpuContainers(pod: IntelGpuPod): Array<ContainerSpec & { isInit: boolean }> {
  return [
    ...(pod.spec?.initContainers ?? []).map(c => ({ ...c, isInit: true })),
    ...(pod.spec?.containers ?? []).map(c => ({ ...c, isInit: false })),
  ].filter(c => Object.keys(getContainerGpuResources(c)).length > 0);
}

/** A container's Intel GPU requests. Limits stand in when no request is given, as in Kubernetes. */
export function getContainerGpuResources(container: ContainerSpec): Record<string, string> {
  return getGpuResources({ ...container.resources?.limits, ...container.resources?.requests });
}

/** Returns true if any container in the pod requests an Intel GPU resource */
export function isGpuRequestingPod(pod: unknown): pod is IntelGpuPod {
  if (!pod || typeof pod !== 'object') return false;
  return getGpuContainers(pod as IntelGpuPod).length > 0;
}

export function filterGpuRequestingPods(items: unknown[]): IntelGpuPod[] {
  return items.filter(isGpuRequestingPod);
}

/** Returns true if the pod asks for GPU access beyond monitoring, i.e. it is a GPU workload */
export function isGpuWorkloadPod(pod: IntelGpuPod): boolean {
  return getGpuContainers(pod).some(container =>
    Object.keys(getContainerGpuResources(container)).some(
      key => !INTEL_GPU_MONITORING_RESOURCES.includes(key)
    )
  );
}

/** Returns true if the pod belongs to the Intel GPU device plugin's own DaemonSet */
export function isIntelGpuPluginPod(pod: unknown): pod is IntelGpuPod {
  if (!pod || typeof pod !== 'object') return false;
  const obj = pod as Record<string, unknown>;
  const meta = obj['metadata'] as Record<string, unknown> | undefined;
  const labels = meta?.['labels'] as Record<string, string> | undefined;
  if (!labels) return false;
  return (
    labels['app'] === 'intel-gpu-plugin' ||
    labels['app.kubernetes.io/name'] === 'intel-gpu-plugin' ||
    labels['component'] === 'intel-gpu-plugin'
  );
}

export function filterIntelGpuPluginPods(items: unknown[]): IntelGpuPod[] {
  return items.filter(isIntelGpuPluginPod);
}

/**
 * The pod's effective GPU requests, calculated the way the scheduler does. App containers
 * and sidecars run together, so they add up. Other init containers run one at a time
 * before the app, so only the largest one matters.
 */
export function getPodGpuRequests(pod: IntelGpuPod): Record<string, number> {
  const running: Record<string, number> = {};
  const peak: Record<string, number> = {};
  const add = (container: ContainerSpec) => {
    for (const [key, value] of Object.entries(getContainerGpuResources(container))) {
      running[key] = (running[key] ?? 0) + parseQuantity(value);
    }
  };

  for (const container of pod.spec?.initContainers ?? []) {
    if (container.restartPolicy === 'Always') {
      add(container);
      continue;
    }
    for (const [key, value] of Object.entries(getContainerGpuResources(container))) {
      peak[key] = Math.max(peak[key] ?? 0, (running[key] ?? 0) + parseQuantity(value));
    }
  }
  (pod.spec?.containers ?? []).forEach(add);

  const totals: Record<string, number> = {};
  for (const key of new Set([...Object.keys(peak), ...Object.keys(running)])) {
    totals[key] = Math.max(peak[key] ?? 0, running[key] ?? 0);
  }
  return totals;
}

/** e.g. "GPU (i915): 1, GPU monitoring: 1" */
export function formatPodGpuRequests(pod: IntelGpuPod): string {
  return (
    Object.entries(getPodGpuRequests(pod))
      .map(([key, value]) => `${formatGpuResourceName(key)}: ${value}`)
      .join(', ') || '—'
  );
}

// ---------------------------------------------------------------------------
// Allocation
// ---------------------------------------------------------------------------

export interface GpuAllocation {
  /** Slots held by pods */
  used: number;
  /** Slots the scheduler can hand out */
  allocatable: number;
  free: number;
  deficit: number;
  incomplete: boolean;
}

/** A pod holds its GPUs from the moment it is scheduled until it finishes. */
export function holdsAllocation(pod: IntelGpuPod): boolean {
  const phase = pod.status?.phase;
  return Boolean(pod.spec?.nodeName) && phase !== 'Succeeded' && phase !== 'Failed';
}

/** GPU slots in use and available on the given nodes. Every view uses this one calculation. */
export function getGpuAllocation(nodes: IntelGpuNode[], pods: IntelGpuPod[]): GpuAllocation {
  const requests = new Map<string, Record<string, number>>();
  for (const pod of pods) {
    const name = pod.spec?.nodeName;
    if (!name || !holdsAllocation(pod)) continue;
    const totals = requests.get(name) ?? {};
    const resources = getPodGpuRequests(pod);
    for (const key of SLOT_RESOURCES) totals[key] = (totals[key] ?? 0) + (resources[key] ?? 0);
    requests.set(name, totals);
  }

  // A loss on one node or driver cannot consume free slots on another.
  let used = 0;
  let allocatable = 0;
  let free = 0;
  let deficit = 0;
  let incomplete = false;
  for (const node of nodes) {
    const totals = requests.get(node.metadata.name);
    for (const key of SLOT_RESOURCES) {
      const held = totals?.[key] ?? 0;
      used += held;
      const value = node.status?.allocatable?.[key];
      if (value === undefined && (node.status?.capacity?.[key] !== undefined || held)) {
        incomplete = true;
        continue;
      }
      const slots = parseQuantity(value);
      allocatable += slots;
      free += Math.max(0, slots - held);
      deficit += Math.max(0, held - slots);
    }
  }
  return { used, allocatable, free, deficit, incomplete };
}

export function getAllocationPercent({
  used,
  allocatable,
}: Pick<GpuAllocation, 'used' | 'allocatable'>): number {
  return allocatable > 0 ? Math.round((used / allocatable) * 100) : 0;
}

export function isPodReady(pod: IntelGpuPod): boolean {
  return pod.status?.conditions?.some(c => c.type === 'Ready' && c.status === 'True') ?? false;
}

export interface PodProblem {
  reason: string;
  message?: string;
}

/**
 * Why a pod is not doing its job, or null if nothing is wrong. Checked from the most to the
 * least specific source: the pod's own status, scheduling, then its containers.
 */
export function getPodProblem(pod: IntelGpuPod): PodProblem | null {
  const { phase, reason, message, conditions = [] } = pod.status ?? {};
  if (phase === 'Succeeded' || (phase === 'Running' && isPodReady(pod))) return null;
  if (reason) return { reason, message };

  const scheduled = conditions.find(c => c.type === 'PodScheduled' && c.status === 'False');
  if (scheduled) return { reason: scheduled.reason ?? 'Unschedulable', message: scheduled.message };

  const statuses = [
    ...(pod.status?.initContainerStatuses ?? []),
    ...(pod.status?.containerStatuses ?? []),
  ];
  for (const { name, state } of statuses) {
    const problem = state?.waiting ?? (state?.terminated?.exitCode ? state.terminated : undefined);
    if (problem) {
      return { reason: problem.reason ?? 'Error', message: problem.message ?? `Container ${name}` };
    }
  }

  const ready = conditions.find(c => c.type === 'Ready' && c.status === 'False');
  return { reason: ready?.reason ?? phase ?? 'Unknown', message: ready?.message };
}

export function getPodRestarts(pod: IntelGpuPod): number {
  return [
    ...(pod.status?.initContainerStatuses ?? []),
    ...(pod.status?.containerStatuses ?? []),
  ].reduce((sum, c) => sum + c.restartCount, 0);
}

// ---------------------------------------------------------------------------
// Node condition helpers
// ---------------------------------------------------------------------------

export function isNodeReady(node: IntelGpuNode): boolean {
  return node.status?.conditions?.some(c => c.type === 'Ready' && c.status === 'True') ?? false;
}

// ---------------------------------------------------------------------------
// Utility: Kubernetes quantities
// ---------------------------------------------------------------------------

const QUANTITY_SUFFIXES: Record<string, number> = {
  m: 1e-3,
  '': 1,
  k: 1e3,
  M: 1e6,
  G: 1e9,
  T: 1e12,
  P: 1e15,
  Ki: 2 ** 10,
  Mi: 2 ** 20,
  Gi: 2 ** 30,
  Ti: 2 ** 40,
  Pi: 2 ** 50,
};

/** Parses a Kubernetes quantity such as "12", "500m" or "2Gi". Anything else counts as 0. */
export function parseQuantity(value: string | number | undefined): number {
  const match = /^([0-9.]+)([a-zA-Z]*)$/.exec(String(value ?? ''));
  const parsed = match ? Number(match[1]) * QUANTITY_SUFFIXES[match[2]] : 0;
  return Number.isFinite(parsed) ? parsed : 0;
}

// ---------------------------------------------------------------------------
// Utility: human-readable age
// ---------------------------------------------------------------------------

export function formatAge(timestamp: string | undefined): string {
  if (!timestamp) return 'unknown';
  const created = Date.parse(timestamp);
  if (Number.isNaN(created)) return 'unknown';
  // Clocks can differ slightly, so a new object may look like it is from the future.
  const secs = Math.max(0, Math.floor((Date.now() - created) / 1000));
  if (secs < 60) return `${secs}s`;
  const mins = Math.floor(secs / 60);
  if (mins < 60) return `${mins}m`;
  const hours = Math.floor(mins / 60);
  if (hours < 24) return `${hours}h`;
  const days = Math.floor(hours / 24);
  return `${days}d`;
}

// ---------------------------------------------------------------------------
// Utility: GPU resource display name
// ---------------------------------------------------------------------------

export function formatGpuResourceName(resourceKey: string): string {
  const name = resourceKey.replace(INTEL_GPU_RESOURCE_PREFIX, '');
  const map: Record<string, string> = {
    i915: 'GPU (i915)',
    xe: 'GPU (Xe)',
    dxg: 'GPU (WSL)',
    millicores: 'GPU Millicores',
    'memory.max': 'GPU Memory (max)',
    tiles: 'GPU Tiles',
    monitoring: 'GPU monitoring',
    i915_monitoring: 'GPU monitoring (i915)',
    xe_monitoring: 'GPU monitoring (Xe)',
  };
  return map[name] ?? name;
}

// ---------------------------------------------------------------------------
// Status helpers
// ---------------------------------------------------------------------------

export function pluginStatusToStatus(plugin: GpuDevicePlugin): 'success' | 'warning' | 'error' {
  const desired = plugin.status?.desiredNumberScheduled ?? 0;
  const ready = plugin.status?.numberReady ?? 0;

  if (desired === 0) return 'warning';
  if (ready >= desired) return 'success';
  return ready > 0 ? 'warning' : 'error';
}

export function pluginStatusText(plugin: GpuDevicePlugin): string {
  const desired = plugin.status?.desiredNumberScheduled ?? 0;
  const ready = plugin.status?.numberReady ?? 0;
  if (desired === 0) return 'No nodes scheduled';
  return `${ready}/${desired} ready`;
}
