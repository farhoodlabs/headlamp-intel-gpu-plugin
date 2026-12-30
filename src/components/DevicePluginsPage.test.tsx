import { render, screen } from '@testing-library/react';
import React from 'react';
import { describe, expect, it, vi } from 'vitest';
import { IntelGpuContextValue, useIntelGpuContext } from '../api/IntelGpuDataContext';
import { makeContext, makeDevicePlugin, makePod } from '../test/fixtures';
import DevicePluginsPage from './DevicePluginsPage';

vi.mock('@kinvolk/headlamp-plugin/lib/CommonComponents', () => import('../test/commonComponents'));
vi.mock('../api/IntelGpuDataContext', () => ({ useIntelGpuContext: vi.fn() }));

function renderPage(context: Partial<IntelGpuContextValue> = {}) {
  vi.mocked(useIntelGpuContext).mockReturnValue(makeContext(context));
  render(<DevicePluginsPage />);
}

const row = (name: string) => screen.getByText(name).nextElementSibling?.textContent;

describe('DevicePluginsPage', () => {
  it('shows a loader while loading', () => {
    renderPage({ loading: true });
    expect(screen.getByRole('progressbar')).toBeInTheDocument();
  });

  it('says the CRD is not installed only when it is not', () => {
    renderPage({ crdStatus: 'missing' });
    expect(screen.getByText(/is not installed/)).toBeInTheDocument();
  });

  it('shows why the resources could not be listed', () => {
    const crdError = 'You do not have permission to list GpuDevicePlugins.';
    renderPage({ crdStatus: 'error', crdError, error: 'Could not load pods: boom' });
    expect(screen.getByText(crdError)).toBeInTheDocument();
    expect(screen.getByText('Could not load pods: boom')).toBeInTheDocument();
    expect(screen.queryByText(/is not installed/)).not.toBeInTheDocument();
  });

  it('shows a loader for the CRD on its own', () => {
    renderPage({ crdStatus: 'loading', pluginPods: [makePod('daemon')] });
    expect(screen.getByRole('progressbar')).toHaveTextContent('Loading GpuDevicePlugins...');
    expect(screen.getByText('daemon')).toBeInTheDocument();
  });

  it('says when no resources exist', () => {
    renderPage();
    expect(screen.getByText(/No GpuDevicePlugin resources found/)).toBeInTheDocument();
  });

  it('shows the fields the CRD has', () => {
    const plugin = makeDevicePlugin();
    plugin.spec.tolerations = [
      { key: 'gpu', operator: 'Exists', effect: 'NoSchedule' },
      { key: 'tier', value: 'media' },
      { operator: 'Exists' },
    ];
    plugin.spec.monitoringMode = 'split';
    renderPage({ devicePlugins: [plugin] });

    expect(row('Containers per GPU')).toBe('12');
    expect(row('Monitoring')).toBe('Enabled (split)');
    expect(row('By-path Mode')).toBe('single');
    expect(row('Log Level')).toBe('4');
    expect(row('Tolerations')).toBe('gpu:NoSchedule, tier=media, any taint');
    expect(row('Node Selector')).toBe('node-role.kubernetes.io/gpu=true');
    expect(screen.getByRole('link', { name: 'gpu-node-1' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'intel/intel-gpu-plugin-discrete' })).toHaveAttribute(
      'href',
      '/DaemonSet/intel/intel-gpu-plugin-discrete'
    );
  });

  it('leaves out fields this operator version does not have', () => {
    renderPage({ devicePlugins: [makeDevicePlugin({ spec: {}, status: undefined })] });
    for (const name of ['Resource Manager', 'DaemonSet', 'Nodes', 'Tolerations', 'Log Level']) {
      expect(screen.queryByText(name)).not.toBeInTheDocument();
    }
    expect(row('Monitoring')).toBe('Disabled');
    expect(row('Containers per GPU')).toBe('1');
  });

  it('shows the resource manager for operators that still have it', () => {
    renderPage({ devicePlugins: [makeDevicePlugin({ spec: { resourceManager: true } })] });
    expect(row('Resource Manager')).toBe('Enabled');
  });
});
