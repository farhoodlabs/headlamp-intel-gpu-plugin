/**
 * MetricsPage — power draw of each Intel GPU, from Prometheus.
 *
 * Only power is shown because it is the only thing node-exporter reports for Intel GPUs.
 * Its drm collector supports AMD only, and engine utilisation needs a separate exporter.
 */
import {
  ActionButton,
  Loader,
  NameValueTable,
  SectionBox,
  SectionHeader,
  StatusLabel,
} from '@kinvolk/headlamp-plugin/lib/CommonComponents';
import React, { useCallback, useEffect, useState } from 'react';
import { useGpuCluster } from '../api/cluster';
import { useIntelGpuNodes } from '../api/IntelGpuDataContext';
import {
  fetchGpuMetrics,
  formatPercent,
  formatWatts,
  getCheckedServicesDescription,
  GpuChipMetrics,
  GpuMetrics,
  MetricsError,
} from '../api/metrics';
import { useT } from '../i18n';
import { NodeLink } from './common/links';
import { Message } from './common/Message';
import { UsageBar } from './common/UsageBar';

function PowerBar({ watts, maxWatts }: { watts: number; maxWatts: number | null }) {
  const t = useT();
  if (!maxWatts) return <>{formatWatts(watts)}</>;
  return (
    <UsageBar
      name={t('GPU power draw')}
      used={watts}
      total={maxWatts}
      label={t('{{used}} of {{total}} ({{percent}})', {
        used: formatWatts(watts),
        total: formatWatts(maxWatts),
        percent: formatPercent(watts, maxWatts),
      })}
    />
  );
}

function GpuChipCard({ chip, powerFailed }: { chip: GpuChipMetrics; powerFailed?: boolean }) {
  const t = useT();
  return (
    <SectionBox
      title={`${chip.sourceCluster ? chip.sourceCluster + ' / ' : ''}${chip.nodeName} — ${
        chip.chip
      }`}
    >
      <NameValueTable
        rows={[
          {
            name: chip.nodeLink ? t('Node') : t('Exporter'),
            value: chip.nodeLink ? <NodeLink name={chip.nodeLink} /> : chip.nodeName,
          },
          { name: t('Driver'), value: chip.driver },
          {
            name: t('Power'),
            value:
              chip.powerWatts !== null ? (
                <PowerBar watts={chip.powerWatts} maxWatts={chip.powerMaxWatts} />
              ) : (
                <StatusLabel status="warning">
                  {powerFailed
                    ? t('Power query failed')
                    : t('No usable energy samples in the last 5 minutes')}
                </StatusLabel>
              ),
          },
        ]}
      />
    </SectionBox>
  );
}

function PowerSummary({ metrics }: { metrics: GpuMetrics }) {
  const t = useT();
  const { chips, fetchedAt } = metrics;
  const reporting = chips.filter(chip => chip.powerWatts !== null);
  const total = reporting.reduce((sum, chip) => sum + (chip.powerWatts ?? 0), 0);
  // A total limit only makes sense if every GPU in the total has one.
  const maxTotal = reporting.every(chip => chip.powerMaxWatts)
    ? reporting.reduce((sum, chip) => sum + (chip.powerMaxWatts ?? 0), 0)
    : null;

  return (
    <SectionBox title={t('GPU Power Summary')}>
      <NameValueTable
        rows={[
          {
            name: t('GPUs Reporting'),
            value:
              reporting.length === chips.length
                ? String(chips.length)
                : t('{{used}} of {{total}}', { used: reporting.length, total: chips.length }),
          },
          {
            name: t('Total Power'),
            value: <PowerBar watts={total} maxWatts={maxTotal} />,
            hide: reporting.length === 0,
          },
          { name: t('Measured'), value: t('Average over the last 5 minutes') },
          { name: t('Last Fetched'), value: new Date(fetchedAt).toLocaleTimeString() },
        ]}
      />
    </SectionBox>
  );
}

function MetricRequirements() {
  const t = useT();
  return (
    <SectionBox title={t('Metric Availability')}>
      <NameValueTable
        rows={[
          {
            name: t('Power'),
            value: t(
              'Discrete GPUs require the node-exporter hwmon collector and an i915 or xe driver.'
            ),
          },
          {
            name: t('Integrated GPUs'),
            value: t('Not available. Their driver has no power sensor of its own.'),
          },
          {
            name: t('Frequency and utilisation'),
            value: t(
              'Not available from node-exporter. They need a separate exporter, such as Intel XPU Manager.'
            ),
          },
        ]}
      />
    </SectionBox>
  );
}

