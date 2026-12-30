import { fireEvent, render, screen } from '@testing-library/react';
import React from 'react';
import { describe, expect, it, vi } from 'vitest';
import SettingsPage from './SettingsPage';

const { storeUpdate } = vi.hoisted(() => ({ storeUpdate: vi.fn() }));

vi.mock('@kinvolk/headlamp-plugin/lib', () => ({
  ConfigStore: vi.fn().mockImplementation(() => ({
    get: vi.fn(() => ({})),
    set: storeUpdate,
    update: storeUpdate,
  })),
}));

vi.mock('@kinvolk/headlamp-plugin/lib/CommonComponents', () => ({
  NameValueTable: ({ rows }: { rows: Array<{ name: string; value: React.ReactNode }> }) => (
    <dl>
      {rows.map(r => (
        <div key={r.name}>
          <dt>{r.name}</dt>
          <dd>{r.value}</dd>
        </div>
      ))}
    </dl>
  ),
}));

describe('SettingsPage', () => {
  it('shows blank fields when nothing is configured', () => {
    render(<SettingsPage />);
    expect(screen.getByLabelText('Prometheus namespace')).toHaveValue('');
    expect(screen.getByLabelText('Prometheus service name')).toHaveValue('');
    expect(screen.getByLabelText('Prometheus port')).toHaveValue('');
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('shows the values Headlamp passes in', () => {
    render(
      <SettingsPage
        data={{ prometheusNamespace: 'myns', prometheusService: 'mysvc', prometheusPort: '9091' }}
      />
    );
    expect(screen.getByLabelText('Prometheus namespace')).toHaveValue('myns');
    expect(screen.getByLabelText('Prometheus service name')).toHaveValue('mysvc');
    expect(screen.getByLabelText('Prometheus port')).toHaveValue('9091');
  });

  it.each([
    ['Prometheus namespace', 'prometheusNamespace'],
    ['Prometheus service name', 'prometheusService'],
    ['Prometheus port', 'prometheusPort'],
  ])('reports an edit of %s without losing the other fields', (label, field) => {
    const onDataChange = vi.fn();
    const data = { prometheusNamespace: 'a', prometheusService: 'b', prometheusPort: '1' };
    render(<SettingsPage data={data} onDataChange={onDataChange} />);
    fireEvent.change(screen.getByLabelText(label), { target: { value: '9' } });
    expect(onDataChange).toHaveBeenCalledWith({ ...data, [field]: '9' });
  });

  it('leaves saving to Headlamp, so Cancel can discard edits', () => {
    render(<SettingsPage data={{}} onDataChange={vi.fn()} />);
    fireEvent.change(screen.getByLabelText('Prometheus namespace'), { target: { value: 'x' } });
    expect(storeUpdate).not.toHaveBeenCalled();
  });

  it.each([
    undefined,
    { prometheusNamespace: 'ops', prometheusService: 'prom', prometheusPort: '9090' },
  ])('restores the original Save state on invalid edits and Cancel (%j)', saved => {
    function Host() {
      const [data, setData] = React.useState<Record<string, string> | undefined>(saved);
      const [key, reopen] = React.useState(0);
      return (
        <>
          <SettingsPage key={key} data={data} onDataChange={setData} />
          <button
            disabled={JSON.stringify(data) === JSON.stringify(saved)}
            onClick={() => storeUpdate(data)}
          >
            Save
          </button>
          <button
            onClick={() => {
              setData(saved);
              reopen(key + 1);
            }}
          >
            Cancel
          </button>
        </>
      );
    }
    render(<Host />);
    const change = (label: string, value: string) =>
      fireEvent.change(screen.getByLabelText('Prometheus ' + label), { target: { value } });
    const save = screen.getByText('Save');
    change('namespace', 'other');
    change('service name', '');
    expect(save).toBeDisabled();
    change('service name', 'prometheus');
    expect(save).toBeEnabled();
    change('port', '65536');
    expect(save).toBeDisabled();
    expect(screen.getByLabelText('Prometheus port')).toHaveValue('65536');
    change('port', '9091');
    expect(save).toBeEnabled();
    fireEvent.click(screen.getByText('Cancel'));
    expect(screen.getByLabelText('Prometheus namespace')).toHaveValue(
      saved?.prometheusNamespace ?? ''
    );
    expect(save).toBeDisabled();
    if (saved) {
      change('namespace', '');
      change('service name', '');
      change('port', '');
      fireEvent.click(save);
      expect(storeUpdate).toHaveBeenCalledWith({
        prometheusNamespace: '',
        prometheusService: '',
        prometheusPort: '',
      });
    }
  });

  it('explains what is wrong with an invalid or incomplete configuration', () => {
    render(<SettingsPage data={{ prometheusNamespace: '../kube-system', prometheusPort: '0' }} />);
    expect(screen.getByLabelText('Prometheus namespace')).toBeInvalid();
    expect(screen.getByText(/Not a valid Kubernetes namespace name/)).toBeInTheDocument();
    expect(screen.getByText(/Required when a namespace or port is set/)).toBeInTheDocument();
    expect(screen.getByText(/port number from 1 to 65535/)).toBeInTheDocument();
  });
});
