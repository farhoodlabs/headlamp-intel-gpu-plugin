/**
 * SettingsPage — plugin settings, shown under Settings → Plugins → intel-gpu.
 *
 * Headlamp owns the draft: it passes the current values in `data`, takes edits through
 * `onDataChange`, and writes them to the ConfigStore when the user presses Save. Nothing
 * is stored from here, so Cancel discards the edits.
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
  const config: PrometheusConfig = data ?? {};
  const errors = validatePrometheusConfig(config);

  const update = (field: keyof PrometheusConfig) => (value: string) =>
    onDataChange?.({ ...config, [field]: value });

  return (
    <>
      <p>
        The Metrics page reads GPU power from Prometheus. Leave these fields blank to try the usual
        kube-prometheus-stack services:{' '}
        {DEFAULT_PROMETHEUS_SERVICES.map(s => `${s.namespace}/${s.service}`).join(', ')}.
      </p>
      <NameValueTable
        rows={[
          {
            name: 'Prometheus namespace',
            value: (
              <Field
                id="intel-gpu-prometheus-namespace"
                label="Prometheus namespace"
                value={config.prometheusNamespace ?? ''}
                placeholder="observability"
                help="Namespace the Prometheus service runs in."
                error={errors.prometheusNamespace}
                onChange={update('prometheusNamespace')}
              />
            ),
          },
          {
            name: 'Prometheus service name',
            value: (
              <Field
                id="intel-gpu-prometheus-service"
                label="Prometheus service name"
                value={config.prometheusService ?? ''}
                placeholder="monitoring-kube-prometheus-prometheus"
                help="Name of the Kubernetes Service."
                error={errors.prometheusService}
                onChange={update('prometheusService')}
              />
            ),
          },
          {
            name: 'Prometheus port',
            value: (
              <Field
                id="intel-gpu-prometheus-port"
                label="Prometheus port"
                value={config.prometheusPort ?? ''}
                placeholder={DEFAULT_PROMETHEUS_PORT}
                help={`Port number or name. Defaults to ${DEFAULT_PROMETHEUS_PORT}.`}
                error={errors.prometheusPort}
                onChange={update('prometheusPort')}
              />
            ),
          },
        ]}
      />
      <p style={helpStyle}>
        The configured service is tried first. If it does not answer, the plugin falls back to the
        services above. Invalid settings are ignored.
      </p>
    </>
  );
}
