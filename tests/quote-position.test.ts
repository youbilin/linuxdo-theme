import test from 'node:test';
import assert from 'node:assert/strict';
import { computeQuotePopoverPosition, type RectLike } from '../shared/utils/quote-position';

function rect(left: number, top: number, width: number, height: number): RectLike {
  return { left, top, width, height, right: left + width, bottom: top + height };
}

test('computeQuotePopoverPosition anchors directly above single-line selection inside right-docked sheet', () => {
  // 1920x1080 desktop, 980px sheet docked on the right (x: 928..1908, scroll y: 66..960)
  const container = rect(928, 66, 980, 894);
  const selection = rect(1100, 400, 240, 22);

  const pos = computeQuotePopoverPosition({
    clientRects: [selection],
    boundingRect: selection,
    containerBounds: container,
    viewportWidth: 1920,
    viewportHeight: 1080,
  });

  assert.ok(pos);
  assert.equal(pos.placement, 'above');
  assert.equal(pos.left, 1220); // exact horizontal center of selection (1100 + 240/2)
  assert.equal(pos.top, 400 - 32 - 10);
});

test('computeQuotePopoverPosition flips below selection when near sticky sheet header', () => {
  const container = rect(928, 66, 980, 894);
  const selection = rect(1150, 74, 200, 20);

  const pos = computeQuotePopoverPosition({
    clientRects: [selection],
    boundingRect: selection,
    containerBounds: container,
    viewportWidth: 1920,
    viewportHeight: 1080,
  });

  assert.ok(pos);
  assert.equal(pos.placement, 'below');
  assert.equal(pos.top, 94 + 10);
  assert.equal(pos.left, 1250);
});

test('computeQuotePopoverPosition anchors to first visible line of a tall multi-line selection', () => {
  const container = rect(480, 70, 960, 800);
  // First two lines scrolled above the sticky header; third line is visible at y=160
  const lines = [
    rect(520, -40, 700, 24),
    rect(520, 20, 700, 24),
    rect(520, 160, 320, 24),
  ];
  const bounding = rect(520, -40, 700, 224);

  const pos = computeQuotePopoverPosition({
    clientRects: lines,
    boundingRect: bounding,
    containerBounds: container,
    viewportWidth: 1920,
    viewportHeight: 1080,
  });

  assert.ok(pos);
  assert.equal(pos.placement, 'above');
  assert.equal(pos.left, 680); // centered on the visible line (520 + 320/2)
  assert.equal(pos.top, 160 - 32 - 10);
});

test('computeQuotePopoverPosition clamps horizontally within container and viewport bounds', () => {
  const container = rect(928, 66, 980, 894);
  const nearRight = rect(1860, 300, 40, 20);

  const pos = computeQuotePopoverPosition({
    clientRects: [nearRight],
    boundingRect: nearRight,
    containerBounds: container,
    viewportWidth: 1920,
    viewportHeight: 1080,
    pillWidth: 120,
  });

  assert.ok(pos);
  // Pill right edge must stay within container right (1908 - 8 = 1900) => center <= 1840
  assert.ok(pos.left <= 1840);
  assert.ok(pos.left >= 996);
});

test('computeQuotePopoverPosition returns null when selection is completely scrolled out of container', () => {
  const container = rect(928, 66, 980, 894);
  const offscreen = rect(1100, 10, 200, 20);

  const pos = computeQuotePopoverPosition({
    clientRects: [offscreen],
    boundingRect: offscreen,
    containerBounds: container,
    viewportWidth: 1920,
    viewportHeight: 1080,
  });

  assert.equal(pos, null);
});
