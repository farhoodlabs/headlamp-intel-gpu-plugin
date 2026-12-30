/**
 * NodeDetailSection — Intel GPU section on Headlamp's own Node page.
 *
 * index.tsx only mounts it for nodes with an Intel GPU, so other nodes cost no requests.
 */

import {
  NameValueTable,
  SectionBox,
  StatusLabel,
} from '@kinvolk/headlamp-plugin/lib/CommonComponents';
import React from 'react';
import { useNodeGpuPods } from '../api/IntelGpuDataContext';
import {
  formatGpuCount,
  formatGpuType,
  getGpuAllocation,
  getGpuResourceRows,
  getNodeGpuSlots,
  getNodeGpuType,
  IntelGpuNode,
} from '../api/k8s';
import { AllocationBar } from './common/AllocationBar';
import { PodLinkList } from './common/links';

interface NodeDetailSectionProps {
  node: IntelGpuNode;
  cluster?: string;
}

export default function NodeDetailSection({ node, cluster }: NodeDetailSectionProps) {
  const { items: pods, loading, error } = useNodeGpuPods(node.metadata.name, cluster);

  const whenLoaded = (content: React.ReactNode) => {
    if (error) return <StatusLabel status="error">{error}</StatusLabel>;
    return loading ? 'Loading…' : content;
  };

  return (
    <SectionBox title="Intel GPU">
      <NameValueTable
        rows={[
          { name: 'GPU Type', value: formatGpuType(getNodeGpuType(node)) },
          { name: 'GPUs', value: formatGpuCount(node) },
          ...getGpuResourceRows(node),
          getNodeGpuSlots(node) > 0
            ? {
                name: 'Allocated',
                value: whenLoaded(<AllocationBar allocation={getGpuAllocation([node], pods)} />),
              }
            : {
                name: 'Device plugin',
                value: (
                  <StatusLabel status="warning">
                    Not offering GPUs on this node — is the Intel GPU device plugin running here?
                  </StatusLabel>
                ),
              },
          { name: 'GPU Pods', value: whenLoaded(<PodLinkList pods={pods} />) },
        ]}
      />
    </SectionBox>
  );
}
