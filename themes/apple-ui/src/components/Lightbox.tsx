import { useEffect } from 'preact/hooks';
import { useFocusTrap } from '@ld-shared/hooks/useFocusTrap';
import { IconClose } from './Icons';

interface LightboxProps {
  images: string[];
  index: number;
  onChangeIndex: (idx: number) => void;
  onClose: () => void;
}

export function Lightbox({ images, index, onChangeIndex, onClose }: LightboxProps) {
  const trapRef = useFocusTrap<HTMLDivElement>(true, { initialFocus: 'button[aria-label="关闭灯箱"]' });

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopImmediatePropagation();
        onClose();
      } else if (e.key === 'ArrowLeft' && index > 0) {
        e.preventDefault();
        onChangeIndex(index - 1);
      } else if (e.key === 'ArrowRight' && index < images.length - 1) {
        e.preventDefault();
        onChangeIndex(index + 1);
      }
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [index, images.length, onChangeIndex, onClose]);

  const src = images[index];
  if (!src) return null;

  return (
    <div
      ref={trapRef}
      class="ld-apple-lightbox"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label="图片预览"
    >
      <div class="ld-apple-lightbox-bar" onClick={(e) => e.stopPropagation()}>
        {images.length > 1 && (
          <span class="ld-apple-lightbox-pill ld-apple-num">
            {index + 1} / {images.length}
          </span>
        )}
        <a href={src} target="_blank" rel="noopener noreferrer" class="ld-apple-lightbox-pill">
          查看原图
        </a>
        <button type="button" class="ld-apple-lightbox-pill" onClick={onClose} aria-label="关闭灯箱">
          <IconClose size={15} />
        </button>
      </div>
      {images.length > 1 && index > 0 && (
        <button
          type="button"
          class="ld-apple-lightbox-nav is-prev"
          aria-label="上一张图片"
          onClick={(e) => {
            e.stopPropagation();
            onChangeIndex(index - 1);
          }}
        >
          ‹
        </button>
      )}
      {images.length > 1 && index < images.length - 1 && (
        <button
          type="button"
          class="ld-apple-lightbox-nav is-next"
          aria-label="下一张图片"
          onClick={(e) => {
            e.stopPropagation();
            onChangeIndex(index + 1);
          }}
        >
          ›
        </button>
      )}
      <div class="ld-apple-lightbox-stage">
        <img
          src={src}
          alt=""
          class="ld-apple-lightbox-img"
          decoding="async"
          onClick={(e) => {
            e.stopPropagation();
            onClose();
          }}
        />
      </div>
    </div>
  );
}
