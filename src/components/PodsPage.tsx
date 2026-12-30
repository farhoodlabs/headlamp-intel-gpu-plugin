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
import { NodeLink, PodLink } from './common/links';
import { Message } from './common/Message';
import { PodStatusLabel } from './common/PodStatusLabel';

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

const COLUMNS = [
  {
    id: 'name',
    header: 'Name',
    accessorFn: (pod: IntelGpuPod) => pod.metadata.name,
    Cell: ({ row }: Row) => <PodLink pod={row.original} />,
    gridTemplate: 2,
  },
  {
    id: 'namespace',
    header: 'Namespace',
    accessorFn: (pod: IntelGpuPod) => pod.metadata.namespace ?? '',
    filterVariant: 'multi-select' as const,
  },
  {
    id: 'node',
    header: 'Node',
    accessorFn: (pod: IntelGpuPod) => pod.spec?.nodeName ?? '',
    filterVariant: 'multi-select' as const,
    Cell: ({ row }: Row) => <NodeLink name={row.original.spec?.nodeName} />,
  },
  {
    id: 'status',
    header: 'Status',
    accessorFn: (pod: IntelGpuPod) => pod.status?.phase ?? 'Unknown',
    filterVariant: 'multi-select' as const,
    Cell: ({ row }: Row) => <PodStatusLabel pod={row.original} />,
  },
  {
    id: 'use',
    header: 'Use',
    accessorFn: (pod: IntelGpuPod) => (isGpuWorkloadPod(pod) ? 'Workload' : 'Monitoring'),
    filterVariant: 'multi-select' as const,
  },
  {
    id: 'resources',
    header: 'GPU Resources',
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
    header: 'Restarts',
    accessorFn: getPodRestarts,
    gridTemplate: 'min-content',
  },
  {
    id: 'age',
    header: 'Age',
    accessorFn: (pod: IntelGpuPod) => Date.parse(pod.metadata.creationTimestamp ?? ''),
    Cell: ({ row }: Row) => <>{formatAge(row.original.metadata.creationTimestamp)}</>,
    gridTemplate: 'min-content',
  },
];

export default function PodsPage() {
  const { gpuPods, loading, error } = useIntelGpuContext();

  if (loading) return <Loader title="Loading GPU pod data..." />;

  const troubled = gpuPods.filter(getPodProblem);

  return (
    <>
      <SectionHeader title="Intel GPU — Pods" />

      {error && <Message title="Error" status="error" message={error} />}

      {!error && gpuPods.length === 0 && (
        <Message
          title="No GPU Pods Found"
          status="warning"
          message="No pods requesting Intel GPU resources were found"
          details={[
            {
              name: 'Note',
              value:
                'Pods appear here when they request resources like gpu.intel.com/i915 or gpu.intel.com/xe.',
            },
          ]}
        />
      )}

      {troubled.length > 0 && (
        <SectionBox title="Needs Attention">
          <SimpleTable
            columns={[
              { label: 'Name', getter: (p: IntelGpuPod) => <PodLink pod={p} /> },
              { label: 'Namespace', getter: (p: IntelGpuPod) => p.metadata.namespace ?? '—' },
              { label: 'Status', getter: (p: IntelGpuPod) => <PodStatusLabel pod={p} /> },
              {
                label: 'Reason',
                getter: (p: IntelGpuPod) => getPodProblem(p)?.reason ?? '—',
                // Reasons are single long words, such as UnexpectedAdmissionError.
                gridTemplate: 'minmax(210px, 1fr)',
              },
              {
                label: 'Message',
                getter: (p: IntelGpuPod) => getPodProblem(p)?.message ?? '—',
                gridTemplate: 3,
              },
              {
                label: 'Age',
                getter: (p: IntelGpuPod) => formatAge(p.metadata.creationTimestamp),
              },
            ]}
            data={troubled}
          />
        </SectionBox>
      )}

      {gpuPods.length > 0 && (
        <SectionBox title="All GPU Pods">
          <Table columns={COLUMNS} data={gpuPods} />
        </SectionBox>
      )}
    </>
  );
}
