import { useCallback, useEffect, useRef, useState, type ClipboardEvent, type DragEvent } from "react";
import type { Row } from "../api";
import { useImageViewer } from "./imageViewer";

/** Agents plugin 0.10.0 (Aftertime 1.31.0): pictures of a message - pasted (Ctrl+V), dropped or attached, as in Claude. */
export type PastedImage = { key: string; name: string; media_type: string; data: string; size: number };

export const IMAGE_TYPES = ["image/png", "image/jpeg", "image/gif", "image/webp"];
export const MAX_IMAGES = 10;
/** The API takes up to 5 MB an image; Claude reads at most ~1568 px a side - bigger screenshots are shrunk first. */
const MAX_BYTES = 3_700_000;
const MAX_SIDE = 2000;

const readAsDataUrl = (blob: Blob) => new Promise<string>((resolve, reject) => {
  const reader = new FileReader();
  reader.onload = () => resolve(String(reader.result));
  reader.onerror = () => reject(reader.error || new Error("файл не прочитано"));
  reader.readAsDataURL(blob);
});

const bytesOf = (dataUrl: string) => Math.floor((dataUrl.length - dataUrl.indexOf(",") - 1) * 3 / 4);

/** A picture too big (bytes or sides) drawn smaller (PNG, else JPEG); a GIF is kept as it is (it may be animated). */
async function shrink(file: File, dataUrl: string): Promise<{ data: string; media_type: string }> {
  if (file.type === "image/gif") return { data: dataUrl, media_type: file.type };
  const image = await new Promise<HTMLImageElement>((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error("картинку не розпізнано"));
    img.src = dataUrl;
  });
  const side = Math.max(image.naturalWidth, image.naturalHeight);
  if (bytesOf(dataUrl) <= MAX_BYTES && side <= MAX_SIDE) return { data: dataUrl, media_type: file.type };
  const scale = Math.min(1, MAX_SIDE / side);
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(image.naturalWidth * scale));
  canvas.height = Math.max(1, Math.round(image.naturalHeight * scale));
  canvas.getContext("2d")?.drawImage(image, 0, 0, canvas.width, canvas.height);
  let data = canvas.toDataURL("image/png");
  if (bytesOf(data) <= MAX_BYTES) return { data, media_type: "image/png" };
  for (const quality of [0.9, 0.8, 0.65]) {
    data = canvas.toDataURL("image/jpeg", quality);
    if (bytesOf(data) <= MAX_BYTES) return { data, media_type: "image/jpeg" };
  }
  throw new Error("картинка завелика навіть після зменшення");
}

let counter = 0;
const stamp = () => { // local time of the person, as a screenshot of Windows is named
  const now = new Date(), two = (value: number) => String(value).padStart(2, "0");
  return `${now.getFullYear()}-${two(now.getMonth() + 1)}-${two(now.getDate())} ${two(now.getHours())}.${two(now.getMinutes())}.${two(now.getSeconds())}`;
};

/* 1.31.1: the message being written survives switching tabs (the field is unmounted then) - the text is kept per
 * session in localStorage (also over a reload), the pictures in the memory of the page (too big for localStorage). */
const DRAFT = "aftertime.agents.draft:";
const draftTexts = new Map<string, string>();
const draftImages = new Map<string, PastedImage[]>();

/** The text of an unsent message under ``key`` (``session:<id>``, ``new:<task>``); empty text forgets the draft. */
export function useDraftText(key?: string): [string, (value: string) => void] {
  const [text, setText] = useState(() => {
    if (!key) return "";
    try { const stored = window.localStorage.getItem(DRAFT + key); if (stored !== null) return stored; } catch { /* memory below */ }
    return draftTexts.get(key) || "";
  });
  const set = useCallback((value: string) => {
    setText(value);
    if (!key) return;
    if (value) draftTexts.set(key, value); else draftTexts.delete(key);
    try { if (value) window.localStorage.setItem(DRAFT + key, value); else window.localStorage.removeItem(DRAFT + key); } catch { /* memory is enough */ }
  }, [key]);
  return [text, set];
}

