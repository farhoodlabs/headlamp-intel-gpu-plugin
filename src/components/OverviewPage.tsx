/**
 * OverviewPage — plugin health, GPU nodes, allocation, and running GPU workloads.
 */

import {
  Link,
  Loader,
  NameValueTable,
  SectionBox,
  SectionHeader,
  SimpleTable,
  StatusLabel,
} from '@kinvolk/headlamp-plugin/lib/CommonComponents';
import React from 'react';
import { useIntelGpuContext } from '../api/IntelGpuDataContext';
import {
  formatAge,
  formatPodGpuRequests,
  getGpuAllocation,
  getNodeGpuCount,
  getNodeGpuType,
  GpuDevicePlugin,
  GpuType,
  IntelGpuPod,
  isGpuWorkloadPod,
  isNodeReady,
  pluginStatusText,
  pluginStatusToStatus,
} from '../api/k8s';
import { AllocationBar } from './common/AllocationBar';
import { NodeLink, PodLink } from './common/links';
import { Message } from './common/Message';
import { PluginPodsTable } from './common/PluginPodsTable';

const MAX_ACTIVE_PODS = 10;

export default function OverviewPage() {
  const {
    devicePlugins,
    pluginInstalled,
    gpuNodes,
    gpuPods,
    pluginPods,
    crdStatus,
    crdError,
    loading,
    error,
  } = useIntelGpuContext();

  if (loading) return <Loader title="Loading Intel GPU data..." />;

  const nodesOfType = (type: GpuType) => gpuNodes.filter(n => getNodeGpuType(n) === type).length;
  const integrated = nodesOfType('integrated');
  const unknown = nodesOfType('unknown');

  // Leave the total out rather than show one that misses some nodes.
  const gpuCounts = gpuNodes.map(node => getNodeGpuCount(node, devicePlugins));
  const gpuTotal = gpuCounts.includes(null)
    ? null
    : gpuCounts.reduce<number>((sum, count) => sum + (count ?? 0), 0);

  const allocation = getGpuAllocation(gpuNodes, gpuPods);

  const workloads = gpuPods.filter(isGpuWorkloadPod);
  const monitoringPods = gpuPods.length - workloads.length;
  const inPhase = (phase: string) => workloads.filter(p => p.status?.phase === phase).length;
  const activePods = workloads.filter(p => p.status?.phase === 'Running');

  return (
    <>
      <SectionHeader title="Intel GPU — Overview" />

      {error && <Message title="Error" status="error" message={error} />}

      {crdStatus === 'loading' && <Loader title="Looking for the Intel GPU device plugin..." />}

      {crdStatus === 'error' && (
        <Message title="Device Plugin Status" status="error" message={crdError ?? ''} />
      )}

      {!pluginInstalled && (crdStatus === 'missing' || crdStatus === 'available') && (
        <Message
          title="Plugin Not Detected"
          status="warning"
          message="Intel GPU device plugin not found on this cluster"
          details={[
            {
              name: 'Install (Helm)',
              value: (
                <code>
                  helm repo add intel https://intel.github.io/helm-charts && helm install
                  intel-device-plugins-operator intel/intel-device-plugins-operator
                </code>
              ),
            },
            {
              name: 'Documentation',
              value: (
                <a
                  href="https://intel.github.io/intel-device-plugins-for-kubernetes/"
                  target="_blank"
                  rel="noreferrer"
                >
                  Intel Device Plugins for Kubernetes
                </a>
              ),
            },
          ]}
        />
      )}

      {pluginInstalled && crdStatus === 'missing' && (
        <Message
          title="Notice"
          status="warning"
          message="GpuDevicePlugin CRD not found — limited visibility available"
          details={[
            {
              name: 'Note',
              value:
                'The device plugin runs without the Intel Device Plugins Operator. Install the operator to see its configuration here.',
            },
          ]}
        />
      )}

      {devicePlugins.length > 0 && (
        <SectionBox title="Device Plugin Status">
          <SimpleTable
            columns={[
              { label: 'Name', getter: (p: GpuDevicePlugin) => p.metadata.name },
              {
                label: 'Status',
                getter: (p: GpuDevicePlugin) => (
                  <StatusLabel status={pluginStatusToStatus(p)}>{pluginStatusText(p)}</StatusLabel>
                ),
              },
              {
                label: 'Containers per GPU',
                getter: (p: GpuDevicePlugin) => String(p.spec.sharedDevNum ?? 1),
              },
              {
                label: 'Allocation Policy',
                getter: (p: GpuDevicePlugin) => p.spec.preferredAllocationPolicy ?? 'none',
              },
              {
                label: 'Monitoring',
                getter: (p: GpuDevicePlugin) => (p.spec.enableMonitoring ? 'Enabled' : 'Disabled'),
              },
              {
                label: 'Age',
                getter: (p: GpuDevicePlugin) => formatAge(p.metadata.creationTimestamp),
              },
            ]}
            data={devicePlugins}
          />
        </SectionBox>
      )}

      <PluginPodsTable pods={pluginPods} />

      {/* A zero would be a guess when the list could not be loaded; the error says why. */}
      {!(error && gpuNodes.length === 0) && (
        <SectionBox title="GPU Nodes">
          <NameValueTable
            rows={[
              {
                name: 'GPU Nodes',
                value: (
                  <StatusLabel status={gpuNodes.length > 0 ? 'success' : 'warning'}>
                    {gpuNodes.length}
                  </StatusLabel>
                ),
              },
              { name: 'Ready', value: String(gpuNodes.filter(isNodeReady).length) },
              { name: 'With discrete GPUs', value: String(nodesOfType('discrete')) },
              {
                name: 'With integrated GPUs only',
                value: String(integrated),
                hide: integrated === 0,
              },
              { name: 'GPU type unknown', value: String(unknown), hide: unknown === 0 },
              { name: 'Physical GPUs', value: String(gpuTotal), hide: !gpuTotal },
            ]}
          />
        </SectionBox>
      )}

      {allocation.allocatable > 0 && (
        <SectionBox title="GPU Allocation">
          <NameValueTable
            rows={[
              { name: 'Allocated', value: <AllocationBar allocation={allocation} /> },
              { name: 'Free slots', value: String(allocation.allocatable - allocation.used) },
              {
                name: 'What this counts',
                value:
                  'GPU slots requested by pods. Each GPU offers as many slots as the device plugin allows containers to share it. This is not how busy the GPUs are.',
              },
            ]}
          />
        </SectionBox>
      )}

      {!(error && gpuPods.length === 0) && (
        <SectionBox title="GPU Workloads">
          <NameValueTable
            rows={[
              { name: 'GPU Pods', value: String(workloads.length) },
              ...(['Running', 'Pending', 'Succeeded', 'Failed', 'Unknown'] as const).map(phase => ({
                name: phase,
                value: (
                  <StatusLabel
                    status={
                      phase === 'Failed'
                        ? 'error'
                        : phase === 'Running' || phase === 'Succeeded'
                        ? 'success'
                        : 'warning'
                    }
                  >
                    {inPhase(phase)}
                  </StatusLabel>
                ),
                hide: inPhase(phase) === 0,
              })),
              {
                name: 'Monitoring pods',
                value: `${monitoringPods} (read GPU metrics; not counted above)`,
                hide: monitoringPods === 0,
              },
            ]}
          />
        </SectionBox>
      )}

      {activePods.length > 0 && (
        <SectionBox title="Active GPU Pods">
          <SimpleTable
            columns={[
              { label: 'Name', getter: (p: IntelGpuPod) => <PodLink pod={p} /> },
              { label: 'Namespace', getter: (p: IntelGpuPod) => p.metadata.namespace ?? '—' },
              { label: 'Node', getter: (p: IntelGpuPod) => <NodeLink name={p.spec?.nodeName} /> },
              { label: 'GPU Request', getter: formatPodGpuRequests },
              {
                label: 'Age',
                getter: (p: IntelGpuPod) => formatAge(p.metadata.creationTimestamp),
              },
            ]}
            data={activePods.slice(0, MAX_ACTIVE_PODS)}
          />
          {activePods.length > MAX_ACTIVE_PODS && (
            <p>
              Showing {MAX_ACTIVE_PODS} of {activePods.length}.{' '}
              <Link routeName="Intel GPU Pods">See all GPU pods</Link>
            </p>
          )}
        </SectionBox>
      )}
    </>
  );
}
