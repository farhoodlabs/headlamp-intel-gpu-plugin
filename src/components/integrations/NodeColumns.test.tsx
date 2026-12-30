import { render } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { makeNode } from '../../test/fixtures';
import { addIntelGpuColumn, intelGpuNodeColumn } from './NodeColumns';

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

describe('addIntelGpuColumn', () => {
  const ids = (columns: unknown[]) =>
    columns.map(c => (typeof c === 'string' ? c : (c as { id: string }).id));

  it('goes right after Ready, so narrow windows do not hide it first', () => {
    // Headlamp mixes column names and column objects.
    const columns = ['name', { id: 'cpu' }, { id: 'ready' }, { id: 'taints' }, 'age'];
    expect(ids(addIntelGpuColumn(columns))).toEqual([
      'name',
      'cpu',
      'ready',
      'intel-gpu',
      'taints',
      'age',
    ]);
  });

  it('goes last when there is no Ready column', () => {
    expect(ids(addIntelGpuColumn(['name', 'age']))).toEqual(['name', 'age', 'intel-gpu']);
  });
});
