import React from 'react';
import { getAllocationPercent, GpuAllocation } from '../../api/k8s';
import { useT } from '../../i18n';
import { UsageBar } from './UsageBar';

/** GPU slots requested by pods out of the slots a node (or the cluster) offers */
export function AllocationBar({ allocation }: { allocation: GpuAllocation }) {
  const t = useT();
  const { used, allocatable } = allocation;
  if (allocation.incomplete) return <>{t('{{used}} requested, allocatable unknown', { used })}</>;
  if (allocatable === 0) return <>{t('{{used}} requested, 0 allocatable', { used })}</>;
  return (
    <UsageBar
      name={t('GPU slots allocated')}
      used={used}
      total={allocatable}
      label={
        <>
          {used}/{allocatable} ({getAllocationPercent(allocation)}%)
          {allocation.deficit > 0 &&
            t(' — short by {{deficit}} on affected devices', { deficit: allocation.deficit })}
        </>
      }
    />
  );
}
