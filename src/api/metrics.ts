/**
 * Intel GPU power from Prometheus.
 *
 * The i915 and xe kernel drivers register a hwmon device for each discrete GPU, and
 * node-exporter exports it by default:
 *   - node_hwmon_chip_names{chip_name="i915" | "xe"}  which hwmon chips are Intel GPUs
 *   - node_hwmon_energy_joule_total                   its rate is the power draw in watts
 *   - node_hwmon_power_max_watt                       the power limit
 *   - node_uname_info                                 instance → node name
 *
 * Queries go through the API server's proxy to the Prometheus service.
 */

import { ApiProxy } from '@kinvolk/headlamp-plugin/lib';
import { getPrometheusServiceCandidates } from './pluginConfig';

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

export interface GpuChipMetrics {
  /** Node label, host name, or display-only exporter address. */
  nodeLink?: string;
  sourceCluster?: string;
  nodeName: string;
  /** PCI path of the GPU, e.g. "0000:02:01_0_0000:03:00_0". Identical nodes have similar paths. */
  chip: string;
  /** Kernel driver: "i915" or "xe" */
  driver: string;
  /** node-exporter instance (IP:port) */
  instance: string;
  /** Average power draw over the last five minutes in watts, or null if there is no data */
  powerWatts: number | null;
  /** Power limit in watts, or null if the driver does not report one */
  powerMaxWatts: number | null;
}

export interface GpuMetrics {
  chips: GpuChipMetrics[];
  source?: string;
  failed?: string[];
  /** ISO timestamp of when metrics were fetched */
  fetchedAt: string;
}

// ---------------------------------------------------------------------------
// Prometheus query helper
// ---------------------------------------------------------------------------

interface PrometheusResult {
  metric: Record<string, string>;
  value: [number, string];
}

interface PrometheusResponse {
  status: string;
  data: {
    resultType: string;
    result: PrometheusResult[];
  };
}

function request(path: string, cluster?: string): Promise<PrometheusResponse> {
  return cluster
    ? ApiProxy.clusterRequest(path, { method: 'GET', cluster })
    : ApiProxy.request(path, { method: 'GET' });
}

export class MetricsError extends Error {
  constructor(public kind: 'permission' | 'query' | 'connection', public services: string) {
    super(kind);
  }
}
function denied(error: unknown) {
  const status = (error as { status?: number })?.status;
  return status === 401 || status === 403 || /\b(401|403|Forbidden)\b/i.test(String(error));
}

async function queryPrometheus(
  query: string,
  path: string,
  cluster?: string
): Promise<PrometheusResult[]> {
  const raw = await request(path + '/api/v1/query?query=' + encodeURIComponent(query), cluster);
  if (
    raw?.status !== 'success' ||
    raw.data?.resultType !== 'vector' ||
    !Array.isArray(raw.data.result)
  )
    throw new Error('Invalid vector');
  return raw.data.result;
}

async function findPrometheusPath(cluster?: string) {
  const tried = new Set<string>();
  let failure: MetricsError['kind'] | undefined;
  for (const { namespace, service, port } of getPrometheusServiceCandidates()) {
    const source = `${namespace}/${service}:${port}`;
    if (tried.has(source)) continue;
    tried.add(source);
    const path = `/api/v1/namespaces/${namespace}/services/${service}:${port}/proxy`;
    try {
      const raw = await request(path + '/api/v1/query?query=1', cluster);
      if (raw?.status === 'success') return { source, path };
      failure ??= 'query';
    } catch (error) {
      if (denied(error)) failure = 'permission';
      else if ((error as { status?: number })?.status !== 404 && !String(error).includes('404'))
        failure ??= 'connection';
    }
  }
  if (failure) throw new MetricsError(failure, [...tried].join(', '));
  return null;
}

/** The services discovery tries, for the Metrics page's error message. */
export function getCheckedServicesDescription(): string {
  return getPrometheusServiceCandidates()
    .map(({ namespace, service, port }) => `${namespace}/${service}:${port}`)
    .join(', ');
}

// ---------------------------------------------------------------------------
// Metrics fetch
// ---------------------------------------------------------------------------

const INTEL_GPU_CHIPS = 'node_hwmon_chip_names{chip_name=~"i915|xe"}';
const forIntelGpus = (query: string) => `${query} and on(cluster,instance,chip) ${INTEL_GPU_CHIPS}`;

