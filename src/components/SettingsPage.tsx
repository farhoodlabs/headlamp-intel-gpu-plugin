/**
 * SettingsPage — plugin settings, shown under Settings → Plugins → intel-gpu.
 *
 * Keep incomplete edits in local state. Headlamp compares onDataChange values with
 * the original configuration and writes to ConfigStore only on Save.
 */
import { PluginSettingsDetailsProps } from '@kinvolk/headlamp-plugin/lib';
import { NameValueTable } from '@kinvolk/headlamp-plugin/lib/CommonComponents';
import React from 'react';
import {
  DEFAULT_PROMETHEUS_PORT,
  DEFAULT_PROMETHEUS_SERVICES,
  PrometheusConfig,
  validatePrometheusConfig,
} from '../api/pluginConfig';
import { useT } from '../i18n';

// Headlamp does not publish its palette as CSS variables, so colours are inherited from
// the active theme instead of being guessed here.
const inputStyle: React.CSSProperties = {
  width: '100%',
  maxWidth: '420px',
  padding: '8px 12px',
  border: '1px solid currentColor',
  borderRadius: '4px',
  background: 'transparent',
  color: 'inherit',
  font: 'inherit',
  boxSizing: 'border-box',
};

const helpStyle: React.CSSProperties = { fontSize: '0.85em', opacity: 0.8, marginTop: '4px' };

interface FieldProps {
  id: string;
  label: string;
  value: string;
  placeholder: string;
  help: string;
  error?: string;
  onChange: (value: string) => void;
}

function Field({ id, label, value, placeholder, help, error, onChange }: FieldProps) {
  return (
    <div>
      <input
        id={id}
        type="text"
        value={value}
        placeholder={placeholder}
        onChange={event => onChange(event.target.value)}
        style={inputStyle}
        aria-label={label}
        aria-invalid={Boolean(error)}
        aria-describedby={`${id}-help`}
        autoComplete="off"
        spellCheck={false}
      />
      <div id={`${id}-help`} role={error ? 'alert' : undefined} style={helpStyle}>
        {error ? `⚠ ${error}` : help}
      </div>
    </div>
  );
}

export default function SettingsPage({ data, onDataChange }: PluginSettingsDetailsProps) {
  const t = useT();
  const [saved] = React.useState(data);
  const [config, setConfig] = React.useState<PrometheusConfig>(data ?? {});
  const errors = validatePrometheusConfig(config, t);

  const update = (field: keyof PrometheusConfig) => (value: string) => {
    const next = { ...config, [field]: value };
    setConfig(next);
    // Headlamp compares this value with the persisted config to enable Save.
    if (Object.keys(validatePrometheusConfig(next)).length) {
      // An unconfigured store starts at undefined. Passing {} would enable Save.
      // The SDK types the setter more narrowly than its own initial state.
      const restore = onDataChange as ((initial: typeof saved) => void) | undefined;
      restore?.(saved);
    } else onDataChange?.(next);
  };

  return (
    <>
      <p>
        {t(
          'Metrics reads GPU power from Prometheus. Leave all fields blank to try these services.'
        )}{' '}
        {DEFAULT_PROMETHEUS_SERVICES.map(s => `${s.namespace}/${s.service}`).join(', ')}.
      </p>
      <NameValueTable
        rows={[
          {
            name: t('Prometheus namespace'),
            value: (
              <Field
                id="intel-gpu-prometheus-namespace"
                label={t('Prometheus namespace')}
                value={config.prometheusNamespace ?? ''}
                placeholder="observability"
                help={t('Namespace the Prometheus service runs in.')}
                error={errors.prometheusNamespace}
                onChange={update('prometheusNamespace')}
              />
            ),
          },
          {
            name: t('Prometheus service name'),
            value: (
              <Field
                id="intel-gpu-prometheus-service"
                label={t('Prometheus service name')}
                value={config.prometheusService ?? ''}
                placeholder="monitoring-kube-prometheus-prometheus"
                help={t('Name of the Kubernetes Service.')}
                error={errors.prometheusService}
                onChange={update('prometheusService')}
              />
            ),
          },
          {
            name: t('Prometheus port'),
            value: (
              <Field
                id="intel-gpu-prometheus-port"
                label={t('Prometheus port')}
                value={config.prometheusPort ?? ''}
                placeholder={DEFAULT_PROMETHEUS_PORT}
                help={t('Port number or name. Defaults to {{port}}.', {
                  port: DEFAULT_PROMETHEUS_PORT,
                })}
                error={errors.prometheusPort}
                onChange={update('prometheusPort')}
              />
            ),
          },
        ]}
      />
      <p style={helpStyle}>
        {t('The configured service is tried first. Clear all fields to restore defaults.')}
      </p>
    </>
  );
}
