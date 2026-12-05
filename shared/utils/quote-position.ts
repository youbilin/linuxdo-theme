export interface RectLike {
  top: number;
  bottom: number;
  left: number;
  right: number;
  width: number;
  height: number;
}

export interface QuotePositionInput {
  /** Client rects from `range.getClientRects()` (preferred for multi-line selections). */
  clientRects: readonly RectLike[];
  /** Fallback bounding rect from `range.getBoundingClientRect()`. */
  boundingRect: RectLike;
  /** Visible scroll viewport / reading canvas bounds (clamps against sticky headers & bottom bars). */
  containerBounds?: RectLike | null;
  viewportWidth: number;
  viewportHeight: number;
  pillWidth?: number;
  pillHeight?: number;
  gap?: number;
  margin?: number;
}

export interface QuotePopoverPosition {
  top: number;
  left: number;
  placement: 'above' | 'below';
}

function isNonEmptyRect(r: RectLike): boolean {
  return r.width > 0 || r.height > 0;
}

/**
 * Computes viewport-relative fixed coordinates (`top`, `left` center-X) for the
 * floating "引用回复" pill from a DOM Range's client rects.
 *
 * Key guarantees:
 * - Multi-line selections anchor to the first line actually visible inside the
 *   reading canvas (not a giant bounding box whose top scrolled off-screen).
 * - Automatically flips below the selection when the text sits right under a
 *   sticky header so the pill is never obscured or pushed away from the text.
 * - Clamps horizontally and vertically within the visible viewport & container
 *   bounds so the button can never float off-screen.
 */
export function computeQuotePopoverPosition(
  input: QuotePositionInput
): QuotePopoverPosition | null {
  const {
    clientRects,
    boundingRect,
    containerBounds,
    viewportWidth,
    viewportHeight,
    pillWidth = 120,
    pillHeight = 32,
    gap = 10,
    margin = 12,
  } = input;

  if (viewportWidth <= 0 || viewportHeight <= 0) return null;

  const visTop = Math.max(margin, containerBounds ? containerBounds.top + 4 : margin);
  const visBottom = Math.min(
    viewportHeight - margin,
    containerBounds ? containerBounds.bottom - 4 : viewportHeight - margin
  );
  const visLeft = Math.max(margin, containerBounds ? containerBounds.left + 8 : margin);
  const visRight = Math.min(
    viewportWidth - margin,
    containerBounds ? containerBounds.right - 8 : viewportWidth - margin
  );

  if (visBottom <= visTop || visRight <= visLeft) return null;

  const nonEmpty = clientRects.filter(isNonEmptyRect);
  const candidates = nonEmpty.length > 0 ? nonEmpty : isNonEmptyRect(boundingRect) ? [boundingRect] : [];
  if (candidates.length === 0) return null;

  // Keep only rects intersecting the visible reading area.
  const visible = candidates.filter(
    (r) => r.bottom > visTop && r.top < visBottom && r.right > visLeft && r.left < visRight
  );
  if (visible.length === 0) return null;

  // Anchor to the first visible line of the selection; if the user selected
  // downward and the top line is clipped above the viewport, the first visible
  // line is still right at the top of the user's current view.
  const anchor = visible[0];

  const halfW = pillWidth / 2;
  const minCenterX = Math.min(viewportWidth / 2, visLeft + halfW);
  const maxCenterX = Math.max(viewportWidth / 2, visRight - halfW);

  const clampedAnchorLeft = Math.max(visLeft, anchor.left);
  const clampedAnchorRight = Math.min(visRight, anchor.right);
  const rawCenterX =
    clampedAnchorRight > clampedAnchorLeft
      ? (clampedAnchorLeft + clampedAnchorRight) / 2
      : anchor.left + anchor.width / 2;

  const left = Math.round(Math.max(minCenterX, Math.min(maxCenterX, rawCenterX)));

  const aboveTop = anchor.top - pillHeight - gap;
  const belowTop = anchor.bottom + gap;

  let top: number;
  let placement: 'above' | 'below';

  if (aboveTop >= visTop) {
    top = aboveTop;
    placement = 'above';
  } else if (belowTop + pillHeight <= visBottom) {
    top = belowTop;
    placement = 'below';
  } else {
    // Neither above nor below fits completely inside container bounds (e.g. a
    // single tall element filling the viewport): clamp cleanly inside visible bounds.
    placement = 'above';
    top = Math.max(visTop, Math.min(visBottom - pillHeight, aboveTop));
  }

  return {
    top: Math.round(Math.max(margin, Math.min(viewportHeight - pillHeight - margin, top))),
    left,
    placement,
  };
}
