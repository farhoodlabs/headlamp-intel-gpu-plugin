import { render, screen, within } from '@testing-library/react';
import React from 'react';
import { describe, expect, it, vi } from 'vitest';
import { IntelGpuContextValue, useIntelGpuContext } from '../api/IntelGpuDataContext';
import {
  makeContainer,
  makeContext,
  makeDevicePlugin,
  makeNode,
  makePod,
  REJECTED,
} from '../test/fixtures';
import OverviewPage from './OverviewPage';

vi.mock('@kinvolk/headlamp-plugin/lib/CommonComponents', () => import('../test/commonComponents'));
vi.mock('../api/IntelGpuDataContext', () => ({ useIntelGpuContext: vi.fn() }));

function renderPage(context: Partial<IntelGpuContextValue> = {}) {
  vi.mocked(useIntelGpuContext).mockReturnValue(makeContext(context));
  render(<OverviewPage />);
}

const section = (title: string) =>
  within(screen.getByRole('heading', { name: title }).closest('section')!);
const row = (title: string, name: string) =>
  section(title).getByText(name).nextElementSibling?.textContent;

describe('OverviewPage', () => {
  it.each([
    ['0', '1 requested, 0 allocatable', '0'],
    [undefined, '1 requested, allocatable unknown', 'Unknown'],
  ])('preserves requests at allocatable %s', (slots, expected, free) => {
    renderPage({
      gpuNodes: [
        makeNode('gpu-node-1', {
          status: {
            capacity: { 'gpu.intel.com/i915': '1' },
            allocatable: slots ? { 'gpu.intel.com/i915': slots } : {},
          },
        }),
      ],
      gpuPods: [makePod()],
    });
    expect(row('GPU Allocation', 'Allocated')).toBe(expected);
    expect(row('GPU Allocation', 'Free slots')).toBe(free);
  });
  it('shows a loader while loading', () => {
    renderPage({ loading: true });
    expect(screen.getByRole('progressbar')).toHaveTextContent('Loading Intel GPU data...');
  });

  it('shows errors along with the data that did load', () => {
    renderPage({ error: 'You do not have permission to list nodes.', gpuPods: [makePod()] });
    expect(screen.getByText('You do not have permission to list nodes.')).toBeInTheDocument();
    expect(row('GPU Workloads', 'GPU Pods')).toBe('1');
    // Not "0 GPU nodes", which would be a guess.
    expect(screen.queryByRole('heading', { name: 'GPU Nodes' })).not.toBeInTheDocument();
  });

  it.each(['missing', 'available'] as const)(
    'offers installation help when nothing is found and the CRD is %s',
    crdStatus => {
      renderPage({ pluginInstalled: false, crdStatus });
      expect(screen.getByText('Plugin Not Detected')).toBeInTheDocument();
    }
  );

  it('does not claim the plugin is missing when it could not look', () => {
    const crdError = 'You do not have permission to list GpuDevicePlugins.';
    renderPage({ pluginInstalled: false, crdStatus: 'error', crdError });
    expect(screen.queryByText('Plugin Not Detected')).not.toBeInTheDocument();
    expect(screen.getByText(crdError)).toBeInTheDocument();
  });

  it('does not claim the plugin is missing while still looking', () => {
    renderPage({ pluginInstalled: false, crdStatus: 'loading' });
    expect(screen.queryByText('Plugin Not Detected')).not.toBeInTheDocument();
    expect(screen.getByRole('progressbar')).toBeInTheDocument();
  });

  it('notes limited visibility when the plugin runs without the CRD', () => {
    renderPage({ crdStatus: 'missing', pluginPods: [makePod('daemon')] });
    expect(screen.getByText(/GpuDevicePlugin CRD not found/)).toBeInTheDocument();
    expect(section('Plugin Daemon Pods').getByText('daemon')).toBeInTheDocument();
  });

  it('shows device plugins with their status', () => {
    renderPage({ devicePlugins: [makeDevicePlugin()] });
    expect(section('Device Plugin Status').getByText('1/1 ready')).toHaveAttribute(
      'data-status',
      'success'
    );
  });

  it('counts physical GPUs and allocates slots', () => {
    renderPage({
      gpuNodes: [makeNode('gpu-node-1'), makeNode('gpu-node-2'), makeNode('gpu-node-3')],
      gpuPods: [
        makePod('a'),
        makePod('b', { containers: [makeContainer('c', 'i915', '4')] }),
        makePod('exporter', { containers: [makeContainer('c', 'monitoring')] }),
        makePod('rejected', { status: REJECTED }),
      ],
    });
    expect(row('GPU Nodes', 'Physical GPUs')).toBe('3');
    expect(row('GPU Nodes', 'With discrete GPUs')).toBe('3');
    expect(row('GPU Allocation', 'Allocated')).toBe('5/36 (14%)');
    expect(row('GPU Allocation', 'Free slots')).toBe('31');
    expect(row('GPU Workloads', 'GPU Pods')).toBe('3');
    expect(row('GPU Workloads', 'Running')).toBe('2');
    expect(row('GPU Workloads', 'Failed')).toBe('1');
    expect(row('GPU Workloads', 'Monitoring pods')).toMatch(/^1 /);
  });

  it('leaves out the number of GPUs when a node does not say', () => {
    const node = makeNode('n', { metadata: { name: 'n' } });
    renderPage({ gpuNodes: [makeNode(), node] });
    expect(section('GPU Nodes').queryByText('Physical GPUs')).not.toBeInTheDocument();
    expect(row('GPU Nodes', 'GPU type unknown')).toBe('1');
  });

  it('says when the list of active pods is cut short', () => {
    renderPage({ gpuPods: Array.from({ length: 12 }, (_, i) => makePod(`pod-${i}`)) });
    const active = section('Active GPU Pods');
    expect(active.getAllByRole('row')).toHaveLength(11);
    expect(active.getByText(/Showing 10 of 12/)).toBeInTheDocument();
    expect(active.getByRole('link', { name: 'pod-0' })).toHaveAttribute(
      'href',
      '/pod/default/pod-0'
    );
  });
});
