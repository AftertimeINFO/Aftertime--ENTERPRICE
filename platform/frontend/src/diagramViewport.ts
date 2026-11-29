/**
 * The view onto a diagram larger than its window, the way diagram editors (draw.io, Figma, Miro) work:
 * the canvas is moved by dragging the background or by the wheel, Ctrl/⌘ + wheel zooms at the pointer, "fit" shows it whole.
 * A view is the scale and where the diagram's top-left corner is in the window.
 */
export type View = { scale: number; x: number; y: number };
export type Size = { width: number; height: number };

export const MIN_SCALE = 0.1;
export const MAX_SCALE = 3;
const MARGIN = 24;

export function clampScale(scale: number): number {
  return Math.min(MAX_SCALE, Math.max(MIN_SCALE, scale));
}

/** The whole diagram in the window, centred; never larger than 100%. */
export function fit(content: Size, window: Size): View {
  const scale = clampScale(Math.min((window.width - MARGIN * 2) / content.width, (window.height - MARGIN * 2) / content.height, 1));
  return { scale, x: (window.width - content.width * scale) / 2, y: Math.max(MARGIN, (window.height - content.height * scale) / 2) };
}

/** The diagram as wide as the window, from its top. */
export function fitWidth(content: Size, window: Size): View {
  const scale = clampScale(Math.min((window.width - MARGIN * 2) / content.width, 1.5));
  return { scale, x: (window.width - content.width * scale) / 2, y: MARGIN };
}

/** Zoom keeping the point under the pointer (window coordinates) where it is. */
export function zoomAt(view: View, factor: number, point: { x: number; y: number }): View {
  const scale = clampScale(view.scale * factor);
  const ratio = scale / view.scale;
  return { scale, x: point.x - (point.x - view.x) * ratio, y: point.y - (point.y - view.y) * ratio };
}

/** Keep at least a part of the diagram in the window, so it cannot be dragged away and lost. */
export function keepVisible(view: View, content: Size, window: Size, part = 80): View {
  const width = content.width * view.scale, height = content.height * view.scale;
  return {
    ...view,
    x: Math.min(window.width - part, Math.max(part - width, view.x)),
    y: Math.min(window.height - part, Math.max(part - height, view.y)),
  };
}

/** The part of the diagram the window shows, in diagram coordinates (for the minimap frame). */
export function visibleArea(view: View, window: Size): { x: number; y: number; width: number; height: number } {
  return { x: -view.x / view.scale, y: -view.y / view.scale, width: window.width / view.scale, height: window.height / view.scale };
}

/** Centre the window on a point of the diagram (a click on the minimap). */
export function centreOn(view: View, point: { x: number; y: number }, window: Size): View {
  return { ...view, x: window.width / 2 - point.x * view.scale, y: window.height / 2 - point.y * view.scale };
}
