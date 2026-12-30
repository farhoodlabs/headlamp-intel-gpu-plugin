import { beforeEach, describe, expect, it, vi } from 'vitest';

// Mock ApiProxy before importing modules that depend on it
vi.mock('@kinvolk/headlamp-plugin/lib', () => ({
  ApiProxy: { request: vi.fn(), clusterRequest: vi.fn() },
  ConfigStore: vi.fn().mockImplementation(() => ({
    get: vi.fn(() => ({})),
    set: vi.fn(),
    update: vi.fn(),
    useConfig: vi.fn(() => () => ({})),
  })),
}));

import { ApiProxy } from '@kinvolk/headlamp-plugin/lib';
import {
  fetchGpuMetrics,
  formatPercent,
  formatWatts,
  getCheckedServicesDescription,
} from './metrics';
import {
  DEFAULT_PROMETHEUS_SERVICES,
  getPrometheusServiceCandidates,
  prometheusConfigStore,
  validatePrometheusConfig,
} from './pluginConfig';

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function mockRequestFailure(): void {
  vi.mocked(ApiProxy.request).mockRejectedValue(new Error('404 Not Found'));
}

function mockRequestWithChipResults(): void {
  // Call 0: discovery check (findPrometheusPath) — returns success
  // Calls 1-4: actual metric queries (chip, energy rate, power max, uname)
  const calls: Record<number, unknown> = {
    0: {
      // discovery check — just needs status: success
      status: 'success',
      data: { resultType: 'vector', result: [] },
    },
    1: {
      // chip identification query
      status: 'success',
      data: {
        resultType: 'vector',
        result: [
          {
            metric: { chip: '0000:09:01_0', instance: 'exporter.example:9100', chip_name: 'i915' },
            value: [1234567890, '1'],
          },
        ],
      },
    },
    2: {
      // energy rate query
      status: 'success',
      data: {
        resultType: 'vector',
        result: [
          {
            metric: { chip: '0000:09:01_0', instance: 'exporter.example:9100' },
            value: [1234567890, '45.3'],
          },
        ],
      },
    },
    3: {
      // power max query
      status: 'success',
      data: {
        resultType: 'vector',
        result: [
          {
            metric: { chip: '0000:09:01_0', instance: 'exporter.example:9100' },
            value: [1234567890, '120'],
          },
        ],
      },
    },
    4: {
      // uname query
      status: 'success',
      data: {
        resultType: 'vector',
        result: [
          {
            metric: { instance: 'exporter.example:9100', nodename: 'gpu-node-1' },
            value: [1234567890, '1'],
          },
        ],
      },
    },
  };
  let callIndex = 0;
  vi.mocked(ApiProxy.request).mockImplementation(() => {
    const result = calls[callIndex] ?? {
      status: 'success',
      data: { resultType: 'vector', result: [] },
    };
    callIndex++;
    return Promise.resolve(result);
  });
}

// ---------------------------------------------------------------------------
// Tests
// ---------------------------------------------------------------------------

describe('metrics — pluginConfig', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    // Reset config store to empty defaults
    vi.mocked(prometheusConfigStore.get).mockReturnValue({
      prometheusNamespace: '',
      prometheusService: '',
      prometheusPort: '',
    });
  });

  describe('getPrometheusServiceCandidates — default behavior', () => {
    it('returns only the built-in defaults when no config is set', () => {
      const candidates = getPrometheusServiceCandidates();
      // No custom config → only the 3 built-in defaults
      expect(candidates).toHaveLength(3);
      expect(candidates).toEqual([...DEFAULT_PROMETHEUS_SERVICES]);
    });

    it('includes the built-in kube-prometheus-stack-prometheus as first default', () => {
      const candidates = getPrometheusServiceCandidates();
      expect(candidates[0]).toEqual({
        namespace: 'monitoring',
        service: 'kube-prometheus-stack-prometheus',
        port: '9090',
      });
    });

    it('includes prometheus-operated as second default', () => {
      const candidates = getPrometheusServiceCandidates();
      expect(candidates[1]).toEqual({
        namespace: 'monitoring',
        service: 'prometheus-operated',
        port: '9090',
      });
    });

    it('includes prometheus as third default', () => {
      const candidates = getPrometheusServiceCandidates();
      expect(candidates[2]).toEqual({
        namespace: 'monitoring',
        service: 'prometheus',
        port: '9090',
      });
    });
  });

  describe('getPrometheusServiceCandidates — custom config', () => {
    it('prepends custom service when all three fields are configured', () => {
      vi.mocked(prometheusConfigStore.get).mockReturnValue({
        prometheusNamespace: 'observability',
        prometheusService: 'monitoring-kube-prometheus-prometheus',
        prometheusPort: '9090',
      });
      const candidates = getPrometheusServiceCandidates();
      // Custom first, then 3 defaults = 4 total
      expect(candidates).toHaveLength(4);
      expect(candidates[0]).toEqual({
        namespace: 'observability',
        service: 'monitoring-kube-prometheus-prometheus',
        port: '9090',
      });
    });

    it('does not add custom candidate when only namespace is set', () => {
      vi.mocked(prometheusConfigStore.get).mockReturnValue({
        prometheusNamespace: 'observability',
        prometheusService: '',
        prometheusPort: '',
      });
      const candidates = getPrometheusServiceCandidates();
      // Only defaults, since the service name is missing
      expect(candidates).toHaveLength(3);
      expect(candidates[0].namespace).toBe('monitoring');
    });

    it('does not add custom candidate when only service is set', () => {
      vi.mocked(prometheusConfigStore.get).mockReturnValue({
        prometheusNamespace: '',
        prometheusService: 'my-prometheus',
        prometheusPort: '',
      });
      const candidates = getPrometheusServiceCandidates();
      expect(candidates).toHaveLength(3);
    });

    it('preserves built-in defaults after custom candidate', () => {
      vi.mocked(prometheusConfigStore.get).mockReturnValue({
        prometheusNamespace: 'custom-ns',
        prometheusService: 'custom-prom',
        prometheusPort: '9091',
      });
      const candidates = getPrometheusServiceCandidates();
      expect(candidates[0].namespace).toBe('custom-ns');
      expect(candidates[1]).toEqual(DEFAULT_PROMETHEUS_SERVICES[0]);
      expect(candidates[2]).toEqual(DEFAULT_PROMETHEUS_SERVICES[1]);
      expect(candidates[3]).toEqual(DEFAULT_PROMETHEUS_SERVICES[2]);
    });
  });
});