const QUERIES = {
  chips: INTEL_GPU_CHIPS,
  power: forIntelGpus('rate(node_hwmon_energy_joule_total[5m])'),
  powerMax: forIntelGpus('node_hwmon_power_max_watt'),
  nodeNames: 'node_uname_info',
};

/** A chip is only unique together with its instance: identical nodes share PCI paths. */
function getChipKey(metric: Record<string, string>): string {
  return `${instanceKey(metric)}|${metric['chip']}`;
}

/**
 * One value per GPU. The xe driver reports several sensors: the first is the whole card,
 * the next the GPU package, which the first already includes.
 */
function getValuePerChip(results: PrometheusResult[]): Map<string, number> {
  const bySensor = [...results].sort((a, b) =>
    (a.metric['sensor'] ?? '').localeCompare(b.metric['sensor'] ?? '', undefined, { numeric: true })
  );
  const values = new Map<string, number>();
  for (const { metric, value } of bySensor) {
    const parsed = parseFloat(value[1]);
    const key = getChipKey(metric);
    if (Number.isFinite(parsed) && !values.has(key)) values.set(key, parsed);
  }
  return values;
}

function instanceKey(metric: Record<string, string>) {
  return `${metric.cluster ?? ''}|${metric.instance}`;
}

// A hostname from uname is useful for display but does not establish Kubernetes identity.
function nodeIdentity(name?: string) {
  if (
    !name ||
    name.length > 253 ||
    !name.split('.').every(label => /^[a-z0-9]([-a-z0-9]{0,61}[a-z0-9])?$/.test(label))
  )
    return;
  return name;
}

export async function fetchGpuMetrics(cluster?: string): Promise<GpuMetrics | null> {
  const service = await findPrometheusPath(cluster);
  if (!service) return null;
  const { source, path } = service;
  const [chips, power, powerMax, nodeNames] = await Promise.allSettled(
    [QUERIES.chips, QUERIES.power, QUERIES.powerMax, QUERIES.nodeNames].map(query =>
      queryPrometheus(query, path, cluster)
    )
  );
  if (chips.status === 'rejected')
    throw new MetricsError(denied(chips.reason) ? 'permission' : 'query', source);
  const failed: string[] = [];
  function read(result: PromiseSettledResult<PrometheusResult[]>, name: string) {
    if (result.status === 'fulfilled') return result.value;
    failed.push(name);
    return [];
  }
  const names = new Map(
    read(nodeNames, 'node_uname_info').map(({ metric }) => [instanceKey(metric), metric])
  );
  const powerByChip = getValuePerChip(read(power, 'node_hwmon_energy_joule_total'));
  const powerMaxByChip = getValuePerChip(read(powerMax, 'node_hwmon_power_max_watt'));
  const unique = new Map<string, GpuChipMetrics>();
  for (const { metric } of chips.value) {
    const key = getChipKey(metric);
    const uname = names.get(instanceKey(metric));
    const instance = metric.instance ?? '';
    const node = nodeIdentity(metric.node) ?? nodeIdentity(uname?.node);
    if (unique.has(key) && !node) continue;
    unique.set(key, {
      nodeName: node ?? uname?.nodename ?? instance,
      nodeLink: metric.cluster && metric.cluster !== cluster ? undefined : node,
      sourceCluster: metric.cluster,
      instance,
      chip: metric.chip ?? '',
      driver: metric.chip_name ?? '',
      powerWatts: powerByChip.get(key) ?? null,
      powerMaxWatts: powerMaxByChip.get(key) ?? null,
    });
  }
  return {
    source,
    failed,
    chips: [...unique.values()].sort(
      (a, b) => a.nodeName.localeCompare(b.nodeName) || a.chip.localeCompare(b.chip)
    ),
    fetchedAt: new Date().toISOString(),
  };
}

// ---------------------------------------------------------------------------
// Formatting helpers
// ---------------------------------------------------------------------------

export function formatWatts(w: number): string {
  return `${w.toFixed(1)} W`;
}

export function formatPercent(used: number, max: number): string {
  if (max <= 0) return '—';
  return `${Math.round((used / max) * 100)}%`;
}
