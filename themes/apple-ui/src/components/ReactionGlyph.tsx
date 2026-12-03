import { getThemeRuntime } from '@ld-shared/theme/runtime';
import { getReactionEmoji, getReactionLabel, isImageReaction } from '@ld-shared/utils/format';

interface ReactionGlyphProps {
  /** Reaction id (`heart`, `tieba_087`, …) or a raw emoji. */
  id: string;
  /** Edge length in px; custom emoji are square images. */
  size?: number;
  /** Render the human label instead of the glyph (tooltips, aria). */
  label?: boolean;
  class?: string;
}

/**
 * Discourse reactions are a mix of unicode glyphs and site-uploaded images.
 * `getReactionEmoji()` returns a URL for the latter, so a plain `<span>` would
 * print the URL. This component picks the right primitive once, for every
 * reaction surface in a theme.
 */
export function ReactionGlyph({ id, size = 15, label = false, class: className }: ReactionGlyphProps) {
  const prefix = getThemeRuntime().classPrefix;
  const emoji = getReactionEmoji(id);
  const text = label ? getReactionLabel(id) : emoji;

  if (!label && isImageReaction(emoji)) {
    return (
      <img
        class={`${prefix}-reaction-img${className ? ` ${className}` : ''}`}
        src={emoji}
        alt={getReactionLabel(id)}
        title={getReactionLabel(id)}
        width={size}
        height={size}
        loading="lazy"
        decoding="async"
        draggable={false}
      />
    );
  }

  return <span class={className}>{text}</span>;
}
