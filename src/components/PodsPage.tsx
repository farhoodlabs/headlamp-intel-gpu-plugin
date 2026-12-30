/**
 * PodsPage — every pod requesting an Intel GPU resource, with the ones in trouble first.
 */
import {
  Loader,
  SectionBox,
  SectionHeader,
  SimpleTable,
  Table,
} from '@kinvolk/headlamp-plugin/lib/CommonComponents';
import React from 'react';
import { useIntelGpuContext } from '../api/IntelGpuDataContext';
import {
  formatAge,
  formatGpuResourceName,
  getContainerGpuResources,
  getGpuContainers,
  getPodProblem,
  getPodRestarts,
  IntelGpuPod,
  isGpuWorkloadPod,
} from '../api/k8s';
import { Translate, useT } from '../i18n';
import { NodeLink, PodLink } from './common/links';
import { Message } from './common/Message';
import { PodStatusLabel, podStatusText } from './common/PodStatusLabel';

/** One line per container, e.g. "main: GPU (i915): 1" */
function getContainerLines(pod: IntelGpuPod): string[] {
  return getGpuContainers(pod).map(container => {
    const resources = Object.entries(getContainerGpuResources(container))
      .map(([key, value]) => `${formatGpuResourceName(key)}: ${value}`)
      .join(', ');
    return `${container.name}${container.isInit ? ' (init)' : ''} — ${resources}`;
  });
}

type Row = { row: { original: IntelGpuPod } };

function getColumns(t: Translate) {
  return [
    {
      id: 'name',
      header: t('Name'),
      accessorFn: (pod: IntelGpuPod) => pod.metadata.name,
      Cell: ({ row }: Row) => <PodLink pod={row.original} />,
      gridTemplate: 2,
    },
    {
      id: 'namespace',
      header: t('Namespace'),
      accessorFn: (pod: IntelGpuPod) => pod.metadata.namespace ?? '',
      filterVariant: 'multi-select' as const,
    },
    {
      id: 'node',
      header: t('Node'),
      accessorFn: (pod: IntelGpuPod) => pod.spec?.nodeName ?? '',
      filterVariant: 'multi-select' as const,
      Cell: ({ row }: Row) => <NodeLink name={row.original.spec?.nodeName} />,
    },
    {
      id: 'status',
      header: t('Status'),
      accessorFn: (pod: IntelGpuPod) => podStatusText(pod, t),
      filterVariant: 'multi-select' as const,
      Cell: ({ row }: Row) => <PodStatusLabel pod={row.original} />,
    },
    {
      id: 'use',
      header: t('Use'),
      accessorFn: (pod: IntelGpuPod) => (isGpuWorkloadPod(pod) ? t('Workload') : t('Monitoring')),
      filterVariant: 'multi-select' as const,
    },
    {
      id: 'resources',
      header: t('GPU Resources'),
      accessorFn: (pod: IntelGpuPod) => getContainerLines(pod).join('; '),
      Cell: ({ row }: Row) => (
        // Table cells lay out their children in a row, so stack the lines in one element.
        <div>
          {getContainerLines(row.original).map(line => (
            <div key={line}>{line}</div>
          ))}
        </div>
      ),
      gridTemplate: 2,
    },
    {
      id: 'restarts',
      header: t('Restarts'),
      accessorFn: getPodRestarts,
      gridTemplate: 'min-content',
    },
    {
      id: 'age',
      header: t('Age'),
      accessorFn: (pod: IntelGpuPod) => Date.parse(pod.metadata.creationTimestamp ?? ''),
      Cell: ({ row }: Row) => <>{formatAge(row.original.metadata.creationTimestamp)}</>,
      gridTemplate: 'min-content',
    },
  ];
}

export default function PodsPage() {
  const t = useT();
  const columns = React.useMemo(() => getColumns(t), [t]);
  const { gpuPods, loading, error, podScope } = useIntelGpuContext();

  if (loading) return <Loader title={t('Loading GPU pod data...')} />;

  const troubled = gpuPods.filter(getPodProblem);

  return (
    <>
      <SectionHeader title={t('Intel GPU — Pods')} />

      {error && <Message title={t('Error')} status="error" message={error} />}

      {podScope === 'restricted' && (
        <Message
          title={t('Limited visibility')}
          status="warning"
          message={t('Only pods in allowed namespaces are visible.')}
        />
      )}
      {!error && gpuPods.length === 0 && (
        <Message
          title={t('No GPU Pods Found')}
          status="warning"
          message={t('No pods requesting Intel GPU resources were found')}
          details={[
            {
              name: t('Note'),
              value: t(
                'Pods appear here when they request resources like gpu.intel.com/i915 or gpu.intel.com/xe.'
              ),
            },
          ]}
        />
      )}

      {troubled.length > 0 && (
        <SectionBox title={t('Needs Attention')}>
          <SimpleTable
            columns={[
              { label: t('Name'), getter: (p: IntelGpuPod) => <PodLink pod={p} /> },
              { label: t('Namespace'), getter: (p: IntelGpuPod) => p.metadata.namespace ?? '—' },
              { label: t('Status'), getter: (p: IntelGpuPod) => <PodStatusLabel pod={p} /> },
              {
                label: t('Reason'),
                getter: (p: IntelGpuPod) => getPodProblem(p)?.reason ?? '—',
                // Reasons are single long words, such as UnexpectedAdmissionError.
                gridTemplate: 'minmax(210px, 1fr)',
              },
              {
                label: t('Message'),
                getter: (p: IntelGpuPod) => getPodProblem(p)?.message ?? '—',
                gridTemplate: 3,
              },
              {
                label: t('Age'),
                getter: (p: IntelGpuPod) => formatAge(p.metadata.creationTimestamp),
              },
            ]}
            data={troubled}
          />
        </SectionBox>
      )}

      {gpuPods.length > 0 && (
        <SectionBox title={podScope === 'complete' ? t('All GPU Pods') : t('Visible GPU Pods')}>
          <Table
            columns={columns}
            data={gpuPods}
            getRowId={pod =>
              pod.metadata.uid ?? [pod.metadata.namespace, pod.metadata.name].join('/')
            }
          />
        </SectionBox>
      )}
    </>
  );
}
