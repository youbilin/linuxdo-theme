import { useState } from 'preact/hooks';
import type { LdSettings } from '../types/discourse';

export interface FabToolsProps {
  settings: LdSettings;
  hasActiveTopic: boolean;
  highestPostNumber?: number;
  onBackToTop: () => void;
  onJumpToFloor?: (floor: number) => void;
  onOpenSettings: () => void;
  onToggleNative: () => void;
}

export function FabTools({
  settings,
  hasActiveTopic,
  highestPostNumber = 0,
  onBackToTop,
  onJumpToFloor,
  onOpenSettings,
  onToggleNative,
}: FabToolsProps) {
  const [jumpOpen, setJumpOpen] = useState(false);
  const [floorInput, setFloorInput] = useState('');

  if (!settings.showFabTools) return null;

  const submitJump = () => {
    const n = Math.max(1, parseInt(floorInput, 10) || 0);
    if (n > 0 && onJumpToFloor) {
      onJumpToFloor(highestPostNumber > 0 ? Math.min(n, highestPostNumber) : n);
      setJumpOpen(false);
      setFloorInput('');
    }
  };

  return (
    <div
      data-ld-part="fab-tools"
      data-ld-fab-tools="1"
      data-position={settings.fabPosition === 'left' ? 'left' : 'right'}
    >
      {jumpOpen && hasActiveTopic && (
        <div data-ld-fab-jump="1">
          <input
            type="number"
            min={1}
            max={highestPostNumber || undefined}
            placeholder={highestPostNumber ? `1-${highestPostNumber}` : '楼层'}
            value={floorInput}
            onInput={(e) => setFloorInput((e.target as HTMLInputElement).value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') submitJump();
              if (e.key === 'Escape') setJumpOpen(false);
            }}
          />
          <button type="button" onClick={submitJump}>
            跳
          </button>
        </div>
      )}
      {hasActiveTopic && onJumpToFloor && (
        <button
          type="button"
          data-ld-fab-btn="1"
          title="跳转楼层"
          aria-label="跳转楼层"
          onClick={() => setJumpOpen((v) => !v)}
        >
          #
        </button>
      )}
      <button
        type="button"
        data-ld-fab-btn="1"
        title="返回顶部"
        aria-label="返回顶部"
        onClick={onBackToTop}
      >
        ↑
      </button>
      <button
        type="button"
        data-ld-fab-btn="1"
        title="切换原生界面"
        aria-label="切换原生界面"
        onClick={onToggleNative}
      >
        原
      </button>
      <button
        type="button"
        data-ld-fab-btn="1"
        title="设置 (S)"
        aria-label="打开设置"
        onClick={onOpenSettings}
      >
        ⚙
      </button>
    </div>
  );
}
