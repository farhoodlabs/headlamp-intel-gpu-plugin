import { render, screen, within } from '@testing-library/react';
import React from 'react';
import { describe, expect, it, vi } from 'vitest';
import { IntelGpuContextValue, useIntelGpuContext } from '../api/IntelGpuDataContext';
import { makeContainer, makeContext, makePod, REJECTED, UNSCHEDULABLE } from '../test/fixtures';
import PodsPage from './PodsPage';

vi.mock('@kinvolk/headlamp-plugin/lib/CommonComponents', () => import('../test/commonComponents'));
vi.mock('../api/IntelGpuDataContext', () => ({ useIntelGpuContext: vi.fn() }));

function renderPage(context: Partial<IntelGpuContextValue> = {}) {
  vi.mocked(useIntelGpuContext).mockReturnValue(makeContext(context));
  render(<PodsPage />);
}

const section = (title: string) =>
  within(screen.getByRole('heading', { name: title }).closest('section')!);

describe('PodsPage', () => {
  it('shows a loader while loading', () => {
    renderPage({ loading: true });
    expect(screen.getByRole('progressbar')).toBeInTheDocument();
  });

  it('explains an empty page, but not when pods could not be listed', () => {
    renderPage();
    expect(screen.getByText('No GPU Pods Found')).toBeInTheDocument();
  });

  it('shows an error instead of claiming there are no pods', () => {
    renderPage({ error: 'Could not load pods: boom' });
    expect(screen.getByText('Could not load pods: boom')).toBeInTheDocument();
    expect(screen.queryByText('No GPU Pods Found')).not.toBeInTheDocument();
  });

  it('says why pods failed or cannot start', () => {
    renderPage({
      gpuPods: [
        makePod('ok'),
        makePod('rejected', { status: REJECTED }),
        makePod('waiting', { status: UNSCHEDULABLE, nodeName: '' }),
      ],
    });
    const attention = section('Needs Attention');
    expect(attention.getByText('UnexpectedAdmissionError')).toBeInTheDocument();
    expect(attention.getByText(/no healthy devices present/)).toBeInTheDocument();
    expect(attention.getByText(/Insufficient gpu.intel.com\/i915/)).toBeInTheDocument();
    expect(attention.queryByText('ok')).not.toBeInTheDocument();
  });

  it('hides the attention table when every pod is healthy', () => {
    renderPage({ gpuPods: [makePod()] });
    expect(screen.queryByText('Needs Attention')).not.toBeInTheDocument();
  });

  it('marks pods that run but are not ready', () => {
    renderPage({ gpuPods: [makePod('p', { status: { phase: 'Running' } })] });
    expect(section('All GPU Pods').getByText('Not Ready')).toHaveAttribute(
      'data-status',
      'warning'
    );
  });

  it('lists each GPU container, including init containers, and what the pod uses it for', () => {
    renderPage({
      gpuPods: [
        makePod('job', { initContainers: [makeContainer('warmup')] }),
        makePod('exporter', { containers: [makeContainer('c', 'monitoring')] }),
      ],
    });
    const all = section('All GPU Pods');
    expect(all.getByText('warmup (init) — GPU (i915): 1')).toBeInTheDocument();
    expect(all.getByText('main — GPU (i915): 1')).toBeInTheDocument();
    expect(all.getByText('c — GPU monitoring: 1')).toBeInTheDocument();
    expect(all.getByText('Monitoring')).toBeInTheDocument();
  });
});
