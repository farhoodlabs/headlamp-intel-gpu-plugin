import { StatusLabel } from '@kinvolk/headlamp-plugin/lib/CommonComponents';
import React from 'react';
import { getPodProblem, IntelGpuPod } from '../../api/k8s';
import { english, Translate, useT } from '../../i18n';

/** The pod's phase, coloured by whether it is actually working */
export function podStatusText(pod: IntelGpuPod, t: Translate = english) {
  const phase = pod.status?.phase ?? t('Unknown');
  return phase === 'Running' && getPodProblem(pod) ? t('Not Ready') : phase;
}

export function PodStatusLabel({ pod }: { pod: IntelGpuPod }) {
  const t = useT();
  const phase = pod.status?.phase ?? t('Unknown');
  if (!getPodProblem(pod)) return <StatusLabel status="success">{phase}</StatusLabel>;
  return (
    <StatusLabel status={phase === 'Failed' ? 'error' : 'warning'}>
      {podStatusText(pod, t)}
    </StatusLabel>
  );
}