describe('metrics — validatePrometheusConfig', () => {
  const candidateFor = (namespace: string, service: string, port = '') =>
    getPrometheusServiceCandidates({
      prometheusNamespace: namespace,
      prometheusService: service,
      prometheusPort: port,
    });

  it('accepts an empty config, port numbers and port names', () => {
    expect(validatePrometheusConfig({})).toEqual({});
    for (const prometheusPort of ['', '80', '65535', 'http-web']) {
      expect(
        validatePrometheusConfig({
          prometheusNamespace: 'obs',
          prometheusService: 'prom',
          prometheusPort,
        })
      ).toEqual({});
    }
  });

  it('defaults the port and trims whitespace', () => {
    expect(candidateFor(' obs ', ' prom ')[0]).toEqual({
      namespace: 'obs',
      service: 'prom',
      port: '9090',
    });
  });

  it.each([
    ['../../secrets', 'prom', '9090'],
    ['obs', 'prom/proxy?x=', '9090'],
    ['obs', 'Prom', '9090'],
    ['obs', 'prom', '0'],
    ['obs', 'prom', '70000'],
    ['obs', 'prom', '9090/proxy'],
  ])('never builds a request path from %s / %s / %s', (namespace, service, port) => {
    expect(candidateFor(namespace, service, port)).toEqual([...DEFAULT_PROMETHEUS_SERVICES]);
  });
});

describe('metrics — getCheckedServicesDescription', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(prometheusConfigStore.get).mockReturnValue({
      prometheusNamespace: '',
      prometheusService: '',
      prometheusPort: '',
    });
  });

  it('describes default services when no config is set', () => {
    const desc = getCheckedServicesDescription();
    expect(desc).toContain('monitoring/kube-prometheus-stack-prometheus:9090');
  });

  it('includes custom service in description when configured', () => {
    vi.mocked(prometheusConfigStore.get).mockReturnValue({
      prometheusNamespace: 'observability',
      prometheusService: 'monitoring-kube-prometheus-prometheus',
      prometheusPort: '9090',
    });
    const desc = getCheckedServicesDescription();
    expect(desc).toContain('observability/monitoring-kube-prometheus-prometheus:9090');
    // Still includes defaults
    expect(desc).toContain('kube-prometheus-stack-prometheus:9090');
  });
});

