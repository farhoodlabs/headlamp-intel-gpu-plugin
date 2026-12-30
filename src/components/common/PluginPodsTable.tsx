import { SectionBox, SimpleTable } from '@kinvolk/headlamp-plugin/lib/CommonComponents';
import React from 'react';
import { formatAge, getPodRestarts, IntelGpuPod } from '../../api/k8s';
import { useT } from '../../i18n';
import { NodeLink, PodLink } from './links';
import { PodStatusLabel } from './PodStatusLabel';

/** The device plugin's own DaemonSet pods. Renders nothing when there are none. */
export function PluginPodsTable({ pods }: { pods: IntelGpuPod[] }) {
  const t = useT();
  if (pods.length === 0) return null;
  return (
    <SectionBox title={t('Plugin Daemon Pods')}>
      <SimpleTable
        columns={[
          { label: t('Name'), getter: (p: IntelGpuPod) => <PodLink pod={p} /> },
          { label: t('Namespace'), getter: (p: IntelGpuPod) => p.metadata.namespace ?? '—' },
          { label: t('Node'), getter: (p: IntelGpuPod) => <NodeLink name={p.spec?.nodeName} /> },
          { label: t('Status'), getter: (p: IntelGpuPod) => <PodStatusLabel pod={p} /> },
          { label: t('Restarts'), getter: (p: IntelGpuPod) => String(getPodRestarts(p)) },
          { label: t('Age'), getter: (p: IntelGpuPod) => formatAge(p.metadata.creationTimestamp) },
        ]}
        data={pods}
      />
    </SectionBox>
  );
}
