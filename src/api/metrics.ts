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
  /** Kubernetes node name */
  nodeName: string;
  /** PCI path of the GPU, e.g. "0000:02:01_0_0000:03:00_0". Identical nodes have identical paths. */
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

async function queryPrometheus(query: string, prometheusPath: string): Promise<PrometheusResult[]> {
  const encoded = encodeURIComponent(query);
  const path = `${prometheusPath}/api/v1/query?query=${encoded}`;

  const raw = (await ApiProxy.request(path, { method: 'GET' })) as PrometheusResponse;

  if (raw?.status !== 'success') return [];
  return raw.data?.result ?? [];
}

/** Finds a reachable Prometheus: the configured service first, then the built-in candidates. */
async function findPrometheusPath(): Promise<string | null> {
  for (const { namespace, service, port } of getPrometheusServiceCandidates()) {
    const basePath = `/api/v1/namespaces/${namespace}/services/${service}:${port}/proxy`;
    try {
      const raw = (await ApiProxy.request(`${basePath}/api/v1/query?query=1`, {
        method: 'GET',
      })) as PrometheusResponse;
      if (raw?.status === 'success') return basePath;
    } catch {
      // try next
    }
  }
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
const forIntelGpus = (query: string) =>
  `${query} * on(chip,instance) group_left(chip_name) ${INTEL_GPU_CHIPS}`;

const QUERIES = {
  chips: INTEL_GPU_CHIPS,
  power: forIntelGpus('rate(node_hwmon_energy_joule_total[5m])'),
  powerMax: forIntelGpus('node_hwmon_power_max_watt'),
  nodeNames: 'node_uname_info',
};

/** A chip is only unique together with its instance: identical nodes share PCI paths. */
function getChipKey(metric: Record<string, string>): string {
  return `${metric['instance']}|${metric['chip']}`;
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

/** Returns null when no Prometheus service answers. */
export async function fetchGpuMetrics(): Promise<GpuMetrics | null> {
  const prometheusPath = await findPrometheusPath();
  if (!prometheusPath) return null;

  const [chips, power, powerMax, nodeNames] = await Promise.all([
    queryPrometheus(QUERIES.chips, prometheusPath),
    queryPrometheus(QUERIES.power, prometheusPath),
    queryPrometheus(QUERIES.powerMax, prometheusPath),
    queryPrometheus(QUERIES.nodeNames, prometheusPath),
  ]);

  const nodeNameByInstance = new Map(
    nodeNames.map(({ metric }) => [metric['instance'], metric['nodename'] ?? metric['node']])
  );
  const powerByChip = getValuePerChip(power);
  const powerMaxByChip = getValuePerChip(powerMax);

  return {
    chips: chips
      .map(({ metric }) => {
        const instance = metric['instance'] ?? '';
        const key = getChipKey(metric);
        return {
          nodeName: nodeNameByInstance.get(instance) ?? instance,
          chip: metric['chip'] ?? '',
          driver: metric['chip_name'] ?? '',
          instance,
          powerWatts: powerByChip.get(key) ?? null,
          powerMaxWatts: powerMaxByChip.get(key) ?? null,
        };
      })
      .sort((a, b) => a.nodeName.localeCompare(b.nodeName) || a.chip.localeCompare(b.chip)),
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
