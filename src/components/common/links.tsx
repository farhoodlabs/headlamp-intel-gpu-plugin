/** Links from the plugin's tables to Headlamp's own resource pages. */

import { Link } from '@kinvolk/headlamp-plugin/lib/CommonComponents';
import React from 'react';
import { IntelGpuPod } from '../../api/k8s';

export function NodeLink({ name }: { name?: string }) {
  if (!name) return <>—</>;
  return (
    <Link routeName="node" params={{ name }}>
      {name}
    </Link>
  );
}

export function PodLink({ pod }: { pod: IntelGpuPod }) {
  const { name, namespace } = pod.metadata;
  return (
    <Link routeName="pod" params={{ name, namespace }}>
      {name}
    </Link>
  );
}

export function PodLinkList({ pods }: { pods: IntelGpuPod[] }) {
  if (pods.length === 0) return <>None</>;
  return (
    <>
      {pods.map((pod, i) => (
        <React.Fragment key={pod.metadata.uid ?? `${pod.metadata.namespace}/${pod.metadata.name}`}>
          {i > 0 && ', '}
          <PodLink pod={pod} />
        </React.Fragment>
      ))}
    </>
  );
}
