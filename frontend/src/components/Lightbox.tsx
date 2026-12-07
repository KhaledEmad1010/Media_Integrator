import { useEffect, useRef } from 'react';
import type { MediaItem } from '../types';
import { ChevronLeftIcon, ChevronRightIcon, CloseIcon, ExternalIcon } from './Icons';

type Props = {
  images: MediaItem[];
  index: number | null; // null = closed
  onIndexChange: (index: number | null) => void;
};

// Full-screen image viewer for a post's photos: arrows / ← → keys to move,
// Escape or the backdrop to close. Shows the author's alt text as a caption.
export function Lightbox({ images, index, onIndexChange }: Props) {
  const ref = useRef<HTMLDialogElement>(null);
  const open = index !== null;
  const item = index !== null ? images[index] : undefined;
  const many = images.length > 1;

  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    if (open && !dialog.open) dialog.showModal();
    if (!open && dialog.open) dialog.close();
  }, [open]);

  const step = (delta: number) => {
    if (index === null) return;
    onIndexChange((index + delta + images.length) % images.length);
  };

  return (
    <dialog
      ref={ref}
      className="lightbox"
      aria-label="Image viewer"
      onCancel={(e) => {
        e.preventDefault();
        onIndexChange(null);
      }}
      onClick={(e) => {
        if (e.target === e.currentTarget) onIndexChange(null);
      }}
      onKeyDown={(e) => {
        if (e.key === 'ArrowRight' && many) step(1);
        if (e.key === 'ArrowLeft' && many) step(-1);
      }}
    >
      {item && (
        <figure className="lightbox-figure">
          <img src={item.url} alt={item.alt ?? ''} referrerPolicy="no-referrer" />
          <figcaption>
            <span>{item.alt || 'No description provided'}</span>
            <span className="lightbox-tools">
              {many && <span className="lightbox-count">{(index ?? 0) + 1} / {images.length}</span>}
              <a href={item.url} target="_blank" rel="noopener noreferrer">
                Open original <ExternalIcon size={14} />
              </a>
            </span>
          </figcaption>
        </figure>
      )}
      <button type="button" className="lightbox-btn lightbox-close" onClick={() => onIndexChange(null)} aria-label="Close image viewer">
        <CloseIcon />
      </button>
      {many && (
        <>
          <button type="button" className="lightbox-btn lightbox-prev" onClick={() => step(-1)} aria-label="Previous image">
            <ChevronLeftIcon />
          </button>
          <button type="button" className="lightbox-btn lightbox-next" onClick={() => step(1)} aria-label="Next image">
            <ChevronRightIcon />
          </button>
        </>
      )}
    </dialog>
  );
}
