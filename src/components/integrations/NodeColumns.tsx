/**
 * NodeColumns — the "Intel GPU" column in Headlamp's own Nodes table.
 *
 * Headlamp hides columns from the right when space runs out, so the plugin adds a single
 * narrow column and places it next to "Ready" instead of at the end.
 */

import React from 'react';
import {
  formatGpuType,
  getNodeGpuCount,
  getNodeGpuType,
  getRawObject,
  isIntelGpuNode,
} from '../../api/k8s';

/** e.g. "Discrete ×1", or an empty string for nodes without an Intel GPU */
function getGpuSummary(resource: unknown): string {
  const node = getRawObject(resource);
  if (!isIntelGpuNode(node)) return '';
  const count = getNodeGpuCount(node);
  const type = getNodeGpuType(node);
  const label = type === 'unknown' ? 'Yes' : formatGpuType(type);
  return count === null ? label : `${label} ×${count}`;
}

export const intelGpuNodeColumn = {
  // A stable id keeps each user's show/hide choice attached to this column.
  id: 'intel-gpu',
  label: 'Intel GPU',
  gridTemplate: 'min-content',
  filterVariant: 'multi-select' as const,
  getValue: getGpuSummary,
  render: (resource: unknown) => (
    <span style={{ whiteSpace: 'nowrap' }}>{getGpuSummary(resource) || '—'}</span>
  ),
};

/** Adds the column after "Ready", or at the end if this Headlamp version has no such column */
export function addIntelGpuColumn<Column>(
  columns: Column[]
): Array<Column | typeof intelGpuNodeColumn> {
  const ready = columns.findIndex(column => (column as { id?: string } | null)?.id === 'ready');
  const position = ready === -1 ? columns.length : ready + 1;
  return [...columns.slice(0, position), intelGpuNodeColumn, ...columns.slice(position)];
}
