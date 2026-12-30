import { SectionBox, SimpleTable } from '@kinvolk/headlamp-plugin/lib/CommonComponents';
import React from 'react';
import { formatAge, getPodRestarts, IntelGpuPod } from '../../api/k8s';
import { NodeLink, PodLink } from './links';
import { PodStatusLabel } from './PodStatusLabel';

/** The device plugin's own DaemonSet pods. Renders nothing when there are none. */
export function PluginPodsTable({ pods }: { pods: IntelGpuPod[] }) {
  if (pods.length === 0) return null;
  return (
    <SectionBox title="Plugin Daemon Pods">
      <SimpleTable
        columns={[
          { label: 'Name', getter: (p: IntelGpuPod) => <PodLink pod={p} /> },
          { label: 'Namespace', getter: (p: IntelGpuPod) => p.metadata.namespace ?? '—' },
          { label: 'Node', getter: (p: IntelGpuPod) => <NodeLink name={p.spec?.nodeName} /> },
          { label: 'Status', getter: (p: IntelGpuPod) => <PodStatusLabel pod={p} /> },
          { label: 'Restarts', getter: (p: IntelGpuPod) => String(getPodRestarts(p)) },
          { label: 'Age', getter: (p: IntelGpuPod) => formatAge(p.metadata.creationTimestamp) },
        ]}
        data={pods}
      />
    </SectionBox>
  );
}
