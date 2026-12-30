import './index';
import { render } from '@testing-library/react';
import React from 'react';
import { describe, expect, it, vi } from 'vitest';
import { makeNode, makePod } from './test/fixtures';

const lib = vi.hoisted(() => ({
  registerDetailsViewSection: vi.fn(),
  registerPluginSettings: vi.fn(),
  registerResourceTableColumnsProcessor: vi.fn(),
  registerRoute: vi.fn(),
  registerSidebarEntry: vi.fn(),
  usePods: vi.fn(() => [[], null]),
  useNodes: vi.fn(() => [[], null]),
}));

vi.mock('@kinvolk/headlamp-plugin/lib', () => ({
  ...lib,
  useTranslation: undefined,
  ApiProxy: { request: vi.fn() },
  ConfigStore: class {
    get = () => ({});
  },
  K8s: {
    ResourceClasses: { Node: { useList: lib.useNodes }, Pod: { useList: lib.usePods } },
    cluster: { KubeObject: class {}, getAllowedNamespaces: vi.fn(() => []) },
    useSelectedClusters: () => ['main'],
  },
}));
vi.mock('@kinvolk/headlamp-plugin/lib/CommonComponents', () => import('./test/commonComponents'));

/** Renders what the plugin adds to a resource's page, like Headlamp does */
function renderSections(resource: unknown) {
  lib.usePods.mockClear();
  return render(
    <>
      {lib.registerDetailsViewSection.mock.calls.map(([section], i) => (
        <React.Fragment key={i}>{section({ resource })}</React.Fragment>
      ))}
    </>
  ).container;
}

describe('plugin registration', () => {
  it('registers a route for every sidebar entry, with a readable title', () => {
    const routes = lib.registerRoute.mock.calls.map(([route]) => route);
    for (const [entry] of lib.registerSidebarEntry.mock.calls) {
      expect(routes.map(route => route.path)).toContain(entry.url);
    }
    for (const route of routes) expect(route.name).toMatch(/^Intel GPU [A-Z]/);
    expect(lib.registerSidebarEntry.mock.calls[0][0].label).toBe('Intel GPU');
  });

  it('registers settings under the plugin name, with a Save button', () => {
    expect(lib.registerPluginSettings).toHaveBeenCalledWith(
      'intel-gpu',
      expect.any(Function),
      true
    );
  });

  it('adds its column to the Nodes table only', () => {
    const [processor] = lib.registerResourceTableColumnsProcessor.mock.calls[0];
    expect(processor({ id: 'headlamp-nodes', columns: ['name'] })).toHaveLength(2);
    expect(processor({ id: 'headlamp-pods', columns: ['name'] })).toEqual(['name']);
  });

  it('costs no requests on nodes and pods without an Intel GPU', () => {
    const node = { kind: 'Node', jsonData: { metadata: { name: 'cpu-only' } } };
    const pod = { kind: 'Pod', jsonData: makePod('web', { containers: [{ name: 'c' }] }) };
    for (const resource of [node, pod, { kind: 'Service' }, null]) {
      expect(renderSections(resource)).toBeEmptyDOMElement();
    }
    expect(lib.usePods).not.toHaveBeenCalled();
    expect(lib.useNodes).not.toHaveBeenCalled();
  });

  it('adds a section to GPU nodes and GPU pods', () => {
    expect(
      renderSections({ kind: 'Node', cluster: 'main', jsonData: makeNode() })
    ).toHaveTextContent('Intel GPU');
    expect(renderSections({ kind: 'Pod', jsonData: makePod() })).toHaveTextContent(
      'Intel GPU Resources'
    );
  });
});
