import { createContext, useContext } from 'react';

// Mount one independent page per cluster. Unwrapped resources never cross this boundary.
export const GpuCluster = createContext<string | undefined>(undefined);
export function useGpuCluster() {
  return useContext(GpuCluster);
}
