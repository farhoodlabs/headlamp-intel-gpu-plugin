import { render, screen } from '@testing-library/react';
import React from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { useNodeGpuPods } from '../api/IntelGpuDataContext';
import { makeNode, makePod } from '../test/fixtures';
import NodeDetailSection from './NodeDetailSection';

vi.mock('@kinvolk/headlamp-plugin/lib/CommonComponents', () => import('../test/commonComponents'));
vi.mock('../api/IntelGpuDataContext', () => ({ useNodeGpuPods: vi.fn() }));

const row = (name: string) => screen.getByText(name).nextElementSibling?.textContent;

beforeEach(() => {
  vi.mocked(useNodeGpuPods).mockReturnValue({ items: [], loading: false, error: null });
});

describe('NodeDetailSection', () => {
  it('shows the same numbers as the GPU Nodes page', () => {
    vi.mocked(useNodeGpuPods).mockReturnValue({
      items: [makePod('a'), makePod('b')],
      loading: false,
      error: null,
    });
    render(<NodeDetailSection node={makeNode()} cluster="main" />);
    expect(useNodeGpuPods).toHaveBeenCalledWith('gpu-node-1', 'main');
    expect(row('GPU Type')).toBe('Discrete');
    expect(row('GPUs')).toBe('1 (12 slots)');
    expect(row('Allocated')).toBe('2/12 (17%)');
    expect(row('GPU Pods')).toBe('a, b');
  });

  it('shows the node while its pods load', () => {
    vi.mocked(useNodeGpuPods).mockReturnValue({ items: [], loading: true, error: null });
    render(<NodeDetailSection node={makeNode()} />);
    expect(row('GPU Type')).toBe('Discrete');
    expect(row('Allocated')).toBe('Loading…');
  });

  it('does not show 0 allocated when the pods could not be listed', () => {
    const error = 'You do not have permission to list pods.';
    vi.mocked(useNodeGpuPods).mockReturnValue({ items: [], loading: false, error });
    render(<NodeDetailSection node={makeNode()} />);
    expect(row('Allocated')).toBe(error);
  });

  it('points out a node with a GPU that the device plugin does not offer', () => {
    render(<NodeDetailSection node={makeNode('n', { status: {} })} />);
    expect(row('Device plugin')).toMatch(/Not offering GPUs/);
    expect(row('GPU Pods')).toBe('None');
  });
});

it('excludes terminal pods and avoids claims about restricted allocations', () => {
  vi.mocked(useNodeGpuPods).mockReturnValue({
    items: [makePod('history', { status: { phase: 'Failed' } }), makePod('live')],
    loading: false,
    error: null,
    restricted: true,
  });
  render(<NodeDetailSection node={makeNode()} />);
  expect(row('Visible GPU Pods')).toBe('live');
  expect(row('Allocated')).toMatch(/Unknown/);
});
