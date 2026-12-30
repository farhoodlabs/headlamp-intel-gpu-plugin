import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import React from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import es from '../../locales/es/translation.json';
import { useIntelGpuNodes } from '../api/IntelGpuDataContext';
import { fetchGpuMetrics, GpuChipMetrics } from '../api/metrics';
import { english, TranslationContext } from '../i18n';
import { makeNode } from '../test/fixtures';
import MetricsPage from './MetricsPage';

vi.mock('@kinvolk/headlamp-plugin/lib', () => ({
  ApiProxy: { request: vi.fn() },
  ConfigStore: class {
    get = () => ({});
  },
}));
vi.mock('@kinvolk/headlamp-plugin/lib/CommonComponents', () => import('../test/commonComponents'));
vi.mock('../api/IntelGpuDataContext', () => ({ useIntelGpuNodes: vi.fn() }));
vi.mock('../api/metrics', async importOriginal => ({
  ...(await importOriginal<typeof import('../api/metrics')>()),
  fetchGpuMetrics: vi.fn(),
}));

const makeChip = (overrides: Partial<GpuChipMetrics> = {}): GpuChipMetrics => ({
  nodeName: 'gpu-node-1',
  chip: 'pci0',
  driver: 'i915',
  instance: 'a:9100',
  powerWatts: 45.3,
  powerMaxWatts: 120,
  ...overrides,
});

const row = (name: string, index = 0) =>
  screen.getAllByText(name)[index].nextElementSibling?.textContent;

/** Renders the page and waits for the first fetch to finish */
async function renderPage(chips: GpuChipMetrics[] | null) {
  vi.mocked(fetchGpuMetrics).mockResolvedValue(
    chips && { chips, fetchedAt: '2026-01-01T10:00:00Z' }
  );
  render(<MetricsPage />);
  await screen.findByRole('button', { name: 'Refresh metrics' });
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(useIntelGpuNodes).mockReturnValue({ items: [], loading: false, error: null });
});

describe('MetricsPage', () => {
  it('translates accessible controls and preserves interpolation in the Spanish catalog', async () => {
    for (const [key, value] of Object.entries(es)) {
      expect(value).toBeTruthy();
      const tokens = (text: string) => text.match(/{{\w+}}/g)?.sort() ?? [];
      expect(tokens(value)).toEqual(tokens(key));
    }
    vi.mocked(fetchGpuMetrics).mockResolvedValue({ chips: [makeChip()], fetchedAt: '2026-01-01' });
    render(
      <TranslationContext.Provider
        value={(key, values) => english(es[key as keyof typeof es] ?? key, values)}
      >
        <MetricsPage />
      </TranslationContext.Provider>
    );
    expect(await screen.findByRole('button', { name: 'Actualizar métricas' })).toBeEnabled();
    expect(row('Potencia total')).toBe('45.3 W de 120.0 W (38%)');
  });

  it('shows the heading and a loader while querying', async () => {
    vi.mocked(fetchGpuMetrics).mockReturnValue(new Promise(() => {}));
    render(<MetricsPage />);
    expect(screen.getByRole('heading', { name: 'Intel GPU — Metrics' })).toBeInTheDocument();
    expect(screen.getByRole('progressbar')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Refreshing metrics' })).toBeDisabled();
  });

  it('shows each GPU and the total', async () => {
    await renderPage([
      makeChip(),
      makeChip({ nodeName: 'gpu-node-2', instance: 'b:9100', driver: 'xe', powerWatts: 14.7 }),
    ]);
    expect(row('Total Power')).toBe('60.0 W of 240.0 W (25%)');
    expect(row('GPUs Reporting')).toBe('2');
    // The first "Power" is the availability note's, which comes last on the page.
    expect(screen.getByRole('heading', { name: 'gpu-node-1 — pci0' })).toBeInTheDocument();
    expect(row('Power', 0)).toBe('45.3 W of 120.0 W (38%)');
    expect(row('Power', 1)).toBe('14.7 W of 120.0 W (12%)');
    expect(row('Driver', 1)).toBe('xe');
    expect(useIntelGpuNodes).not.toHaveBeenCalled();
  });

  it('leaves GPUs without data out of the total and says so', async () => {
    await renderPage([makeChip(), makeChip({ instance: 'b:9100', powerWatts: null })]);
    expect(row('GPUs Reporting')).toBe('1 of 2');
    expect(row('Total Power')).toBe('45.3 W of 120.0 W (38%)');
    expect(screen.getByText(/No usable energy samples/)).toBeInTheDocument();
  });

  it('does not link an exporter or a hostname as a Node', async () => {
    await renderPage([makeChip({ nodeName: 'exporter:9100' })]);
    expect(screen.queryByRole('link')).toBeNull();
    expect(row('Exporter')).toBe('exporter:9100');
  });

  it('keeps a denied node list distinct from an empty one', async () => {
    vi.mocked(useIntelGpuNodes).mockReturnValue({
      items: [],
      loading: false,
      error: 'Access denied',
    });
    await renderPage([]);
    expect(row('GPU Nodes')).toBe('Access denied');
  });

  it('shows power alone when a GPU has no limit', async () => {
    await renderPage([makeChip({ powerMaxWatts: null })]);
    expect(row('Total Power')).toBe('45.3 W');
  });

  it('names the GPU nodes when Prometheus has no data for them', async () => {
    vi.mocked(useIntelGpuNodes).mockReturnValue({
      items: [makeNode()],
      loading: false,
      error: null,
    });
    await renderPage([]);
    expect(screen.getByText('No Intel GPU Metrics in Prometheus')).toBeInTheDocument();
    expect(row('GPU Nodes')).toBe('gpu-node-1');
  });

  it('says which services it tried when none answers', async () => {
    await renderPage(null);
    expect(screen.getByText('Prometheus Unreachable')).toBeInTheDocument();
    expect(row('Tried')).toContain('monitoring/prometheus:9090');
  });

  it('shows a failed query and recovers on refresh', async () => {
    vi.mocked(fetchGpuMetrics).mockRejectedValueOnce(new Error('query timed out'));
    vi.mocked(fetchGpuMetrics).mockResolvedValue({ chips: [makeChip()], fetchedAt: '2026-01-01' });
    render(<MetricsPage />);
    expect(await screen.findByText('query timed out')).toBeInTheDocument();

    fireEvent.click(await screen.findByRole('button', { name: 'Refresh metrics' }));
    expect(await screen.findByText('GPU Power Summary')).toBeInTheDocument();
    await waitFor(() => expect(screen.queryByText('query timed out')).not.toBeInTheDocument());
  });
});
