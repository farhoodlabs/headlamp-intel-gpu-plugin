/**
 * PodDetailSection — Intel GPU requests per container on Headlamp's own Pod page.
 *
 * index.tsx only mounts it for pods that request an Intel GPU resource.
 */
import { NameValueTable, SectionBox } from '@kinvolk/headlamp-plugin/lib/CommonComponents';
import React from 'react';
import {
  formatGpuResourceName,
  getGpuContainers,
  getGpuResources,
  getPodProblem,
  IntelGpuPod,
} from '../api/k8s';
import { useT } from '../i18n';
import { NodeLink } from './common/links';
import { PodStatusLabel } from './common/PodStatusLabel';

function getResourceRows(pod: IntelGpuPod): Array<{ name: string; value: string }> {
  return getGpuContainers(pod).flatMap(container => {
    const requests = getGpuResources(container.resources?.requests);
    const limits = getGpuResources(container.resources?.limits);
    const keys = [...new Set([...Object.keys(requests), ...Object.keys(limits)])];

    return keys.map(key => {
      // Kubernetes requires both to be equal for GPUs; show both only if they are not.
      const request = requests[key] ?? limits[key];
      const limit = limits[key];
      return {
        name: `${container.name}${container.isInit ? ' (init)' : ''}`,
        value:
          `${formatGpuResourceName(key)}: ${request}` +
          (limit && limit !== request ? ` (limit ${limit})` : ''),
      };
    });
  });
}

export default function PodDetailSection({ pod }: { pod: IntelGpuPod }) {
  const t = useT();
  const problem = getPodProblem(pod);
  return (
    <SectionBox title={t('Intel GPU Resources')}>
      <NameValueTable
        rows={[
          { name: t('Status'), value: <PodStatusLabel pod={pod} /> },
          { name: t('Reason'), value: problem?.reason, hide: !problem },
          { name: t('Message'), value: problem?.message, hide: !problem?.message },
          { name: t('Node'), value: <NodeLink name={pod.spec?.nodeName} /> },
          ...getResourceRows(pod),
        ]}
      />
    </SectionBox>
  );
}
