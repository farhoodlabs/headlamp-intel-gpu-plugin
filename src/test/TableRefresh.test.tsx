// Exercise the SDK Table comparator with the actual plugin columns and mocked host hooks.
import { createTheme, ThemeProvider } from '@mui/material/styles';
import { cleanup, render, screen, within } from '@testing-library/react';
import React from 'react';
import { afterEach, expect, it, vi } from 'vitest';
import NodesPage from '../components/NodesPage';
import PodsPage from '../components/PodsPage';
import { makeContainer, makeContext, makeNode, makePod } from '../test/fixtures';
const { context } = vi.hoisted(() => ({ context: vi.fn() }));
vi.mock('../api/IntelGpuDataContext', () => ({ useIntelGpuContext: context }));
vi.mock('@kinvolk/headlamp-plugin/lib/CommonComponents', async () => ({
  ...(await import('../test/commonComponents')),
  Table: (await import('@kinvolk/headlamp-plugin/lib/components/common/Table/Table.js')).default,
}));
vi.mock('@kinvolk/headlamp-plugin/lib/helpers/tablesRowsPerPage', () => ({
  getTablesRowsPerPage: () => 10,
  setTablesRowsPerPage: vi.fn(),
}));
vi.mock('@kinvolk/headlamp-plugin/lib/lib/useShortcut', () => ({ useShortcut: () => {} }));
vi.mock('@kinvolk/headlamp-plugin/lib/lib/util', () => ({
  useURLState: (_: string, o: { defaultValue: number }) => React.useState(o.defaultValue),
}));
vi.mock('@kinvolk/headlamp-plugin/lib/components/App/Settings/hook', () => ({
  useSettings: () => [10, 25, 50],
}));
vi.mock('@kinvolk/headlamp-plugin/lib/components/resourceMap/useQueryParamsState', () => ({
  useQueryParamsState: () => React.useState(''),
}));
vi.mock('@kinvolk/headlamp-plugin/lib/components/common/EmptyContent', () => ({
  default: () => null,
}));
vi.mock('@kinvolk/headlamp-plugin/lib/components/common/Loader', () => ({ default: () => null }));
vi.mock('react-i18next', () => ({
  useTranslation: () => ({ t: (k: string) => k, i18n: { language: 'en' } }),
}));
const theme = createTheme();
Object.assign(theme.palette, { tables: { head: { borderColor: '#aaa' } } });
function app(x: React.ReactNode) {
  return <ThemeProvider theme={theme}>{x}</ThemeProvider>;
}
afterEach(cleanup);
it('keeps the readiness cell current after polling', () => {
  const pod = makePod();
  context.mockReturnValue(makeContext({ gpuPods: [pod] }));
  const v = render(app(<PodsPage />));
  expect(screen.getByText('Running')).toBeTruthy();
  context.mockReturnValue(
    makeContext({
      gpuPods: [
        { ...pod, status: { phase: 'Running', conditions: [{ type: 'Ready', status: 'False' }] } },
      ],
    })
  );
  v.rerender(app(<PodsPage />));
  expect(screen.getByText('Needs Attention')).toBeTruthy();
  expect(within(screen.getAllByRole('table')[1]).getByText('Not Ready')).toBeTruthy();
});
it('updates both counts when the percentage stays constant', () => {
  const node = makeNode();
  context.mockReturnValue(makeContext({ gpuNodes: [node], gpuPods: [makePod()] }));
  const v = render(app(<NodesPage />));
  expect(screen.getAllByText('1/12 (8%)')).toHaveLength(2);
  const r = { 'gpu.intel.com/i915': '24' };
  context.mockReturnValue(
    makeContext({
      gpuNodes: [{ ...node, status: { ...node.status, capacity: r, allocatable: r } }],
      gpuPods: [makePod('workload', { containers: [makeContainer('main', 'i915', '2')] })],
    })
  );
  v.rerender(app(<NodesPage />));
  expect(screen.getAllByText('2/24 (8%)')).toHaveLength(2);
});
it('replacing a pod with a same-name pod from another namespace updates the link', () => {
  const pod = makePod();
  context.mockReturnValue(makeContext({ gpuPods: [pod] }));
  const v = render(app(<PodsPage />));
  const next = { ...pod, metadata: { ...pod.metadata, namespace: 'new-ns', uid: 'newuid' } };
  context.mockReturnValue(makeContext({ gpuPods: [next] }));
  v.rerender(app(<PodsPage />));
  expect(screen.getByText('new-ns')).toBeTruthy();
  expect(screen.getByRole('link', { name: 'workload' })).toHaveAttribute(
    'href',
    '/pod/new-ns/workload'
  );
});
