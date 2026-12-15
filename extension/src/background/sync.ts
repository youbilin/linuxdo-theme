/* ==========================================================================
   Opt-In Sharded Cloud Sync (`chrome.storage.sync`)
   - Default OFF; enabled explicitly by user.
   - Automatically splits JSON payloads into <= 5.5 KB chunks to stay strictly
     within Chrome's 8 KB/item and 100 KB total sync storage limits.
   - Syncs only activeTheme, hostFusion & settings (including user lists);
     reading history, read-map & cross-site relay state remain strictly local.
   ========================================================================== */

import type { ExtensionConfig, HostFusionConfig, SyncStatus } from '../types';
import type { LdSettings } from '../../../shared/types/discourse';

const SYNC_META_LOCAL_KEY = 'ld_ext_sync_meta_v1';
const CLOUD_META_KEY = 'ld_sync_meta_v1';
const CLOUD_CHUNK_PREFIX = 'ld_sync_c_';
const MAX_CHUNK_CHARS = 5200; // Safe margin below 8192 bytes even for CJK UTF-8
const MAX_CHUNKS = 12;

export interface CloudMeta {
  chunks: number;
  revision: number;
  updatedAt: number;
}

export interface CloudPayload {
  activeTheme: string;
  settings: Partial<LdSettings>;
  hostFusion: Partial<HostFusionConfig>;
  revision: number;
}

export async function readSyncStatus(): Promise<SyncStatus> {
  try {
    const data = await chrome.storage.local.get(SYNC_META_LOCAL_KEY);
    const raw = data?.[SYNC_META_LOCAL_KEY] as Partial<SyncStatus> | undefined;
    return {
      enabled: Boolean(raw?.enabled),
      lastSyncedAt: typeof raw?.lastSyncedAt === 'number' ? raw.lastSyncedAt : null,
      lastError: typeof raw?.lastError === 'string' ? raw.lastError : null,
    };
  } catch {
    return { enabled: false, lastSyncedAt: null, lastError: null };
  }
}

export async function writeSyncStatus(next: SyncStatus): Promise<SyncStatus> {
  await chrome.storage.local.set({ [SYNC_META_LOCAL_KEY]: next });
  return next;
}

export async function pushConfigToCloud(config: ExtensionConfig): Promise<SyncStatus> {
  const prev = await readSyncStatus();
  if (!chrome.storage?.sync) {
    return writeSyncStatus({
      ...prev,
      lastError: '当前浏览器环境不支持 chrome.storage.sync',
    });
  }

  try {
    const payload: CloudPayload = {
      activeTheme: config.activeTheme,
      settings: config.settings,
      hostFusion: config.hostFusion,
      revision: config.revision,
    };
    const serialized = JSON.stringify(payload);
    // Split conservatively by UTF-8 byte length <= 6000 bytes
    const chunks: string[] = [];
    let cursor = 0;
    while (cursor < serialized.length) {
      let end = Math.min(serialized.length, cursor + MAX_CHUNK_CHARS);
      let piece = serialized.slice(cursor, end);
      while (new TextEncoder().encode(piece).length > 6200 && end > cursor + 256) {
        end = Math.floor((cursor + end) / 2);
        piece = serialized.slice(cursor, end);
      }
      chunks.push(piece);
      cursor = end;
      if (chunks.length > MAX_CHUNKS) {
        throw new Error('配置体积超过云同步安全上限（请精简备注或屏蔽列表）');
      }
    }

    const writeMap: Record<string, unknown> = {
      [CLOUD_META_KEY]: {
        chunks: chunks.length,
        revision: config.revision,
        updatedAt: Date.now(),
      } satisfies CloudMeta,
    };
    chunks.forEach((chunk, i) => {
      writeMap[`${CLOUD_CHUNK_PREFIX}${i}`] = chunk;
    });

    await chrome.storage.sync.set(writeMap);

    // Clean up any stale trailing chunks from a previous larger payload
    const removeKeys: string[] = [];
    for (let i = chunks.length; i < MAX_CHUNKS; i++) {
      removeKeys.push(`${CLOUD_CHUNK_PREFIX}${i}`);
    }
    if (removeKeys.length > 0) {
      await chrome.storage.sync.remove(removeKeys).catch(() => {});
    }

    return writeSyncStatus({
      enabled: prev.enabled,
      lastSyncedAt: Date.now(),
      lastError: null,
    });
  } catch (err) {
    return writeSyncStatus({
      ...prev,
      lastError: err instanceof Error ? err.message : String(err),
    });
  }
}

export async function pullConfigFromCloud(): Promise<{
  payload: CloudPayload | null;
  meta: CloudMeta | null;
  error?: string;
}> {
  if (!chrome.storage?.sync) {
    return { payload: null, meta: null, error: '当前浏览器不支持 chrome.storage.sync' };
  }
  try {
    const metaData = await chrome.storage.sync.get(CLOUD_META_KEY);
    const meta = metaData?.[CLOUD_META_KEY] as CloudMeta | undefined;
    if (!meta || typeof meta.chunks !== 'number' || meta.chunks <= 0 || meta.chunks > MAX_CHUNKS) {
      return { payload: null, meta: null, error: '云端尚无同步备份' };
    }
    const keys: string[] = [];
    for (let i = 0; i < meta.chunks; i++) keys.push(`${CLOUD_CHUNK_PREFIX}${i}`);
    const chunkData = await chrome.storage.sync.get(keys);
    let raw = '';
    for (const k of keys) {
      const part = chunkData?.[k];
      if (typeof part !== 'string') {
        return { payload: null, meta, error: '云端分片不完整，请重新上传' };
      }
      raw += part;
    }
    const parsed = JSON.parse(raw) as CloudPayload;
    if (!parsed || typeof parsed !== 'object' || !parsed.settings) {
      return { payload: null, meta, error: '云端配置格式无效' };
    }
    return { payload: parsed, meta };
  } catch (err) {
    return {
      payload: null,
      meta: null,
      error: err instanceof Error ? err.message : String(err),
    };
  }
}
