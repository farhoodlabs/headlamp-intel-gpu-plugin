import { render, screen, within } from '@testing-library/react';
import React from 'react';
import { describe, expect, it, vi } from 'vitest';
import { IntelGpuContextValue, useIntelGpuContext } from '../api/IntelGpuDataContext';
import { makeContainer, makeContext, makeNode, makePod, REJECTED } from '../test/fixtures';
import NodesPage from './NodesPage';

vi.mock('@kinvolk/headlamp-plugin/lib/CommonComponents', () => import('../test/commonComponents'));
vi.mock('../api/IntelGpuDataContext', () => ({ useIntelGpuContext: vi.fn() }));

function renderPage(context: Partial<IntelGpuContextValue> = {}) {
  vi.mocked(useIntelGpuContext).mockReturnValue(makeContext(context));
  render(<NodesPage />);
}

describe('NodesPage', () => {
  it('shows a loader while loading', () => {
    renderPage({ loading: true });
    expect(screen.getByRole('progressbar')).toBeInTheDocument();
  });

  it('explains an empty page', () => {
    renderPage();
    expect(screen.getByText('No GPU Nodes Found')).toBeInTheDocument();
  });

  it('does not claim there are no GPU nodes when they could not be listed', () => {
    renderPage({ error: 'You do not have permission to list nodes.' });
    expect(screen.getByText('You do not have permission to list nodes.')).toBeInTheDocument();
    expect(screen.queryByText('No GPU Nodes Found')).not.toBeInTheDocument();
  });

  it('shows GPUs, allocation and pods per node', () => {
    renderPage({
      gpuNodes: [
        makeNode(),
        makeNode('gpu-node-2', { status: { conditions: [{ type: 'Ready', status: 'False' }] } }),
      ],
      gpuPods: [
        makePod('encoder', { containers: [makeContainer('c', 'i915', '2')] }),
        makePod('exporter', { containers: [makeContainer('c', 'monitoring')] }),
        makePod('rejected', { status: REJECTED }),
      ],
    });

    const [, first, second] = within(screen.getAllByRole('table')[0]).getAllByRole('row');
    const cells = within(first)
      .getAllByRole('cell')
      .map(cell => cell.textContent);
    expect(cells.slice(0, 6)).toEqual([
      'gpu-node-1',
      'Ready',
      'Discrete',
      '1 (12 slots)',
      '2/12 (17%)',
      '2',
    ]);
    expect(second).toHaveTextContent('Not Ready');

    // The finished pod is left out of the node's card as well.
    expect(screen.getByRole('link', { name: 'encoder' })).toBeInTheDocument();
    expect(screen.queryByText('rejected')).not.toBeInTheDocument();
    expect(screen.getByText('GPU (i915) allocatable').nextElementSibling).toHaveTextContent('12');
  });
});
