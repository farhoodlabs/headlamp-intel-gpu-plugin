import React from 'react';
import { getAllocationPercent, GpuAllocation } from '../../api/k8s';
import { UsageBar } from './UsageBar';

/** GPU slots requested by pods out of the slots a node (or the cluster) offers */
export function AllocationBar({ allocation }: { allocation: GpuAllocation }) {
  const { used, allocatable } = allocation;
  if (allocatable === 0) return <>—</>;
  return (
    <UsageBar
      name="GPU slots allocated"
      used={used}
      total={allocatable}
      label={`${used}/${allocatable} (${getAllocationPercent(allocation)}%)`}
    />
  );
}
