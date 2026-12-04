import test from 'node:test';
import assert from 'node:assert/strict';
import {
  configureStorageNamespace,
  exportThemeConfigJson,
  importThemeConfigJson,
  loadDraft,
  loadSettings,
  saveDraft,
  saveSettings,
} from '../shared/services/storage';

// Lightweight localStorage mock for Node test environment
const store = new Map<string, string>();
(globalThis as unknown as { localStorage: Storage }).localStorage = {
  getItem: (k: string) => store.get(k) ?? null,
  setItem: (k: string, v: string) => {
    store.set(k, String(v));
  },
  removeItem: (k: string) => {
    store.delete(k);
  },
  clear: () => store.clear(),
  key: (i: number) => [...store.keys()][i] ?? null,
  get length() {
    return store.size;
  },
};

test('exportThemeConfigJson and importThemeConfigJson round-trip user preferences and custom sites', () => {
  configureStorageNamespace('ld_test_backup');
  const current = loadSettings();
  saveSettings({
    ...current,
    density: 'compact',
    accentPreset: 'emerald',
    motionProfile: 'snappy',
    blockedUsersLocal: ['noisy_bot'],
    siteLinks: {
      ...current.siteLinks,
      customSites: [
        {
          id: 'custom-1',
          name: 'My Tool',
          url: 'https://example.com/tool',
          group: 'custom',
          openInNewTab: true,
          builtin: false,
        },
      ],
    },
  });

  const backup = exportThemeConfigJson();
  const parsed = JSON.parse(backup);
  assert.equal(parsed.schema, 'linuxdo-theme-backup');
  assert.equal(parsed.settings.density, 'compact');

  // Switch namespace and import backup into fresh store
  configureStorageNamespace('ld_test_restore');
  const imported = importThemeConfigJson(backup);
  assert.equal(imported.ok, true);
  if (imported.ok) {
    assert.equal(imported.settings.density, 'compact');
    assert.equal(imported.settings.accentPreset, 'emerald');
    assert.equal(imported.settings.motionProfile, 'snappy');
    assert.deepEqual(imported.settings.blockedUsersLocal, ['noisy_bot']);
    assert.equal(imported.settings.siteLinks.customSites[0]?.url, 'https://example.com/tool');
  }

  // Invalid payloads rejected cleanly
  assert.equal(importThemeConfigJson('not-json').ok, false);
  assert.equal(importThemeConfigJson('{"foo":1}').ok, false);
});

test('draft storage stays bounded to prevent unbounded GM/localStorage growth', () => {
  configureStorageNamespace('ld_test_drafts');
  for (let i = 1; i <= 55; i += 1) {
    saveDraft(`reply:${i}`, `draft content ${i}`);
  }
  // Oldest drafts should be evicted (cap is 40) while recent drafts remain intact.
  assert.equal(loadDraft('reply:1'), '');
  assert.equal(loadDraft('reply:15'), '');
  assert.equal(loadDraft('reply:55'), 'draft content 55');
  assert.equal(loadDraft('reply:20'), 'draft content 20');
});
