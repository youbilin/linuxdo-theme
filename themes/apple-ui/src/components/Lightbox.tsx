import { useEffect } from 'preact/hooks';
import { IconClose } from './Icons';

interface LightboxProps {
  images: string[];
  index: number;
  onChangeIndex: (idx: number) => void;
  onClose: () => void;
}

export function Lightbox({ images, index, onChangeIndex, onClose }: LightboxProps) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
      else if (e.key === 'ArrowLeft' && index > 0) onChangeIndex(index - 1);
      else if (e.key === 'ArrowRight' && index < images.length - 1) onChangeIndex(index + 1);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [index, images.length, onChangeIndex, onClose]);

  const src = images[index];
  if (!src) return null;

  return (
    <div class="ld-apple-lightbox" onClick={onClose} role="dialog" aria-modal="true" aria-label="图片预览">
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
      <div class="ld-apple-lightbox-stage">
        <img
          src={src}
          alt=""
          class="ld-apple-lightbox-img"
          onClick={(e) => {
            e.stopPropagation();
            onClose();
          }}
        />
      </div>
    </div>
  );
}
