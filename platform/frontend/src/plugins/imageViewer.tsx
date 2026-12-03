import { type MouseEvent, type ReactNode, useEffect, useRef, useState } from "react";

/** 1.80.0 (вимога користувача 03.12): a picture opens in a window on the same page, not on a page of its own.
 * ``ImageViewer`` - the window (a modal ``<dialog>``): the picture fitted to the screen, «‹ ›» and the arrow keys go
 * through the pictures of the same message / list, Esc or a click beside the picture closes, a link opens it in a new tab
 * or downloads it. ``useImageViewer`` gives ``open(index)`` for a click on a preview: a plain click opens the window,
 * Ctrl/Shift/middle click keeps the link's own behaviour (a new tab). */

export type ViewerImage = { src: string; name?: string; note?: string };

export function useImageViewer(images: ViewerImage[]) {
  const [index, setIndex] = useState<number | null>(null);
  const onClick = (at: number) => (event: MouseEvent<HTMLAnchorElement>) => {
    if (event.button !== 0 || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    event.stopPropagation();
    setIndex(at);
  };
  const viewer = index === null ? null : <ImageViewer images={images} index={index} onIndex={setIndex} onClose={() => setIndex(null)} />;
  return { onClick, viewer };
}

export function ImageViewer({ images, index, onIndex, onClose }: {
  images: ViewerImage[]; index: number; onIndex: (index: number) => void; onClose: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const image = images[Math.max(0, Math.min(index, images.length - 1))];
  const many = images.length > 1;
  const go = (step: number) => onIndex((index + step + images.length) % images.length);
  useEffect(() => {
    const el = dialog.current;
    if (el && !el.open) el.showModal();
    return () => { if (el?.open) el.close(); };
  }, []);
  useEffect(() => {
    const key = (event: KeyboardEvent) => {
      if (!many) return;
      if (event.key === "ArrowRight") { event.preventDefault(); go(1); }
      if (event.key === "ArrowLeft") { event.preventDefault(); go(-1); }
    };
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  });
  if (!image) return null;
  const button = (label: string, title: string, action: () => void, extra = ""): ReactNode =>
    <button type="button" className={`image-viewer-btn ${extra}`} title={title} aria-label={title} onClick={(event) => { event.stopPropagation(); action(); }}>{label}</button>;
  return <dialog ref={dialog} className="image-viewer" aria-label={image.name || "Картинка"} onClose={onClose}
    onClick={(event) => { if (event.target === event.currentTarget || (event.target as HTMLElement).classList.contains("image-viewer-stage")) onClose(); }}>
    <header className="image-viewer-head">
      <span className="image-viewer-name" title={image.name}>{image.name || "Картинка"}{image.note ? <small> · {image.note}</small> : null}{many ? <small> · {index + 1} з {images.length}</small> : null}</span>
      <a className="image-viewer-btn" href={image.src} target="_blank" rel="noreferrer" title="Відкрити в новій вкладці" aria-label="Відкрити в новій вкладці">↗</a>
      <a className="image-viewer-btn" href={image.src} download={image.name || true} title="Завантажити" aria-label="Завантажити">⭳</a>
      {button("✕", "Закрити (Esc)", onClose)}
    </header>
    <div className="image-viewer-stage">
      {many && button("‹", "Попередня (←)", () => go(-1), "prev")}
      <img src={image.src} alt={image.name || "картинка"} />
      {many && button("›", "Наступна (→)", () => go(1), "next")}
    </div>
  </dialog>;
}
