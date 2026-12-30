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
  getAllocationPercent,
  getGpuAllocation,
  getGpuResourceRows,
  getNodeGpuType,
  GpuAllocation,
  IntelGpuNode,
  IntelGpuPod,
  isNodeReady,
} from '../api/k8s';
import { AllocationBar } from './common/AllocationBar';
import { NodeLink, PodLinkList } from './common/links';
import { Message } from './common/Message';

interface NodeRow {
  node: IntelGpuNode;
  name: string;
  ready: boolean;
  gpuType: string;
  gpus: string;
  allocation: GpuAllocation;
  /** GPU pods that are scheduled here and have not finished */
  pods: IntelGpuPod[];
}

function ReadyLabel({ ready }: { ready: boolean }) {
  return (
    <StatusLabel status={ready ? 'success' : 'error'}>{ready ? 'Ready' : 'Not Ready'}</StatusLabel>
  );
}

const COLUMNS = [
  {
    id: 'node',
    header: 'Node',
    accessorKey: 'name' as const,
    Cell: ({ row }: { row: { original: NodeRow } }) => <NodeLink name={row.original.name} />,
  },
  {
    id: 'ready',
    header: 'Ready',
    accessorFn: (row: NodeRow) => (row.ready ? 'Ready' : 'Not Ready'),
    Cell: ({ row }: { row: { original: NodeRow } }) => <ReadyLabel ready={row.original.ready} />,
    gridTemplate: 'min-content',
  },
  { id: 'type', header: 'GPU Type', accessorKey: 'gpuType' as const },
  { id: 'gpus', header: 'GPUs', accessorKey: 'gpus' as const },
  {
    id: 'allocation',
    header: 'Allocation',
    accessorFn: (row: NodeRow) => getAllocationPercent(row.allocation),
    Cell: ({ row }: { row: { original: NodeRow } }) => (
      <AllocationBar allocation={row.original.allocation} />
    ),
    gridTemplate: 2,
  },
  { id: 'pods', header: 'GPU Pods', accessorFn: (row: NodeRow) => row.pods.length },
  {
    id: 'age',
    header: 'Age',
    accessorFn: (row: NodeRow) => Date.parse(row.node.metadata.creationTimestamp ?? ''),
    Cell: ({ row }: { row: { original: NodeRow } }) => (
      <>{formatAge(row.original.node.metadata.creationTimestamp)}</>
    ),
    gridTemplate: 'min-content',
  },
];

function NodeDetailCard({ row }: { row: NodeRow }) {
  const { node } = row;
  return (
    <SectionBox title={row.name}>
      <NameValueTable
        rows={[
          { name: 'Node', value: <NodeLink name={row.name} /> },
          { name: 'Status', value: <ReadyLabel ready={row.ready} /> },
          { name: 'GPU Type', value: row.gpuType },
          { name: 'GPUs', value: row.gpus },
          { name: 'Allocated', value: <AllocationBar allocation={row.allocation} /> },
          ...getGpuResourceRows(node),
          { name: 'GPU Pods', value: <PodLinkList pods={row.pods} /> },
          { name: 'OS Image', value: node.status?.nodeInfo?.osImage ?? '—' },
          { name: 'Kernel', value: node.status?.nodeInfo?.kernelVersion ?? '—' },
          { name: 'Kubelet', value: node.status?.nodeInfo?.kubeletVersion ?? '—' },
        ]}
      />
    </SectionBox>
  );
}

export default function NodesPage() {
  const { gpuNodes, gpuPods, devicePlugins, loading, error } = useIntelGpuContext();

  const rows = useMemo<NodeRow[]>(
    () =>
      gpuNodes.map(node => ({
        node,
        name: node.metadata.name,
        ready: isNodeReady(node),
        gpuType: formatGpuType(getNodeGpuType(node)),
        gpus: formatGpuCount(node, devicePlugins),
        allocation: getGpuAllocation([node], gpuPods),
        pods: gpuPods.filter(
          pod =>
            pod.spec?.nodeName === node.metadata.name &&
            pod.status?.phase !== 'Succeeded' &&
            pod.status?.phase !== 'Failed'
        ),
      })),
    [gpuNodes, gpuPods, devicePlugins]
  );

  if (loading) return <Loader title="Loading GPU node data..." />;

  return (
    <>
      <SectionHeader title="Intel GPU — Nodes" />

      {error && <Message title="Error" status="error" message={error} />}

      {!error && rows.length === 0 && (
        <Message
          title="No GPU Nodes Found"
          status="warning"
          message="No nodes with an Intel GPU were found"
          details={[
            {
              name: 'Note',
              value:
                'A node appears here when it advertises gpu.intel.com/* resources, or when Node Feature ' +
                'Discovery with the Intel rules has labelled it. Check that one of them is running.',
            },
          ]}
        />
      )}

      {rows.length > 0 && (
        <SectionBox title="GPU Node Summary">
          <Table columns={COLUMNS} data={rows} />
        </SectionBox>
      )}

      {rows.map(row => (
        <NodeDetailCard key={row.node.metadata.uid ?? row.name} row={row} />
      ))}
    </>
  );
}
