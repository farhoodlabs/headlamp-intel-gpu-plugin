/**
 * NodeColumns — the "Intel GPU" column in Headlamp's own Nodes table.
 *
 * One narrow column, because Headlamp hides the last columns first when space runs out.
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
