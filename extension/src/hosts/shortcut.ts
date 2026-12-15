/* ==========================================================================
   Keyboard Shortcut Matcher for Host Fusion & Global Boss Key
   ========================================================================== */

export function isEditableTarget(target: EventTarget | null): boolean {
  if (!target || !(target instanceof Element)) return false;
  const tag = target.tagName.toLowerCase();
  if (tag === 'input' || tag === 'textarea' || tag === 'select') return true;
  return (target as HTMLElement).isContentEditable === true;
}

export function matchesShortcut(e: KeyboardEvent, spec: string): boolean {
  const raw = (spec || '').trim();
  if (!raw) return false;
  const parts = raw.split('+').map((p) => p.trim().toLowerCase()).filter(Boolean);
  if (parts.length === 0) return false;

  const keyPart = parts[parts.length - 1];
  const mods = new Set(parts.slice(0, -1));

  const needAlt = mods.has('alt') || mods.has('option');
  const needCtrl = mods.has('ctrl') || mods.has('control');
  const needShift = mods.has('shift');
  const needMeta = mods.has('meta') || mods.has('cmd') || mods.has('command');

  if (e.altKey !== needAlt) return false;
  if (e.ctrlKey !== needCtrl) return false;
  if (e.shiftKey !== needShift) return false;
  if (e.metaKey !== needMeta) return false;

  const evKey = (e.key || '').toLowerCase();
  const evCode = (e.code || '').toLowerCase();
  if (evKey === keyPart) return true;
  // Handle Alt+Key on macOS where `e.key` produces special glyphs (e.g. `µ` for Alt+M)
  if (keyPart.length === 1 && evCode === `key${keyPart}`) return true;
  if (keyPart === 'esc' && evKey === 'escape') return true;
  return false;
}
