/**
 * Plugin settings: where to find Prometheus.
 *
 * Edited under Settings → Plugins → intel-gpu and stored by Headlamp's ConfigStore,
 * which can be read from components (useConfig) and from plain functions (get).
 */

import { ConfigStore } from '@kinvolk/headlamp-plugin/lib';
import { english, Translate } from '../i18n';

/** Must match the name in package.json; Headlamp stores the settings page's data under it. */
export const PLUGIN_NAME = 'intel-gpu';

/** Every field is optional. Blank values mean "use the built-in candidates". */
export interface PrometheusConfig {
  prometheusNamespace?: string;
  prometheusService?: string;
  /** Port number or port name. Defaults to 9090. */
  prometheusPort?: string;
}

export interface PrometheusService {
  namespace: string;
  service: string;
  port: string;
}

export const DEFAULT_PROMETHEUS_PORT = '9090';

/** Services tried in order when nothing is configured, or the configured one is unreachable. */
export const DEFAULT_PROMETHEUS_SERVICES: readonly PrometheusService[] = [
  { namespace: 'monitoring', service: 'kube-prometheus-stack-prometheus', port: '9090' },
  { namespace: 'monitoring', service: 'prometheus-operated', port: '9090' },
  { namespace: 'monitoring', service: 'prometheus', port: '9090' },
];

export const prometheusConfigStore = new ConfigStore<PrometheusConfig>(PLUGIN_NAME);

// ---------------------------------------------------------------------------
// Validation — the values become part of an API server path, so anything that is
// not a legal Kubernetes name is rejected instead of being sent.
// ---------------------------------------------------------------------------

const DNS_LABEL = /^[a-z0-9]([-a-z0-9]{0,61}[a-z0-9])?$/;

function isValidPort(port: string): boolean {
  if (/^\d+$/.test(port)) {
    const value = Number(port);
    return value >= 1 && value <= 65535;
  }
  return DNS_LABEL.test(port);
}

/** Returns a message per invalid field. An empty object means the config is usable. */
export function validatePrometheusConfig(
  config: PrometheusConfig,
  t: Translate = english
): Partial<Record<keyof PrometheusConfig, string>> {
  const namespace = config.prometheusNamespace?.trim() ?? '';
  const service = config.prometheusService?.trim() ?? '';
  const port = config.prometheusPort?.trim() ?? '';
  const errors: Partial<Record<keyof PrometheusConfig, string>> = {};

  if (namespace && !DNS_LABEL.test(namespace)) {
    errors.prometheusNamespace = t('Not a valid Kubernetes namespace name.');
  } else if (!namespace && (service || port)) {
    errors.prometheusNamespace = t('Required when a service or port is set.');
  }
  if (service && !DNS_LABEL.test(service)) {
    errors.prometheusService = t('Not a valid Kubernetes service name.');
  } else if (!service && (namespace || port)) {
    errors.prometheusService = t('Required when a namespace or port is set.');
  }
  if (port && !isValidPort(port)) {
    errors.prometheusPort = t('Use a port number from 1 to 65535, or a port name.');
  }
  return errors;
}

// ---------------------------------------------------------------------------
// Candidate list
// ---------------------------------------------------------------------------

/** The configured service first, when it is complete and valid, then the built-in candidates. */
export function getPrometheusServiceCandidates(
  config: PrometheusConfig = prometheusConfigStore.get() ?? {}
): PrometheusService[] {
  const namespace = config.prometheusNamespace?.trim();
  const service = config.prometheusService?.trim();
  const isUsable =
    namespace && service && Object.keys(validatePrometheusConfig(config)).length === 0;

  if (!isUsable) return [...DEFAULT_PROMETHEUS_SERVICES];
  return [
    { namespace, service, port: config.prometheusPort?.trim() || DEFAULT_PROMETHEUS_PORT },
    ...DEFAULT_PROMETHEUS_SERVICES,
  ];
}
