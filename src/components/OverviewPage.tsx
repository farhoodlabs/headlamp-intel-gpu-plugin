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
import { useGpuCluster } from '../api/cluster';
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
import { useT } from '../i18n';
import { AllocationBar } from './common/AllocationBar';
import { NodeLink, PodLink } from './common/links';
import { Message } from './common/Message';
import { PluginPodsTable } from './common/PluginPodsTable';

const MAX_ACTIVE_PODS = 10;

export default function OverviewPage() {
  const t = useT();
  const cluster = useGpuCluster();
  const {
    devicePlugins,
    pluginInstalled,
    podScope,
    nodeError,
    gpuNodes,
    gpuPods,
    pluginPods,
    crdStatus,
    crdError,
    loading,
    error,
  } = useIntelGpuContext();

  if (loading) return <Loader title={t('Loading Intel GPU data...')} />;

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
      <SectionHeader title={t('Intel GPU — Overview')} />

      {error && <Message title={t('Error')} status="error" message={error} />}

      {crdStatus === 'loading' && (
        <Loader title={t('Looking for the Intel GPU device plugin...')} />
      )}

      {crdStatus === 'error' && (
        <Message title={t('Device Plugin Status')} status="error" message={crdError ?? ''} />
      )}

      {podScope === 'complete' &&
        !pluginInstalled &&
        (crdStatus === 'missing' || crdStatus === 'available') && (
          <Message
            title={t('Plugin Not Detected')}
            status="warning"
            message={t('Intel GPU device plugin not found on this cluster')}
            details={[
              {
                name: t('Install (Helm)'),
                value: (
                  <code>
                    helm repo add intel https://intel.github.io/helm-charts && helm install
                    intel-device-plugins-operator intel/intel-device-plugins-operator
                  </code>
                ),
              },
              {
                name: t('Documentation'),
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
          title={t('Notice')}
          status="warning"
          message={t('GpuDevicePlugin CRD not found — limited visibility available')}
          details={[
            {
              name: t('Note'),
              value: t(
                'The device plugin runs without the Intel Device Plugins Operator. Install the operator to see its configuration here.'
              ),
            },
          ]}
        />
      )}

      {devicePlugins.length > 0 && (
        <SectionBox title={t('Device Plugin Status')}>
          <SimpleTable
            columns={[
              { label: t('Name'), getter: (p: GpuDevicePlugin) => p.metadata.name },
              {
                label: t('Status'),
                getter: (p: GpuDevicePlugin) => (
                  <StatusLabel status={pluginStatusToStatus(p)}>{pluginStatusText(p)}</StatusLabel>
                ),
              },
              {
                label: t('Containers per GPU'),
                getter: (p: GpuDevicePlugin) => (p.spec ? String(p.spec.sharedDevNum ?? 1) : '—'),
              },
              {
                label: t('Allocation Policy'),
                getter: (p: GpuDevicePlugin) =>
                  p.spec ? p.spec.preferredAllocationPolicy ?? 'none' : '—',
              },
              {
                label: t('Monitoring'),
                getter: (p: GpuDevicePlugin) =>
                  !p.spec ? '—' : p.spec.enableMonitoring ? t('Enabled') : t('Disabled'),
              },
              {
                label: t('Age'),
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
        <SectionBox title={t('GPU Nodes')}>
          <NameValueTable
            rows={[
              {
                name: t('GPU Nodes'),
                value: (
                  <StatusLabel status={gpuNodes.length > 0 ? 'success' : 'warning'}>
                    {gpuNodes.length}
                  </StatusLabel>
                ),
              },
              { name: t('Ready'), value: String(gpuNodes.filter(isNodeReady).length) },
              { name: t('With discrete GPUs'), value: String(nodesOfType('discrete')) },
              {
                name: t('With integrated GPUs only'),
                value: String(integrated),
                hide: integrated === 0,
              },
              { name: t('GPU type unknown'), value: String(unknown), hide: unknown === 0 },
              { name: t('Physical GPUs'), value: String(gpuTotal), hide: !gpuTotal },
            ]}
          />
        </SectionBox>
      )}

      {podScope === 'restricted' && (
        <Message
          title={t('Limited visibility')}
          status="warning"
          message={t(
            'Only pods in allowed namespaces are visible. Cluster allocation and free slots are unknown.'
          )}
        />
      )}
      {podScope === 'complete' && !nodeError && gpuNodes.length > 0 && (
        <SectionBox title={t('GPU Allocation')}>
          <NameValueTable
            rows={[
              { name: t('Allocated'), value: <AllocationBar allocation={allocation} /> },
              {
                name: t('Free slots'),
                value: allocation.incomplete ? t('Unknown') : String(allocation.free),
              },
              {
                name: t('What this counts'),
                value: t(
                  'GPU slots requested by pods. Each GPU offers as many slots as the device plugin allows containers to share it. This is not how busy the GPUs are.'
                ),
              },
            ]}
          />
        </SectionBox>
      )}

      {!(error && gpuPods.length === 0) && (
        <SectionBox
          title={podScope === 'complete' ? t('GPU Workloads') : t('Visible GPU Workloads')}
        >
          <NameValueTable
            rows={[
              { name: t('GPU Pods'), value: String(workloads.length) },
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
                name: t('Monitoring pods'),
                value: t('{{pods}} monitoring only, excluded above', { pods: monitoringPods }),
                hide: monitoringPods === 0,
              },
            ]}
          />
        </SectionBox>
      )}

      {activePods.length > 0 && (
        <SectionBox title={t('Active GPU Pods')}>
          <SimpleTable
            columns={[
              { label: t('Name'), getter: (p: IntelGpuPod) => <PodLink pod={p} /> },
              { label: t('Namespace'), getter: (p: IntelGpuPod) => p.metadata.namespace ?? '—' },
              {
                label: t('Node'),
                getter: (p: IntelGpuPod) => <NodeLink name={p.spec?.nodeName} />,
              },
              { label: t('GPU Request'), getter: formatPodGpuRequests },
              {
                label: t('Age'),
                getter: (p: IntelGpuPod) => formatAge(p.metadata.creationTimestamp),
              },
            ]}
            data={activePods.slice(0, MAX_ACTIVE_PODS)}
          />
          {activePods.length > MAX_ACTIVE_PODS && (
            <p>
              {t('Showing {{shown}} of {{total}}.', {
                shown: MAX_ACTIVE_PODS,
                total: activePods.length,
              })}{' '}
              <Link activeCluster={cluster} routeName="Intel GPU Pods">
                {t('See all GPU pods')}
              </Link>
            </p>
          )}
        </SectionBox>
      )}
    </>
  );
}
