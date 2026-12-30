import { K8s } from '@kinvolk/headlamp-plugin/lib';
import { INTEL_DEVICE_PLUGIN_API_GROUP, INTEL_DEVICE_PLUGIN_API_VERSION } from './k8s';

/** Headlamp resource class for the GpuDevicePlugin CRD, so it is listed and watched like any other. */
export class GpuDevicePluginResource extends K8s.cluster.KubeObject {
  static kind = 'GpuDevicePlugin';
  static apiName = 'gpudeviceplugins';
  static apiVersion = `${INTEL_DEVICE_PLUGIN_API_GROUP}/${INTEL_DEVICE_PLUGIN_API_VERSION}`;
  static isNamespaced = false;
}
