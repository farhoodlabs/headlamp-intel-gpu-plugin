import { StatusLabel } from '@kinvolk/headlamp-plugin/lib/CommonComponents';
import React from 'react';
import { getPodProblem, IntelGpuPod } from '../../api/k8s';

/** The pod's phase, coloured by whether it is actually working */
export function PodStatusLabel({ pod }: { pod: IntelGpuPod }) {
  const phase = pod.status?.phase ?? 'Unknown';
  if (!getPodProblem(pod)) return <StatusLabel status="success">{phase}</StatusLabel>;
  return (
    <StatusLabel status={phase === 'Failed' ? 'error' : 'warning'}>
      {phase === 'Running' ? 'Not Ready' : phase}
    </StatusLabel>
  );
}
