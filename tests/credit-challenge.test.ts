import test from 'node:test';
import assert from 'node:assert/strict';
import { isActiveCreditChallenge } from '../shared/services/credit-session';

test('isActiveCreditChallenge ignores passive Cloudflare scripts on a logged-in page', () => {
  const app =
    '<!DOCTYPE html><html><head><title>LINUX DO Credit</title>' +
    '<script src="/cdn-cgi/challenge-platform/scripts/jsd/main.js"></script></head>' +
    '<body><div id="app"></div></body></html>';
  assert.equal(isActiveCreditChallenge(app), false);
  assert.equal(isActiveCreditChallenge('{"data":{"username":"neo"}}'), false);
  assert.equal(isActiveCreditChallenge(''), false);
});

test('isActiveCreditChallenge matches a real interstitial and cf-mitigated', () => {
  assert.equal(
    isActiveCreditChallenge('<html><title>Just a moment...</title><div id="challenge-running"></div></html>'),
    true
  );
  assert.equal(
    isActiveCreditChallenge('<html><title>请稍候…</title></html>'),
    true
  );
  assert.equal(isActiveCreditChallenge('<html><title>LINUX DO Credit</title></html>', 'cf-mitigated: challenge'), true);
});
