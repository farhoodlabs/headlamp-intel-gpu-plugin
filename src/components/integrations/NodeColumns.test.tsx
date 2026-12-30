import { render } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { makeNode } from '../../test/fixtures';
import { intelGpuNodeColumn } from './NodeColumns';

const { id, getValue, render: renderCell } = intelGpuNodeColumn;

describe('intelGpuNodeColumn', () => {
  it('has a stable id, so saved column settings keep working', () => {
    expect(id).toBe('intel-gpu');
  });

  it('gives a plain value to sort and filter by', () => {
    expect(getValue({ jsonData: makeNode() })).toBe('Discrete ×1');
    expect(getValue({ jsonData: { metadata: { name: 'cpu-only' } } })).toBe('');
  });

  it('does not guess the type or number of GPUs', () => {
    const node = makeNode('n', { metadata: { name: 'n' } });
    expect(getValue({ jsonData: node })).toBe('Yes');
  });

  it('shows a dash for other nodes', () => {
    const { container } = render(renderCell({ jsonData: { metadata: { name: 'cpu-only' } } }));
    expect(container).toHaveTextContent('—');
  });
});
