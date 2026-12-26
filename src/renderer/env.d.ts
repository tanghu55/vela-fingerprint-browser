/// <reference types="vite/client" />
import type { VelaBridge } from '../shared/bridge';

declare global {
  interface Window { vela: VelaBridge; }
}
export {};
