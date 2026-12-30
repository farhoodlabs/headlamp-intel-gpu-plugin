/**
 * NodesPage — nodes with an Intel GPU: type, number of GPUs, allocation, and GPU pods.
 */
import {
  Loader,
  NameValueTable,
  SectionBox,
  SectionHeader,
  StatusLabel,
  Table,
} from '@kinvolk/headlamp-plugin/lib/CommonComponents';
import React, { useMemo } from 'react';
import { useIntelGpuContext } from '../api/IntelGpuDataContext';
import {
  formatAge,
  formatGpuCount,
  formatGpuType,
  getGpuAllocation,
  getGpuResourceRows,
  getNodeGpuType,
  GpuAllocation,
  holdsAllocation,
  IntelGpuNode,
  IntelGpuPod,
  isNodeReady,
} from '../api/k8s';
import { Translate, useT } from '../i18n';
import { AllocationBar } from './common/AllocationBar';
import { NodeLink, PodLinkList } from './common/links';
import { Message } from './common/Message';

interface NodeRow {
  node: IntelGpuNode;
  name: string;
  ready: boolean;
  gpuType: string;
  gpus: string;
  allocation: GpuAllocation | null;
  unavailable: boolean;
  /** GPU pods that are scheduled here and have not finished */
  pods: IntelGpuPod[];
}

function ReadyLabel({ ready }: { ready: boolean }) {
  const t = useT();
  return (
    <StatusLabel status={ready ? 'success' : 'error'}>
      {ready ? t('Ready') : t('Not Ready')}
    </StatusLabel>
  );
}

function allocationRatio({ allocation }: NodeRow) {
  return allocation ? allocation.used / (allocation.allocatable || 1) : -1;
}

function getColumns(t: Translate) {
  return [
    {
      id: 'node',
      header: t('Node'),
      accessorKey: 'name' as const,
      Cell: ({ row }: { row: { original: NodeRow } }) => <NodeLink name={row.original.name} />,
    },
    {
      id: 'ready',
      header: t('Ready'),
      accessorFn: (row: NodeRow) => (row.ready ? t('Ready') : t('Not Ready')),
      Cell: ({ row }: { row: { original: NodeRow } }) => <ReadyLabel ready={row.original.ready} />,
      gridTemplate: 'min-content',
    },
    { id: 'type', header: t('GPU Type'), accessorKey: 'gpuType' as const },
    { id: 'gpus', header: t('GPUs'), accessorKey: 'gpus' as const },
    {
      id: 'allocation',
      header: t('Allocation'),
      accessorFn: (row: NodeRow) =>
        row.allocation
          ? [
              row.allocation.used,
              row.allocation.allocatable,
              row.allocation.deficit,
              row.allocation.incomplete,
            ].join('/')
          : undefined,
      sortingFn: (a: { original: NodeRow }, b: { original: NodeRow }) =>
        allocationRatio(a.original) - allocationRatio(b.original),
      Cell: ({ row }: { row: { original: NodeRow } }) =>
        row.original.allocation ? (
          <AllocationBar allocation={row.original.allocation} />
        ) : (
          <>{t('Unknown')}</>
        ),
      gridTemplate: 2,
    },
    {
      id: 'pods',
      header: t('GPU Pods'),
      accessorFn: (row: NodeRow) => (row.unavailable ? undefined : row.pods.length),
      Cell: ({ row }: { row: { original: NodeRow } }) => (
        <>{row.original.unavailable ? t('Unknown') : row.original.pods.length}</>
      ),
    },
    {
      id: 'age',
      header: t('Age'),
      accessorFn: (row: NodeRow) => Date.parse(row.node.metadata.creationTimestamp ?? ''),
      Cell: ({ row }: { row: { original: NodeRow } }) => (
        <>{formatAge(row.original.node.metadata.creationTimestamp)}</>
      ),
      gridTemplate: 'min-content',
    },
  ];
}

function NodeDetailCard({ row }: { row: NodeRow }) {
  const t = useT();
  const { node } = row;
  return (
    <SectionBox title={row.name}>
      <NameValueTable
        rows={[
          { name: t('Node'), value: <NodeLink name={row.name} /> },
          { name: t('Status'), value: <ReadyLabel ready={row.ready} /> },
          { name: t('GPU Type'), value: row.gpuType },
          { name: t('GPUs'), value: row.gpus },
          {
            name: t('Allocated'),
            value: row.allocation ? <AllocationBar allocation={row.allocation} /> : t('Unknown'),
          },
          ...getGpuResourceRows(node),
          {
            name: t('GPU Pods'),
            value: row.unavailable ? t('Unknown') : <PodLinkList pods={row.pods} />,
          },
          { name: t('OS Image'), value: node.status?.nodeInfo?.osImage ?? '—' },
          { name: t('Kernel'), value: node.status?.nodeInfo?.kernelVersion ?? '—' },
          { name: t('Kubelet'), value: node.status?.nodeInfo?.kubeletVersion ?? '—' },
        ]}
      />
    </SectionBox>
  );
}

export default function NodesPage() {
  const t = useT();
  const columns = React.useMemo(() => getColumns(t), [t]);
  const { gpuNodes, gpuPods, devicePlugins, loading, error, podScope } = useIntelGpuContext();

  const rows = useMemo<NodeRow[]>(
    () =>
      gpuNodes.map(node => ({
        node,
        name: node.metadata.name,
        ready: isNodeReady(node),
        gpuType: formatGpuType(getNodeGpuType(node)),
        gpus: formatGpuCount(node, devicePlugins),
        allocation: podScope === 'complete' ? getGpuAllocation([node], gpuPods) : null,
        unavailable: podScope === 'unavailable',
        pods: gpuPods.filter(
          pod => pod.spec?.nodeName === node.metadata.name && holdsAllocation(pod)
        ),
      })),
    [gpuNodes, gpuPods, devicePlugins, podScope]
  );

  if (loading) return <Loader title={t('Loading GPU node data...')} />;

  return (
    <>
      <SectionHeader title={t('Intel GPU — Nodes')} />

      {error && <Message title={t('Error')} status="error" message={error} />}

      {podScope === 'restricted' && (
        <Message
          title={t('Limited visibility')}
          status="warning"
          message={t('Only pods in allowed namespaces are visible. Allocation is unknown.')}
        />
      )}
      {!error && rows.length === 0 && (
        <Message
          title={t('No GPU Nodes Found')}
          status="warning"
          message={t('No nodes with an Intel GPU were found')}
          details={[
            {
              name: t('Note'),
              value: t(
                'A node appears here when it advertises gpu.intel.com/* resources, or when Node Feature Discovery with the Intel rules has labelled it. Check that one of them is running.'
              ),
            },
          ]}
        />
      )}

      {rows.length > 0 && (
        <SectionBox title={t('GPU Node Summary')}>
          <Table
            columns={columns}
            data={rows}
            getRowId={row => row.node.metadata.uid ?? row.name}
          />
        </SectionBox>
      )}

      {rows.map(row => (
        <NodeDetailCard key={row.node.metadata.uid ?? row.name} row={row} />
      ))}
    </>
  );
}
