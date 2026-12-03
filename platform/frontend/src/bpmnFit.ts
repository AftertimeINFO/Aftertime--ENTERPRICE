/** 1.64.1: «fit-viewport» of a diagram in a hidden or zero-sized field divides by zero (bpmn-js: «Failed to execute
 * 'scale' on 'SVGMatrix': The provided float value is non-finite») - then nothing is fitted; the diagram is refitted
 * when its field is shown (the effect on ``shown``/``ready``). Returns whether it was fitted. */
export function fitViewport(canvas: any): boolean {
  const size = canvas?.getSize?.();
  if (!size || !(size.width > 0) || !(size.height > 0)) return false;
  try {
    canvas.zoom("fit-viewport");
    return true;
  } catch {
    return false;
  }
}