/** The pictures of the message being written: what to paste on the field and what to send with it. */
export function useImageAttach(onError: (message: string) => void, draftKey?: string) {
  const [images, setImages] = useState<PastedImage[]>(() => (draftKey && draftImages.get(draftKey)) || []);
  useEffect(() => {
    if (!draftKey) return;
    if (images.length) draftImages.set(draftKey, images); else draftImages.delete(draftKey);
  }, [draftKey, images]);
  const [dragging, setDragging] = useState(false);
  const picker = useRef<HTMLInputElement | null>(null);

  const add = useCallback(async (files: File[]) => {
    const pictures = files.filter((file) => file.type.startsWith("image/"));
    if (!pictures.length) return false;
    for (const file of pictures) {
      if (!IMAGE_TYPES.includes(file.type)) { onError(`«${file.name || file.type}»: агент приймає PNG, JPEG, GIF, WebP`); continue; }
      try {
        const { data, media_type } = await shrink(file, await readAsDataUrl(file));
        const ext = media_type.split("/")[1].replace("jpeg", "jpg");
        // a screenshot from the clipboard is called «image.png» by the browser - a name with the time is clearer
        const name = !file.name || /^image\.\w+$/i.test(file.name) ? `Знімок ${stamp()}.${ext}` : file.name.replace(/\.\w+$/, `.${ext}`);
        setImages((all) => all.length >= MAX_IMAGES ? (onError(`Не більше ${MAX_IMAGES} картинок в одному повідомленні`), all)
          : [...all, { key: `img-${++counter}`, name, media_type, data, size: bytesOf(data) }]);
      } catch (error) {
        onError(`«${file.name || "картинка"}»: ${String((error as Error).message || error)}`);
      }
    }
    return true;
  }, [onError]);

  /** Ctrl+V of a screenshot or a copied image; text is pasted as usual. */
  const onPaste = useCallback((event: ClipboardEvent) => {
    const files = Array.from(event.clipboardData?.items || []).filter((item) => item.kind === "file").map((item) => item.getAsFile()).filter(Boolean) as File[];
    if (files.some((file) => file.type.startsWith("image/"))) {
      // the text of the same clipboard (e.g. the name of a copied file) is not pasted next to the picture
      event.preventDefault();
      void add(files);
    }
  }, [add]);

  const drop = {
    onDragOver: (event: DragEvent) => { if (Array.from(event.dataTransfer.types).includes("Files")) { event.preventDefault(); setDragging(true); } },
    onDragLeave: (event: DragEvent) => { if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setDragging(false); },
    onDrop: (event: DragEvent) => {
      setDragging(false);
      const files = Array.from(event.dataTransfer.files || []);
      if (files.some((file) => file.type.startsWith("image/"))) { event.preventDefault(); void add(files); }
    },
  };

  const remove = (key: string) => setImages((all) => all.filter((item) => item.key !== key));
  const clear = () => setImages([]);
  /** 1.46.0: pictures of a message taken back from the queue (base64 of the API) - into the field again. */
  const put = (items: { name: string; media_type: string; data: string }[]) => setImages((all) => [...all, ...items.map((item) => {
    const data = item.data.startsWith("data:") ? item.data : `data:${item.media_type};base64,${item.data}`;
    return { key: `img-${++counter}`, name: item.name, media_type: item.media_type, data, size: bytesOf(data) };
  })].slice(0, MAX_IMAGES));
  /** The body of the request: ``images`` of POST /sessions, /messages, /fork. */
  const payload = () => images.map(({ name, media_type, data }) => ({ name, media_type, data }));
  const pickerInput = <input ref={picker} type="file" accept={IMAGE_TYPES.join(",")} multiple hidden
    onChange={(event) => { void add(Array.from(event.target.files || [])); event.target.value = ""; }} />;
  return { images, dragging, onPaste, drop, remove, clear, put, payload, pick: () => picker.current?.click(), pickerInput };
}

const kb = (size: number) => size >= 1024 * 1024 ? `${(size / 1024 / 1024).toFixed(1)} МБ` : `${Math.max(1, Math.round(size / 1024))} КБ`;

/** The pictures waiting to be sent, above the field: a preview, the name and size, «×» removes. */
export function PendingImages({ images, onRemove }: { images: PastedImage[]; onRemove: (key: string) => void }) {
  if (!images.length) return null;
  return <ul className="agent-images pending" aria-label="Картинки до повідомлення">
    {images.map((item) => <li key={item.key} title={`${item.name} · ${kb(item.size)}`}>
      <img src={item.data} alt={item.name} />
      <button type="button" className="agent-image-remove" aria-label={`Прибрати «${item.name}»`} title="Прибрати" onClick={() => onRemove(item.key)}>×</button>
    </li>)}
  </ul>;
}

/** The pictures of a sent message in the conversation; a click opens the picture whole in a new tab. */
export function MessageImages({ sessionId, images }: { sessionId?: string; images?: Row[] }) {
  const base = `${import.meta.env.VITE_API_URL || "/api/v1"}/plugins/agents/sessions/${encodeURIComponent(sessionId || "")}/images/`;
  // 1.80.0: a picture opens in a window on this page (Ctrl/middle click - a new tab, as before)
  const { onClick, viewer } = useImageViewer((images || []).map((item) => ({ src: base + item.id, name: String(item.name || ""), note: kb(Number(item.size) || 0) })));
  if (!sessionId || !images?.length) return null;
  return <>{viewer}<ul className="agent-images sent" aria-label="Картинки повідомлення">
    {images.map((item, index) => <li key={item.id}>
      <a href={base + item.id} target="_blank" rel="noreferrer" onClick={onClick(index)} title={`${item.name} · ${kb(Number(item.size) || 0)} - відкрити`}>
        <img src={base + item.id} alt={String(item.name || "картинка")} loading="lazy" />
      </a>
    </li>)}
  </ul></>;
}
