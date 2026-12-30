/** Links from the plugin's tables to Headlamp's own resource pages. */
import { Link } from '@kinvolk/headlamp-plugin/lib/CommonComponents';
import React from 'react';
import { useGpuCluster } from '../../api/cluster';
import { IntelGpuPod } from '../../api/k8s';
import { useT } from '../../i18n';

export function NodeLink({ name }: { name?: string }) {
  const cluster = useGpuCluster();
  if (!name) return <>—</>;
  return (
    <Link activeCluster={cluster} routeName="node" params={{ name }}>
      {name}
    </Link>
  );
}

export function PodLink({ pod }: { pod: IntelGpuPod }) {
  const { name, namespace } = pod.metadata;
  return (
    <Link activeCluster={useGpuCluster()} routeName="pod" params={{ name, namespace }}>
      {name}
    </Link>
  );
}

export function PodLinkList({ pods }: { pods: IntelGpuPod[] }) {
  const t = useT();
  if (pods.length === 0) return <>{t('None')}</>;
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
