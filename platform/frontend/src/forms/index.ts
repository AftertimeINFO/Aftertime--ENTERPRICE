/**
 * Forms of 1C in Aftertime (1.107.0): the one renderer (FormCanvas) and the layouter of EDT (formLayout). The data is the
 * tree of the reader of the backend (app.forms). Exported to the external plugins through ``@aftertime/host``.
 */
import "./forms.css";

export { FormCanvas, type FormCanvasProps, type LeafPart } from "./FormCanvas";
export { CH, GAP, distribute, isRow, layoutWidths, makeShown, makeSizes, placeOf, titleOf, type FormNode, type Layout, type Size } from "./formLayout";