describe('metrics — fetchGpuMetrics discovery', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(prometheusConfigStore.get).mockReturnValue({
      prometheusNamespace: '',
      prometheusService: '',
      prometheusPort: '',
    });
  });

  it('returns null when no Prometheus service is reachable (all defaults fail)', async () => {
    mockRequestFailure();
    const result = await fetchGpuMetrics();
    expect(result).toBeNull();
  });

  it('queries default service candidates when no custom config is set', async () => {
    mockRequestFailure();
    await fetchGpuMetrics();
    const calls = vi.mocked(ApiProxy.request).mock.calls;
    // First call should be to the first default service (kube-prometheus-stack-prometheus)
    const firstPath = calls[0][0] as string;
    expect(firstPath).toContain('monitoring');
    expect(firstPath).toContain('kube-prometheus-stack-prometheus');
    expect(firstPath).toContain('9090');
  });

  it('queries custom service first when config is set', async () => {
    vi.mocked(prometheusConfigStore.get).mockReturnValue({
      prometheusNamespace: 'observability',
      prometheusService: 'monitoring-kube-prometheus-prometheus',
      prometheusPort: '9090',
    });
    mockRequestFailure();
    await fetchGpuMetrics();
    const calls = vi.mocked(ApiProxy.request).mock.calls;
    // First call should be to the custom service
    const firstPath = calls[0][0] as string;
    expect(firstPath).toContain('observability');
    expect(firstPath).toContain('monitoring-kube-prometheus-prometheus');
  });

  it('succeeds when custom service is reachable', async () => {
    vi.mocked(prometheusConfigStore.get).mockReturnValue({
      prometheusNamespace: 'observability',
      prometheusService: 'monitoring-kube-prometheus-prometheus',
      prometheusPort: '9090',
    });
    mockRequestWithChipResults();
    const result = await fetchGpuMetrics();
    expect(result).not.toBeNull();
    expect(result!.chips).toHaveLength(1);
    expect(result!.chips[0].nodeName).toBe('gpu-node-1');
    expect(result!.chips[0].powerWatts).toBe(45.3);
    expect(result!.chips[0].powerMaxWatts).toBe(120);
  });

  it('falls back to defaults when custom service fails', async () => {
    vi.mocked(prometheusConfigStore.get).mockReturnValue({
      prometheusNamespace: 'observability',
      prometheusService: 'monitoring-kube-prometheus-prometheus',
      prometheusPort: '9090',
    });

    // First call (custom service) fails, subsequent calls (defaults) succeed
    let callCount = 0;
    vi.mocked(ApiProxy.request).mockImplementation(() => {
      callCount++;
      if (callCount === 1) {
        // Custom service discovery check fails
        return Promise.reject(new Error('404'));
      }
      // Default service discovery check succeeds, then return chip data
      if (callCount === 2) {
        return Promise.resolve({
          status: 'success',
          data: { resultType: 'vector', result: [] },
        });
      }
      // Subsequent calls for actual metric queries
      return Promise.resolve({
        status: 'success',
        data: { resultType: 'vector', result: [] },
      });
    });

    const result = await fetchGpuMetrics();
    expect(result).not.toBeNull();
    expect(result?.source).toBe('monitoring/kube-prometheus-stack-prometheus:9090');
    // Should have tried custom first, then default
    const calls = vi.mocked(ApiProxy.request).mock.calls;
    const firstPath = calls[0][0] as string;
    expect(firstPath).toContain('observability');
    const secondPath = calls[1][0] as string;
    expect(secondPath).toContain('monitoring');
    expect(secondPath).toContain('kube-prometheus-stack-prometheus');
  });

  it('succeeds with default services when no custom config is set', async () => {
    mockRequestWithChipResults();
    const result = await fetchGpuMetrics();
    expect(result).not.toBeNull();
    expect(result!.chips).toHaveLength(1);
  });
});

