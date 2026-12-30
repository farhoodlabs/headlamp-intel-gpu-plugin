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
import { useIntelGpuNodes } from '../api/IntelGpuDataContext';
import {
  fetchGpuMetrics,
  formatPercent,
  formatWatts,
  getCheckedServicesDescription,
  GpuChipMetrics,
  GpuMetrics,
} from '../api/metrics';
import { NodeLink } from './common/links';
import { Message } from './common/Message';
import { UsageBar } from './common/UsageBar';

function PowerBar({ watts, maxWatts }: { watts: number; maxWatts: number | null }) {
  if (!maxWatts) return <>{formatWatts(watts)}</>;
  return (
    <UsageBar
      name="GPU power draw"
      used={watts}
      total={maxWatts}
      label={`${formatWatts(watts)} of ${formatWatts(maxWatts)} (${formatPercent(
        watts,
        maxWatts
      )})`}
    />
  );
}

function GpuChipCard({ chip }: { chip: GpuChipMetrics }) {
  return (
    <SectionBox title={`${chip.nodeName} — ${chip.chip}`}>
      <NameValueTable
        rows={[
          { name: 'Node', value: <NodeLink name={chip.nodeName} /> },
          { name: 'Driver', value: chip.driver },
          {
            name: 'Power',
            value:
              chip.powerWatts !== null ? (
                <PowerBar watts={chip.powerWatts} maxWatts={chip.powerMaxWatts} />
              ) : (
                <StatusLabel status="warning">No data — needs ≥5m of scrape history</StatusLabel>
              ),
          },
        ]}
      />
    </SectionBox>
  );
}

function PowerSummary({ metrics }: { metrics: GpuMetrics }) {
  const { chips, fetchedAt } = metrics;
  const reporting = chips.filter(chip => chip.powerWatts !== null);
  const total = reporting.reduce((sum, chip) => sum + (chip.powerWatts ?? 0), 0);
  // A total limit only makes sense if every GPU in the total has one.
  const maxTotal = reporting.every(chip => chip.powerMaxWatts)
    ? reporting.reduce((sum, chip) => sum + (chip.powerMaxWatts ?? 0), 0)
    : null;

  return (
    <SectionBox title="GPU Power Summary">
      <NameValueTable
        rows={[
          {
            name: 'GPUs Reporting',
            value:
              reporting.length === chips.length
                ? String(chips.length)
                : `${reporting.length} of ${chips.length}`,
          },
          {
            name: 'Total Power',
            value: <PowerBar watts={total} maxWatts={maxTotal} />,
            hide: reporting.length === 0,
          },
          { name: 'Measured', value: 'Average over the last 5 minutes' },
          { name: 'Last Fetched', value: new Date(fetchedAt).toLocaleTimeString() },
        ]}
      />
    </SectionBox>
  );
}

function MetricRequirements() {
  return (
    <SectionBox title="Metric Availability">
      <NameValueTable
        rows={[
          {
            name: 'Power',
            value: (
              <>
                Discrete GPUs, from node-exporter&apos;s hwmon collector, which is on by default.
                The node must use the <code>i915</code> or <code>xe</code> driver.
              </>
            ),
          },
          {
            name: 'Integrated GPUs',
            value: 'Not available. Their driver has no power sensor of its own.',
          },
          {
            name: 'Frequency and utilisation',
            value:
              'Not available from node-exporter. They need a separate exporter, such as Intel XPU Manager.',
          },
        ]}
      />
    </SectionBox>
  );
}

export default function MetricsPage() {
  const [metrics, setMetrics] = useState<GpuMetrics | null>(null);
  const [fetchError, setFetchError] = useState<string | null>(null);
  const [fetching, setFetching] = useState(true);
  const [fetchSeq, setFetchSeq] = useState(0);

  const refresh = useCallback(() => setFetchSeq(seq => seq + 1), []);

  useEffect(() => {
    let cancelled = false;
    setFetching(true);

    fetchGpuMetrics()
      .then(result => {
        if (cancelled) return;
        setMetrics(result);
        setFetchError(
          result
            ? null
            : 'No Prometheus service answered. You can set its location in the settings.'
        );
      })
      .catch((error: unknown) => {
        if (cancelled) return;
        setMetrics(null);
        setFetchError(error instanceof Error ? error.message : String(error));
      })
      .finally(() => {
        if (!cancelled) setFetching(false);
      });

    return () => {
      cancelled = true;
    };
  }, [fetchSeq]);

  return (
    <>
      <SectionHeader
        title="Intel GPU — Metrics"
        actions={[
          <ActionButton
            key="refresh"
            description={fetching ? 'Refreshing metrics' : 'Refresh metrics'}
            icon="mdi:refresh"
            onClick={refresh}
            iconButtonProps={{ disabled: fetching }}
          />,
        ]}
      />

      {fetching && !metrics && <Loader title="Querying Prometheus for GPU metrics..." />}

      {fetchError && (
        <Message
          title="Prometheus Unreachable"
          status="error"
          message={fetchError}
          details={[
            { name: 'Tried', value: getCheckedServicesDescription() },
            { name: 'Settings', value: 'Settings → Plugins → intel-gpu' },
          ]}
        />
      )}

      {metrics && metrics.chips.length === 0 && <NoMetrics />}

      {metrics && metrics.chips.length > 0 && (
        <>
          <PowerSummary metrics={metrics} />
          {metrics.chips.map(chip => (
            <GpuChipCard key={`${chip.instance}-${chip.chip}`} chip={chip} />
          ))}
        </>
      )}

      <MetricRequirements />
    </>
  );
}

/** Lists the GPU nodes only when there is nothing else to show, so it costs nothing otherwise. */
function NoMetrics() {
  const { items: gpuNodes, loading } = useIntelGpuNodes();
  const names = gpuNodes.map(node => node.metadata.name).join(', ') || 'None detected';
  return (
    <Message
      title="No Intel GPU Metrics in Prometheus"
      status="warning"
      message="Prometheus answered, but has no hwmon data for an i915 or xe GPU"
      details={[
        { name: 'GPU Nodes', value: loading ? 'Loading…' : names },
        {
          name: 'Likely cause',
          value:
            'The nodes only have integrated GPUs, node-exporter does not run on them, or its hwmon collector is disabled.',
        },
      ]}
    />
  );
}
