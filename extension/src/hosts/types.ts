import type { HostFusionConfig, HostRelayTopic } from '../types';

export interface HostMountOptions {
  apiOrigin: string;
  hostFusion: HostFusionConfig;
  /** Sub-variant hint for multi-mode hosts (e.g. 'sheet' | 'doc' | 'desktop', 'feishu' | 'dingtalk'). */
  variant?: string;
  /** Optional target topic to open directly (e.g. from Read-Later list in extension panel). */
  initialTopic?: HostRelayTopic;
  onExit: () => void;
  onBossKey: () => void;
}

export interface LazyHostModule {
  mountHostApp: (container: HTMLElement, opts: HostMountOptions) => () => void;
}

export interface HostSiteAdapter {
  readonly id: string;
  /** Chunk file name under `extension/dist/hosts/` */
  readonly chunkPath: string;
  matches(loc: Location): boolean;
  /** Whether this specific adapter is enabled in user's HostFusionConfig. */
  isEnabled(cfg: HostFusionConfig): boolean;
  /** Optional sub-variant resolved from current URL (e.g. Tencent sheet vs doc). */
  resolveVariant?(loc: Location): string;
  /** Optional subtle native-styled entry trigger injected into the host nav/list. */
  syncNavTrigger(opts: {
    enabled: boolean;
    showNavTab: boolean;
    active: boolean;
    config: HostFusionConfig;
    onToggle: () => void;
  }): void;
  /** Hides the host's native main content without destroying it and returns a mount slot. */
  acquireSlot(): HTMLElement | null;
  /** Restores the host's native content in 0ms and removes the injected slot. */
  restoreSlot(): void;
}
