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
import { useIntelGpuContext } from '../api/IntelGpuDataContext';
import { formatAge, GpuDevicePlugin, pluginStatusText, pluginStatusToStatus } from '../api/k8s';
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
  const { spec, status } = plugin;
  const daemonSet = status?.controlledDaemonSet;
  const nodeNames = status?.nodeNames ?? [];
  const nodeSelector = Object.entries(spec.nodeSelector ?? {});

  return (
    <SectionBox title={`GpuDevicePlugin: ${plugin.metadata.name}`}>
      <NameValueTable
        rows={[
          {
            name: 'Status',
            value: (
              <StatusLabel status={pluginStatusToStatus(plugin)}>
                {pluginStatusText(plugin)}
              </StatusLabel>
            ),
          },
          { name: 'Image', value: spec.image ?? '—' },
          {
            name: 'DaemonSet',
            value: daemonSet?.name && (
              <Link
                routeName="DaemonSet"
                params={{ namespace: daemonSet.namespace, name: daemonSet.name }}
              >
                {daemonSet.namespace}/{daemonSet.name}
              </Link>
            ),
            hide: !daemonSet?.name,
          },
          {
            name: 'Nodes',
            value: nodeNames.map((name, i) => (
              <React.Fragment key={name}>
                {i > 0 && ', '}
                <NodeLink name={name} />
              </React.Fragment>
            )),
            hide: nodeNames.length === 0,
          },
          {
            name: 'Node Selector',
            value: nodeSelector.map(([key, value]) => `${key}=${value}`).join(', ') || '—',
          },
          {
            name: 'Tolerations',
            value: (spec.tolerations ?? []).map(formatToleration).join(', '),
            hide: !spec.tolerations?.length,
          },
          { name: 'Containers per GPU', value: String(spec.sharedDevNum ?? 1) },
          { name: 'Allocation Policy', value: spec.preferredAllocationPolicy ?? 'none' },
          {
            name: 'Monitoring',
            value: spec.enableMonitoring
              ? `Enabled${spec.monitoringMode ? ` (${spec.monitoringMode})` : ''}`
              : 'Disabled',
          },
          { name: 'Only these device IDs', value: spec.allowIDs, hide: !spec.allowIDs },
          { name: 'Except these device IDs', value: spec.denyIDs, hide: !spec.denyIDs },
          { name: 'By-path Mode', value: spec.bypathMode, hide: !spec.bypathMode },
          {
            name: 'Resource Manager',
            value: spec.resourceManager ? 'Enabled' : 'Disabled',
            hide: spec.resourceManager === undefined,
          },
          { name: 'Log Level', value: String(spec.logLevel), hide: spec.logLevel === undefined },
          { name: 'Age', value: formatAge(plugin.metadata.creationTimestamp) },
        ]}
      />
    </SectionBox>
  );
}

export default function DevicePluginsPage() {
  const { devicePlugins, pluginPods, crdStatus, crdError, loading, error } = useIntelGpuContext();

  if (loading) return <Loader title="Loading device plugin data..." />;

  return (
    <>
      <SectionHeader title="Intel GPU — Device Plugins" />

      {error && <Message title="Error" status="error" message={error} />}

      {crdStatus === 'loading' && <Loader title="Loading GpuDevicePlugins..." />}

      {crdStatus === 'error' && (
        <Message title="GpuDevicePlugins Not Loaded" status="error" message={crdError ?? ''} />
      )}

      {crdStatus === 'missing' && (
        <Message
          title="CRD Not Available"
          status="warning"
          message="GpuDevicePlugin CRD (deviceplugin.intel.com/v1) is not installed"
          details={[
            {
              name: 'Note',
              value:
                'Install the Intel Device Plugins Operator to manage GpuDevicePlugin resources. ' +
                'Plugin daemon pods are shown below if detected.',
            },
          ]}
        />
      )}

      {crdStatus === 'available' && devicePlugins.length === 0 && (
        <Message
          title="No Device Plugins"
          status="warning"
          message="No GpuDevicePlugin resources found on this cluster"
          details={[
            {
              name: 'Create one',
              value: 'Apply a GpuDevicePlugin manifest; see the Intel documentation for examples.',
            },
          ]}
        />
      )}

      {devicePlugins.map(plugin => (
        <DevicePluginCard key={plugin.metadata.uid ?? plugin.metadata.name} plugin={plugin} />
      ))}

      <PluginPodsTable pods={pluginPods} />
    </>
  );
}
