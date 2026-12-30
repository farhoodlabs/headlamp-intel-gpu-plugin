# Intel GPU plugin for Headlamp

[![CI](https://github.com/farhoodlabs/headlamp-intel-gpu-plugin/actions/workflows/ci.yaml/badge.svg)](https://github.com/farhoodlabs/headlamp-intel-gpu-plugin/actions/workflows/ci.yaml)
[![Artifact Hub](https://img.shields.io/endpoint?url=https://artifacthub.io/badge/repository/headlamp-intel-gpu)](https://artifacthub.io/packages/headlamp/headlamp-intel-gpu/headlamp-intel-gpu)
[![License](https://img.shields.io/badge/License-Apache%202.0-blue.svg)](LICENSE)

See your cluster's Intel GPUs in [Headlamp](https://headlamp.dev/): which nodes have them, which pods
use them, how much is still free, and the state of the
[Intel GPU device plugin](https://intel.github.io/intel-device-plugins-for-kubernetes/). The plugin only
reads; it never changes anything in the cluster.

![GPU nodes with their GPUs, allocation and pods](docs/screenshots/nodes.png)

Screenshots use fictional workloads and node names. See the [release checks](docs/smoke-test.md)
for how to test a build and prepare public examples.

## What it shows

- **Overview** — device plugin health, GPU nodes, allocation, and running GPU workloads
- **Device Plugins** — configuration and status of each `GpuDevicePlugin`
- **GPU Nodes** — GPU type, number of physical GPUs, allocation and pods per node
- **GPU Pods** — every pod requesting an Intel GPU, with the reason when one is not running
- **Metrics** — power draw of discrete GPUs, averaged over the last 5 minutes
- **In Headlamp's own pages** — an Intel GPU section on Node and Pod pages, and an Intel GPU column in
  the Nodes table

"Allocation" is how many GPU slots pods have requested. The device plugin can let several containers
share a GPU, so one GPU can offer more than one slot. It does not say how busy a GPU is.

<details>
<summary>More screenshots</summary>

![GPU pods, with failing pods and their reasons first](docs/screenshots/pods.png)
![Power draw per GPU](docs/screenshots/metrics.png)

</details>

## Requirements

- Headlamp 0.33 or later
- The Intel GPU device plugin
- Optional: [Node Feature Discovery](https://kubernetes-sigs.github.io/node-feature-discovery/) with the
  Intel rules, to count physical GPUs and tell discrete from integrated ones
- Optional: Prometheus with node-exporter, for power draw

GPU slots include i915, xe and WSL dxg resources. Power readings support i915 and xe. Power readings with the xe driver have not been tested on real
hardware yet; [reports are welcome](https://github.com/farhoodlabs/headlamp-intel-gpu-plugin/issues).

## Installation

**Desktop app:** open **Plugin Catalog**, turn off **Only official plugins** in its settings, search for
**Intel GPU**, and install it.

**In a cluster:** add the plugin to the Headlamp Helm chart's plugin manager:

```yaml
pluginsManager:
  enabled: true
  configContent: |
    plugins:
      - name: intel-gpu
        source: https://artifacthub.io/packages/headlamp/headlamp-intel-gpu/headlamp-intel-gpu
```

## Permissions

The plugin uses the signed-in user's own permissions. Whatever a user may not list is reported as such;
the rest still works.

| Resource | API group | Verbs | Needed for |
|----------|-----------|-------|------------|
| `nodes` | core | get, list, watch | GPU nodes |
| `pods` | core | get, list | GPU pods and allocation |
| `gpudeviceplugins` | `deviceplugin.intel.com` | get, list, watch | Device plugin status |
| `services/proxy` | core | get | Metrics |

`services/proxy` is only needed for the Prometheus service in its own namespace:

```yaml
apiVersion: rbac.authorization.k8s.io/v1
kind: Role
metadata:
  name: prometheus-proxy
  namespace: monitoring
rules:
  - apiGroups: ['']
    resources: ['services/proxy']
    resourceNames: ['kube-prometheus-stack-prometheus:9090']
    verbs: ['get']
```

## Prometheus

The Metrics page names the service that answered. Failed optional queries leave the remaining
readings visible. Only explicit Kubernetes node labels can create Node links. If multiple scrape
jobs cover the same exporter, each cluster, instance and chip combination contributes once.

Settings are saved only when valid. Clear all three fields to restore automatic discovery.

The Metrics page tries these services in order:

1. `monitoring/kube-prometheus-stack-prometheus:9090`
2. `monitoring/prometheus-operated:9090`
3. `monitoring/prometheus:9090`

If yours is somewhere else, set its namespace and service name under **Settings → Plugins → intel-gpu**.
The port defaults to 9090. The configured service is tried first, then the list above.

## Troubleshooting

| Symptom | Likely cause |
|---------|--------------|
| No GPU nodes | The device plugin and Node Feature Discovery are both missing on the nodes. |
| "You do not have permission to list …" | The user lacks the permission in the table above. |
| "CRD is not installed" | The device plugin runs without the Intel operator. Everything except Device Plugins still works. |
| Number of GPUs missing or shown as slots only | Node Feature Discovery does not run with the Intel rules. |
| No power readings for integrated GPUs | Expected: their driver has no power sensor. |
| "No Prometheus service answered" | Set its location in the settings, and check the `services/proxy` permission. |

## Development

See [CONTRIBUTING.md](CONTRIBUTING.md). Design decisions are recorded in
[docs/architecture/adr](docs/architecture/adr/README.md).

## Support the project

[Farhood Labs sponsorship and ways to help](https://github.com/farhoodlabs/.github/blob/main/SPONSORSHIP.md)

## License

[Apache License 2.0](LICENSE)
