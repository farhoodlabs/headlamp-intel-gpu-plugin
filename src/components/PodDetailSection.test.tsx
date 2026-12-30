import { render, screen } from '@testing-library/react';
import React from 'react';
import { describe, expect, it, vi } from 'vitest';
import { makeContainer, makePod, REJECTED } from '../test/fixtures';
import PodDetailSection from './PodDetailSection';

vi.mock('@kinvolk/headlamp-plugin/lib/CommonComponents', () => import('../test/commonComponents'));

const row = (name: string) => screen.getByText(name).nextElementSibling?.textContent;

describe('PodDetailSection', () => {
  it('shows requests per container and links to the node', () => {
    render(<PodDetailSection pod={makePod('p', { initContainers: [makeContainer('warmup')] })} />);
    expect(row('main')).toBe('GPU (i915): 1');
    expect(row('warmup (init)')).toBe('GPU (i915): 1');
    expect(screen.getByRole('link', { name: 'gpu-node-1' })).toHaveAttribute(
      'href',
      '/node/gpu-node-1'
    );
    expect(screen.queryByText('Reason')).not.toBeInTheDocument();
  });

  it('shows a limit that differs from the request', () => {
    const container = makeContainer('main');
    container.resources!.limits = { 'gpu.intel.com/i915': '2' };
    render(<PodDetailSection pod={makePod('p', { containers: [container] })} />);
    expect(row('main')).toBe('GPU (i915): 1 (limit 2)');
  });

  it('explains why the pod failed', () => {
    render(<PodDetailSection pod={makePod('p', { status: REJECTED })} />);
    expect(row('Reason')).toBe('UnexpectedAdmissionError');
    expect(row('Message')).toMatch(/no healthy devices present/);
  });
});