describe('metrics — fetchGpuMetrics results', () => {
  type Sample = [labels: Record<string, string>, value: string];

  /** Answers each query by what it asks for, so tests do not depend on request order */
  function mockPrometheus(samples: Record<'chips' | 'power' | 'limit' | 'names', Sample[]>) {
    const requested: string[] = [];
    vi.mocked(ApiProxy.request).mockImplementation(async path => {
      const query = decodeURIComponent(String(path).split('query=')[1]);
      requested.push(query);
      const kind = query.startsWith('rate(')
        ? 'power'
        : query.startsWith('node_hwmon_power_max_watt')
        ? 'limit'
        : query.startsWith('node_hwmon_chip_names')
        ? 'chips'
        : query.startsWith('node_uname_info')
        ? 'names'
        : null;
      const result = kind
        ? samples[kind].map(([metric, value]) => ({ metric, value: [0, value] }))
        : [];
      return { status: 'success', data: { resultType: 'vector', result } };
    });
    return requested;
  }

  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(prometheusConfigStore.get).mockReturnValue({});
  });

  it('keeps identical GPUs in different nodes apart', async () => {
    // The same hardware in each node gives the same PCI path in the chip label.
    const chip = '0000:02:01_0_0000:03:00_0';
    const on = (instance: string) => ({ chip, instance, chip_name: 'i915', sensor: 'energy1' });
    mockPrometheus({
      chips: [
        [on('a:9100'), '1'],
        [on('b:9100'), '1'],
        [on('c:9100'), '1'],
      ],
      power: [
        [on('a:9100'), '19.8'],
        [on('b:9100'), '16.77'],
        [on('c:9100'), '13.22'],
      ],
      limit: [
        [on('a:9100'), '31.25'],
        [on('b:9100'), '75'],
      ],
      names: [
        [{ instance: 'a:9100', nodename: 'node-3' }, '1'],
        [{ instance: 'b:9100', nodename: 'node-1' }, '1'],
      ],
    });

    const metrics = await fetchGpuMetrics();
    expect(metrics?.chips.map(c => [c.nodeName, c.powerWatts, c.powerMaxWatts])).toEqual([
      ['c:9100', 13.22, null],
      ['node-1', 16.77, 75],
      ['node-3', 19.8, 31.25],
    ]);
  });

  it('scopes discovery and queries to the selected cluster', async () => {
    const request = vi.mocked(ApiProxy.clusterRequest);
    request.mockResolvedValue({ status: 'success', data: { resultType: 'vector', result: [] } });
    await fetchGpuMetrics('west');
    expect(request).toHaveBeenCalledTimes(5);
    for (const [, options] of request.mock.calls) expect(options?.cluster).toBe('west');
    expect(ApiProxy.request).not.toHaveBeenCalled();
  });

  it('reports permissions, failed inventory, and actual service separately', async () => {
    const request = vi.mocked(ApiProxy.request);
    request.mockRejectedValue({ status: 403 });
    await expect(fetchGpuMetrics()).rejects.toMatchObject({ kind: 'permission' });
    request.mockResolvedValueOnce({ status: 'success' }).mockResolvedValue({ status: 'error' });
    await expect(fetchGpuMetrics()).rejects.toMatchObject({
      kind: 'query',
      services: 'monitoring/kube-prometheus-stack-prometheus:9090',
    });
  });

  it('retains readings when limits and host metadata fail', async () => {
    const metric = { instance: 'exporter:9100', node: 'worker', chip: 'pci0' };
    const result = {
      status: 'success',
      data: { resultType: 'vector', result: [{ metric, value: [0, '30'] }] },
    };
    vi.mocked(ApiProxy.request)
      .mockResolvedValueOnce(result)
      .mockResolvedValueOnce(result)
      .mockResolvedValueOnce(result)
      .mockRejectedValueOnce(new Error())
      .mockResolvedValueOnce({ status: 'error' });
    const metrics = await fetchGpuMetrics();
    expect(metrics?.failed).toHaveLength(2);
    expect(metrics?.chips[0]).toMatchObject({
      nodeLink: 'worker',
      powerWatts: 30,
      powerMaxWatts: null,
    });
  });

  it('uses a set filter and counts overlapping scrapes once per cluster and chip', async () => {
    const a = { instance: 'exporter:9100', chip: 'pci0', chip_name: 'xe', node: 'worker' };
    const b = { ...a, cluster: 'east' };
    const queries = mockPrometheus({
      chips: [
        [a, '1'],
        [{ ...a, job: 'duplicate' }, '1'],
        [b, '1'],
      ],
      power: [
        [a, '10'],
        [b, '12'],
      ],
      limit: [],
      names: [[{ ...a, nodename: 'os-host' }, '1']],
    });
    const metrics = await fetchGpuMetrics();
    expect(queries.filter(q => q.includes('and on(cluster,instance,chip)'))).toHaveLength(2);
    expect(metrics?.chips.map(c => [c.nodeName, c.nodeLink, c.powerWatts])).toEqual([
      ['worker', 'worker', 10],
      ['worker', undefined, 12],
    ]);
  });

  it('reads Xe GPUs and uses the whole-card sensor', async () => {
    const xe = (sensor: string) => ({ chip: 'pci0', instance: 'a:9100', chip_name: 'xe', sensor });
    const requested = mockPrometheus({
      chips: [[xe(''), '1']],
      power: [
        [xe('energy2'), '80'],
        [xe('energy1'), '110'],
      ],
      limit: [
        [xe('power2'), '150'],
        [xe('power1'), '190'],
      ],
      names: [],
    });

    const metrics = await fetchGpuMetrics();
    expect(metrics?.chips).toEqual([
      expect.objectContaining({ driver: 'xe', powerWatts: 110, powerMaxWatts: 190 }),
    ]);
    expect(requested).toContain('node_hwmon_chip_names{chip_name=~"i915|xe"}');
  });

  it('reports no value when Prometheus has too little history', async () => {
    const labels = { chip: 'pci0', instance: 'a:9100', chip_name: 'i915' };
    mockPrometheus({ chips: [[labels, '1']], power: [[labels, 'NaN']], limit: [], names: [] });
    expect((await fetchGpuMetrics())?.chips[0].powerWatts).toBeNull();
  });
});

describe('metrics — formatting', () => {
  it('formats watts and percentages', () => {
    expect(formatWatts(13.249)).toBe('13.2 W');
    expect(formatPercent(13, 26)).toBe('50%');
    expect(formatPercent(13, 0)).toBe('—');
  });
});
