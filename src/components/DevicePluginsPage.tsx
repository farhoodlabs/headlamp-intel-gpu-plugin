/**
 * DevicePluginsPage — configuration and status of each GpuDevicePlugin, and the pods it runs.
 */
import {
  Link,
  Loader,
  NameValueTable,
  SectionBox,
  SectionHeader,
  StatusLabel,
} from '@kinvolk/headlamp-plugin/lib/CommonComponents';
import React from 'react';
import { useGpuCluster } from '../api/cluster';
import { useIntelGpuContext } from '../api/IntelGpuDataContext';
import { formatAge, GpuDevicePlugin, pluginStatusText, pluginStatusToStatus } from '../api/k8s';
import { useT } from '../i18n';
import { NodeLink } from './common/links';
import { Message } from './common/Message';
import { PluginPodsTable } from './common/PluginPodsTable';

function formatToleration(toleration: {
  key?: string;
  operator?: string;
  value?: string;
  effect?: string;
}): string {
  const { key, operator, value, effect } = toleration;
  const match = operator === 'Exists' || !value ? key ?? 'any taint' : `${key}=${value}`;
  return effect ? `${match}:${effect}` : match;
}

function DevicePluginCard({ plugin }: { plugin: GpuDevicePlugin }) {
  const t = useT();
  const cluster = useGpuCluster();
  const { spec, status } = plugin;
  if (!spec)
    return (
      <Message
        title={`GpuDevicePlugin: ${plugin.metadata.name}`}
        status="warning"
        message={t('Configuration unavailable. The API returned no spec.')}
      />
    );
  const daemonSet = status?.controlledDaemonSet;
  const nodeNames = status?.nodeNames ?? [];
  const nodeSelector = Object.entries(spec.nodeSelector ?? {});

  return (
    <SectionBox title={`GpuDevicePlugin: ${plugin.metadata.name}`}>
      <NameValueTable
        rows={[
          {
            name: t('Status'),
            value: (
              <StatusLabel status={pluginStatusToStatus(plugin)}>
                {pluginStatusText(plugin)}
              </StatusLabel>
            ),
          },
          { name: t('Image'), value: spec.image ?? '—' },
          {
            name: t('DaemonSet'),
            value: daemonSet?.name && (
              <Link
                routeName="DaemonSet"
                activeCluster={cluster}
                params={{ namespace: daemonSet.namespace, name: daemonSet.name }}
              >
                {daemonSet.namespace}/{daemonSet.name}
              </Link>
            ),
            hide: !daemonSet?.name,
          },
          {
            name: t('Nodes'),
            value: nodeNames.map((name, i) => (
              <React.Fragment key={name}>
                {i > 0 && ', '}
                <NodeLink name={name} />
              </React.Fragment>
            )),
            hide: nodeNames.length === 0,
          },
          {
            name: t('Node Selector'),
            value: nodeSelector.map(([key, value]) => `${key}=${value}`).join(', ') || '—',
          },
          {
            name: t('Tolerations'),
            value: (spec.tolerations ?? []).map(formatToleration).join(', '),
            hide: !spec.tolerations?.length,
          },
          { name: t('Containers per GPU'), value: String(spec.sharedDevNum ?? 1) },
          { name: t('Allocation Policy'), value: spec.preferredAllocationPolicy ?? 'none' },
          {
            name: t('Monitoring'),
            value: spec.enableMonitoring
              ? `${t('Enabled')}${spec.monitoringMode ? ` (${spec.monitoringMode})` : ''}`
              : t('Disabled'),
          },
          { name: t('Only these device IDs'), value: spec.allowIDs, hide: !spec.allowIDs },
          { name: t('Except these device IDs'), value: spec.denyIDs, hide: !spec.denyIDs },
          { name: t('By-path Mode'), value: spec.bypathMode, hide: !spec.bypathMode },
          {
            name: t('Resource Manager'),
            value: spec.resourceManager ? t('Enabled') : t('Disabled'),
            hide: spec.resourceManager === undefined,
          },
          { name: t('Log Level'), value: String(spec.logLevel), hide: spec.logLevel === undefined },
          { name: t('Age'), value: formatAge(plugin.metadata.creationTimestamp) },
        ]}
      />
    </SectionBox>
  );
}

export default function DevicePluginsPage() {
  const t = useT();
  const { devicePlugins, pluginPods, crdStatus, crdError, loading, error } = useIntelGpuContext();

  return (
    <>
      <SectionHeader title={t('Intel GPU — Device Plugins')} />

      {error && <Message title={t('Error')} status="error" message={error} />}

      {crdStatus === 'loading' && <Loader title={t('Loading GpuDevicePlugins...')} />}

      {crdStatus === 'error' && (
        <Message title={t('GpuDevicePlugins Not Loaded')} status="error" message={crdError ?? ''} />
      )}

      {crdStatus === 'missing' && (
        <Message
          title={t('CRD Not Available')}
          status="warning"
          message={t('GpuDevicePlugin CRD (deviceplugin.intel.com/v1) is not installed')}
          details={[
            {
              name: t('Note'),
              value: t(
                'Install the Intel Device Plugins Operator to manage GpuDevicePlugin resources. Plugin daemon pods are shown below if detected.'
              ),
            },
          ]}
        />
      )}

      {crdStatus === 'available' && devicePlugins.length === 0 && (
        <Message
          title={t('No Device Plugins')}
          status="warning"
          message={t('No GpuDevicePlugin resources found on this cluster')}
          details={[
            {
              name: t('Create one'),
              value: t(
                'Apply a GpuDevicePlugin manifest; see the Intel documentation for examples.'
              ),
            },
          ]}
        />
      )}

      {devicePlugins.map(plugin => (
        <DevicePluginCard key={plugin.metadata.uid ?? plugin.metadata.name} plugin={plugin} />
      ))}

      {loading && <Loader title={t('Loading device plugin pods...')} />}
      <PluginPodsTable pods={pluginPods} />
    </>
  );
}
