# Security Policy

## Supported versions

Only the latest release gets fixes.

## What the plugin can do

The plugin only reads. It lists nodes, pods and GpuDevicePlugins, and queries Prometheus through the
API server's service proxy. Every request goes through Headlamp with the signed-in user's own
permissions, and the plugin stores nothing except the Prometheus location from its settings, in the
browser.

## Reporting a vulnerability

Please [report it privately](https://github.com/farhoodlabs/headlamp-intel-gpu-plugin/security/advisories/new)
rather than opening a public issue.
