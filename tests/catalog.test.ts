import test from 'node:test';
import assert from 'node:assert/strict';
import {
  addCustomSite,
  BUILTIN_LINUXDO_SITES,
  DEFAULT_SITE_PREFERENCES,
  filterSiteCatalog,
  moveSiteOrder,
  removeCustomSite,
  resetSitePreferences,
  resolveSiteCatalog,
  sanitizeSiteUrl,
  toggleSiteHidden,
  toggleSitePin,
  updateSiteItem,
} from '../shared/sites/catalog';

test('sanitizeSiteUrl allows safe URLs and rejects script/data schemes', () => {
  assert.equal(sanitizeSiteUrl('https://credit.linux.do/home'), 'https://credit.linux.do/home');
  assert.equal(sanitizeSiteUrl('cdk.linux.do'), 'https://cdk.linux.do/');
  assert.equal(sanitizeSiteUrl('/apps'), '/apps');
  assert.equal(sanitizeSiteUrl('mailto:admin@linux.do'), 'mailto:admin@linux.do');

  assert.equal(sanitizeSiteUrl('javascript:alert(1)'), null);
  assert.equal(sanitizeSiteUrl('JAVASCRIPT:void(0)'), null);
  assert.equal(sanitizeSiteUrl('data:text/html,<script>alert(1)</script>'), null);
  assert.equal(sanitizeSiteUrl('vbscript:msgbox(1)'), null);
  assert.equal(sanitizeSiteUrl('   '), null);
});

test('built-in catalog includes official LINUX DO subsystems and metaverse sites', () => {
  const ids = new Set(BUILTIN_LINUXDO_SITES.map((s) => s.id));
  for (const required of ['connect', 'credit', 'webmail', 'lottery', 'status', 'idc', 'nav', 'wiki', 'cdk', 'rate', 'check', 'hub', 'apps', 'leaderboard', 'badges']) {
    assert.ok(ids.has(required), `missing official site: ${required}`);
  }
});

test('custom site CRUD, overrides, pin, hide, order, and reset behave purely', () => {
  let prefs = resetSitePreferences();
  const bad = addCustomSite(prefs, { name: 'Bad', url: 'javascript:alert(1)' });
  assert.ok('error' in bad);

  const added = addCustomSite(prefs, { name: '我的站', url: 'example.com/tool', icon: '⚡', pinned: true });
  assert.ok('next' in added);
  prefs = added.next;
  assert.equal(prefs.customSites.length, 1);
  assert.equal(prefs.customSites[0].url, 'https://example.com/tool');
  assert.ok(prefs.pinnedSiteIds.includes(added.entry.id));

  const edited = updateSiteItem(prefs, added.entry.id, { name: '改名站', url: 'https://example.org/v2' });
  assert.ok('next' in edited);
  prefs = edited.next;
  assert.equal(prefs.customSites[0].name, '改名站');

  prefs = toggleSitePin(prefs, added.entry.id);
  assert.ok(!prefs.pinnedSiteIds.includes(added.entry.id));

  prefs = toggleSiteHidden(prefs, 'connect');
  assert.ok(prefs.hiddenSiteIds.includes('connect'));

  const catalog = resolveSiteCatalog(prefs);
  const allIds = catalog.map((s) => s.id);
  prefs = moveSiteOrder(prefs, allIds, allIds[1], -1);
  assert.equal(prefs.siteOrder[0], allIds[1]);

  const searched = filterSiteCatalog(catalog, 'cdk');
  assert.ok(searched.some((s) => s.id === 'cdk'));

  prefs = removeCustomSite(prefs, added.entry.id);
  assert.equal(prefs.customSites.length, 0);

  const restored = resetSitePreferences();
  assert.deepEqual(restored.pinnedSiteIds, DEFAULT_SITE_PREFERENCES.pinnedSiteIds);
});
