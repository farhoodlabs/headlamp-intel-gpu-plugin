/**
 * intel-gpu-plugin — entry point.
 *
 *   - Sidebar section: Overview / Device Plugins / GPU Nodes / GPU Pods / Metrics
 *   - Node page: Intel GPU section, for nodes with an Intel GPU
 *   - Pod page: GPU requests per container, for pods that request one
 *   - Nodes table: Intel GPU column
 *   - Plugin settings: where to find Prometheus
 */

import {
  K8s,
  PluginSettingsDetailsProps,
  registerDetailsViewSection,
  registerPluginSettings,
  registerResourceTableColumnsProcessor,
  registerRoute,
  registerSidebarEntry,
  useTranslation,
} from '@kinvolk/headlamp-plugin/lib';
import React from 'react';
import { GpuCluster } from './api/cluster';
import {
  DevicePluginsProvider,
  GpuPodsProvider,
  IntelGpuDataProvider,
} from './api/IntelGpuDataContext';
import { getRawObject, isGpuRequestingPod, isIntelGpuNode } from './api/k8s';
import { PLUGIN_NAME } from './api/pluginConfig';
import DevicePluginsPage from './components/DevicePluginsPage';
import { addIntelGpuColumn } from './components/integrations/NodeColumns';
import MetricsPage from './components/MetricsPage';
import NodeDetailSection from './components/NodeDetailSection';
import NodesPage from './components/NodesPage';
import OverviewPage from './components/OverviewPage';
import PodDetailSection from './components/PodDetailSection';
import PodsPage from './components/PodsPage';
import SettingsPage from './components/SettingsPage';
import { english, Translate, TranslationContext } from './i18n';

// ---------------------------------------------------------------------------
// Sidebar entries
// ---------------------------------------------------------------------------

registerSidebarEntry({
  parent: null,
  name: 'intel-gpu',
  label: 'Intel GPU',
  url: '/intel-gpu',
  icon: 'mdi:gpu',
});

registerSidebarEntry({
  parent: 'intel-gpu',
  name: 'intel-gpu-overview',
  label: 'Overview',
  url: '/intel-gpu',
  icon: 'mdi:view-dashboard',
});

registerSidebarEntry({
  parent: 'intel-gpu',
  name: 'intel-gpu-device-plugins',
  label: 'Device Plugins',
  url: '/intel-gpu/device-plugins',
  icon: 'mdi:chip',
});

registerSidebarEntry({
  parent: 'intel-gpu',
  name: 'intel-gpu-nodes',
  label: 'GPU Nodes',
  url: '/intel-gpu/nodes',
  icon: 'mdi:server',
});

registerSidebarEntry({
  parent: 'intel-gpu',
  name: 'intel-gpu-pods',
  label: 'GPU Pods',
  url: '/intel-gpu/pods',
  icon: 'mdi:cube-outline',
});

registerSidebarEntry({
  parent: 'intel-gpu',
  name: 'intel-gpu-metrics',
  label: 'Metrics',
  url: '/intel-gpu/metrics',
  icon: 'mdi:chart-line',
});

// ---------------------------------------------------------------------------
// Routes
//
// Headlamp shows `name` in the browser's title, and <Link routeName> looks routes up by it.
// ---------------------------------------------------------------------------

// Older Headlamp versions do not provide the plugin translation hook.
const useLocale = useTranslation ?? (() => ({ t: english, ready: true }));
function Translations({ children }: { children: React.ReactNode }) {
  const { t: translateKey, ready } = useLocale('intel-gpu');
  const translate: Translate = (key, values) => translateKey(key, values) || english(key, values);
  return (
    <TranslationContext.Provider value={ready ? translate : english}>
      {children}
    </TranslationContext.Provider>
  );
}

function ClusterPages({ children }: { children: React.ReactNode }) {
  const clusters = K8s.useSelectedClusters();
  return (
    <Translations>
      {clusters.map(cluster => (
        <GpuCluster.Provider key={cluster} value={cluster}>
          {clusters.length > 1 && <h2>{cluster}</h2>}
          {children}
        </GpuCluster.Provider>
      ))}
    </Translations>
  );
}

registerRoute({
  path: '/intel-gpu',
  sidebar: 'intel-gpu-overview',
  name: 'Intel GPU Overview',
  exact: true,
  component: () => (
    <ClusterPages>
      <IntelGpuDataProvider>
        <OverviewPage />
      </IntelGpuDataProvider>
    </ClusterPages>
  ),
});

registerRoute({
  path: '/intel-gpu/device-plugins',
  sidebar: 'intel-gpu-device-plugins',
  name: 'Intel GPU Device Plugins',
  exact: true,
  component: () => (
    <ClusterPages>
      <DevicePluginsProvider>
        <DevicePluginsPage />
      </DevicePluginsProvider>
    </ClusterPages>
  ),
});

registerRoute({
  path: '/intel-gpu/nodes',
  sidebar: 'intel-gpu-nodes',
  name: 'Intel GPU Nodes',
  exact: true,
  component: () => (
    <ClusterPages>
      <IntelGpuDataProvider>
        <NodesPage />
      </IntelGpuDataProvider>
    </ClusterPages>
  ),
});

registerRoute({
  path: '/intel-gpu/pods',
  sidebar: 'intel-gpu-pods',
  name: 'Intel GPU Pods',
  exact: true,
  component: () => (
    <ClusterPages>
      <GpuPodsProvider>
        <PodsPage />
      </GpuPodsProvider>
    </ClusterPages>
  ),
});

registerRoute({
  path: '/intel-gpu/metrics',
  sidebar: 'intel-gpu-metrics',
  name: 'Intel GPU Metrics',
  exact: true,
  component: () => (
    <ClusterPages>
      <MetricsPage />
    </ClusterPages>
  ),
});

// ---------------------------------------------------------------------------
// Sections on Headlamp's own Node and Pod pages
//
// Headlamp offers every resource to every section, so check before mounting anything
// that fetches data.
// ---------------------------------------------------------------------------

registerDetailsViewSection(({ resource }) => {
  if (resource?.kind !== 'Node') return null;
  const node = getRawObject(resource);
  return isIntelGpuNode(node) ? (
    <Translations>
      <GpuCluster.Provider value={resource.cluster}>
        <NodeDetailSection node={node} cluster={resource.cluster} />
      </GpuCluster.Provider>
    </Translations>
  ) : null;
});

registerDetailsViewSection(({ resource }) => {
  if (resource?.kind !== 'Pod') return null;
  const pod = getRawObject(resource);
  return isGpuRequestingPod(pod) ? (
    <Translations>
      <GpuCluster.Provider value={resource.cluster}>
        <PodDetailSection pod={pod} />
      </GpuCluster.Provider>
    </Translations>
  ) : null;
});

// ---------------------------------------------------------------------------
// Column in Headlamp's own Nodes table
// ---------------------------------------------------------------------------

registerResourceTableColumnsProcessor(({ id, columns }) =>
  id === 'headlamp-nodes' ? addIntelGpuColumn(columns) : columns
);

// ---------------------------------------------------------------------------
// Plugin settings — where to find Prometheus
// ---------------------------------------------------------------------------

registerPluginSettings(
  PLUGIN_NAME,
  (props: PluginSettingsDetailsProps) => (
    <Translations>
      <SettingsPage {...props} />
    </Translations>
  ),
  true
);