export default function MetricsPage() {
  const t = useT();
  const cluster = useGpuCluster();
  const [metrics, setMetrics] = useState<GpuMetrics | null>(null);
  const [fetchError, setFetchError] = useState<Error | null>(null);
  const [fetching, setFetching] = useState(true);
  const [fetchSeq, setFetchSeq] = useState(0);

  const refresh = useCallback(() => setFetchSeq(seq => seq + 1), []);

  useEffect(() => {
    let cancelled = false;
    setFetching(true);

    fetchGpuMetrics(cluster)
      .then(result => {
        if (cancelled) return;
        setMetrics(result);
        setFetchError(
          result ? null : new MetricsError('connection', getCheckedServicesDescription())
        );
      })
      .catch((error: unknown) => {
        if (cancelled) return;
        setMetrics(null);
        setFetchError(error instanceof Error ? error : new Error(String(error)));
      })
      .finally(() => {
        if (!cancelled) setFetching(false);
      });

    return () => {
      cancelled = true;
    };
  }, [fetchSeq, cluster]);

  const kind = fetchError instanceof MetricsError ? fetchError.kind : 'query';
  return (
    <>
      <SectionHeader
        title={t('Intel GPU — Metrics')}
        actions={[
          <ActionButton
            key="refresh"
            description={fetching ? t('Refreshing metrics') : t('Refresh metrics')}
            icon="mdi:refresh"
            onClick={refresh}
            iconButtonProps={{ disabled: fetching }}
          />,
        ]}
      />

      {fetching && !metrics && <Loader title={t('Querying Prometheus for GPU metrics...')} />}

      {fetchError && (
        <Message
          title={
            kind === 'permission'
              ? t('Prometheus Access Denied')
              : kind === 'connection'
              ? t('Prometheus Unreachable')
              : t('Prometheus Query Failed')
          }
          status="error"
          message={
            fetchError instanceof MetricsError
              ? kind === 'permission'
                ? t('Check permission to access the Prometheus service proxy.')
                : kind === 'connection'
                ? t('No Prometheus service answered. You can set its location in the settings.')
                : t('Prometheus did not return a GPU inventory.')
              : fetchError.message
          }
          details={[
            {
              name: t('Tried'),
              value: fetchError instanceof MetricsError ? fetchError.services : '—',
            },
            { name: t('Settings'), value: t('Settings → Plugins → intel-gpu') },
          ]}
        />
      )}

      {metrics?.source && <p>Prometheus · {metrics.source}</p>}
      {!!metrics?.failed?.length && (
        <Message
          status="warning"
          title={t('Partial metrics')}
          message={t('Some Prometheus queries failed.')}
          details={[{ name: t('Queries'), value: metrics.failed.join(', ') }]}
        />
      )}
      {metrics && metrics.chips.length === 0 && <NoMetrics />}

      {metrics && metrics.chips.length > 0 && (
        <>
          <PowerSummary metrics={metrics} />
          {metrics.chips.map(chip => (
            <GpuChipCard
              powerFailed={metrics.failed?.includes('node_hwmon_energy_joule_total')}
              key={JSON.stringify([chip.sourceCluster, chip.instance, chip.chip])}
              chip={chip}
            />
          ))}
        </>
      )}

      <MetricRequirements />
    </>
  );
}

/** Lists the GPU nodes only when there is nothing else to show, so it costs nothing otherwise. */
function NoMetrics() {
  const t = useT();
  const { items: gpuNodes, loading, error } = useIntelGpuNodes();
  const names = gpuNodes.map(node => node.metadata.name).join(', ') || t('None detected');
  return (
    <Message
      title={t('No Intel GPU Metrics in Prometheus')}
      status="warning"
      message={t('Prometheus answered, but has no hwmon data for an i915 or xe GPU')}
      details={[
        { name: t('GPU Nodes'), value: error ?? (loading ? t('Loading…') : names) },
        {
          name: t('Likely cause'),
          value: t(
            'The nodes only have integrated GPUs, node-exporter does not run on them, or its hwmon collector is disabled.'
          ),
        },
      ]}
    />
  );
}
