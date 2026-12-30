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
  holdsAllocation,
  IntelGpuNode,
} from '../api/k8s';
import { useT } from '../i18n';
import { AllocationBar } from './common/AllocationBar';
import { PodLinkList } from './common/links';

interface NodeDetailSectionProps {
  node: IntelGpuNode;
  cluster?: string;
}

export default function NodeDetailSection({ node, cluster }: NodeDetailSectionProps) {
  const t = useT();
  const { items, loading, error, restricted } = useNodeGpuPods(node.metadata.name, cluster);

  const pods = items.filter(holdsAllocation);
  const whenLoaded = (content: React.ReactNode) => {
    if (error) return <StatusLabel status="error">{error}</StatusLabel>;
    return loading ? t('Loading…') : content;
  };

  return (
    <SectionBox title={t('Intel GPU')}>
      <NameValueTable
        rows={[
          { name: t('GPU Type'), value: formatGpuType(getNodeGpuType(node)) },
          { name: t('GPUs'), value: formatGpuCount(node) },
          ...getGpuResourceRows(node),
          getNodeGpuSlots(node) > 0 || pods.length > 0
            ? {
                name: t('Allocated'),
                value:
                  restricted && !error
                    ? t('Unknown — limited namespace access')
                    : whenLoaded(<AllocationBar allocation={getGpuAllocation([node], pods)} />),
              }
            : {
                name: t('Device plugin'),
                value: (
                  <StatusLabel status="warning">
                    {t(
                      'Not offering GPUs on this node — is the Intel GPU device plugin running here?'
                    )}
                  </StatusLabel>
                ),
              },
          {
            name: restricted ? t('Visible GPU Pods') : t('GPU Pods'),
            value: whenLoaded(<PodLinkList pods={pods} />),
          },
        ]}
      />
    </SectionBox>
  );
}
