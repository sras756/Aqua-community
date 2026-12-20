import React, { useEffect } from 'react';
import { ChevronLeft, ChevronRight, X } from 'lucide-react';
import { useAnimatedPresence } from './Transition';

interface ImageLightboxProps {
  images: string[];
  activeIndex: number | null;
  altPrefix: string;
  onClose: () => void;
  onChangeIndex: (index: number) => void;
}

export function ImageLightbox({
  images,
  activeIndex,
  altPrefix,
  onClose,
  onChangeIndex,
}: ImageLightboxProps) {
  const open = activeIndex !== null && images.length > 0 && activeIndex >= 0 && activeIndex < images.length;
  const { mounted, visible } = useAnimatedPresence(open, 180);

  useEffect(() => {
    if (!open || activeIndex === null) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      } else if (e.key === 'ArrowRight' && images.length > 1) {
        e.preventDefault();
        onChangeIndex((activeIndex + 1) % images.length);
      } else if (e.key === 'ArrowLeft' && images.length > 1) {
        e.preventDefault();
        onChangeIndex((activeIndex - 1 + images.length) % images.length);
      }
    };

    window.addEventListener('keydown', onKey);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', onKey);
    };
  }, [open, activeIndex, images.length, onClose, onChangeIndex]);

  if (!mounted || activeIndex === null || !images[activeIndex]) return null;

  const src = images[activeIndex];
  const hasMultiple = images.length > 1;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Image viewer"
      onClick={onClose}
      className={`fixed inset-0 z-50 flex items-center justify-center p-4 backdrop-blur-sm transition-opacity duration-150 ${
        visible ? 'bg-slate-950/88 opacity-100' : 'bg-slate-950/0 opacity-0 pointer-events-none'
      }`}
    >
      <div className="pointer-events-auto absolute right-4 top-4 flex items-center gap-3">
        {hasMultiple && (
          <span className="font-mono text-xs font-medium tabular-nums text-slate-200">
            {activeIndex + 1} / {images.length}
          </span>
        )}
        <button
          type="button"
          onClick={onClose}
          aria-label="Close image viewer"
          className="flex h-10 w-10 items-center justify-center rounded-full bg-white/10 text-white transition-colors hover:bg-white/20"
        >
          <X className="h-5 w-5" />
        </button>
      </div>

      {hasMultiple && (
        <button
          type="button"
          aria-label="Previous image"
          onClick={(e) => {
            e.stopPropagation();
            onChangeIndex((activeIndex - 1 + images.length) % images.length);
          }}
          className="absolute left-3 top-1/2 flex h-11 w-11 -translate-y-1/2 items-center justify-center rounded-full bg-white/10 text-white transition-colors hover:bg-white/20 sm:left-5"
        >
          <ChevronLeft className="h-5 w-5" />
        </button>
      )}

      <img
        src={src}
        alt={`${altPrefix} image ${activeIndex + 1}`}
        referrerPolicy="no-referrer"
        onClick={(e) => e.stopPropagation()}
        className={`max-h-[88vh] max-w-[92vw] rounded-lg object-contain shadow-2xl transition-transform duration-200 ${
          visible ? 'scale-100' : 'scale-95'
        }`}
      />

      {hasMultiple && (
        <button
          type="button"
          aria-label="Next image"
          onClick={(e) => {
            e.stopPropagation();
            onChangeIndex((activeIndex + 1) % images.length);
          }}
          className="absolute right-3 top-1/2 flex h-11 w-11 -translate-y-1/2 items-center justify-center rounded-full bg-white/10 text-white transition-colors hover:bg-white/20 sm:right-5"
        >
          <ChevronRight className="h-5 w-5" />
        </button>
      )}
    </div>
  );
}
