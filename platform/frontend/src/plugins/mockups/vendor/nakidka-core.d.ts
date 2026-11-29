/** Nakidka core (md_design 0.16.5) built for Aftertime: see README.md in this folder. */
export interface ParsedForm {
  /** The text formatted by Nakidka (aligned columns, normalized markers). */
  text: string;
  /** The model of the form: the JSON the 1C processing «Накидка» reads (``{"Элемент": {...}, ...}``); null on error. */
  model: any;
  /** The same model as a JSON string. */
  json: string;
  error?: string;
}

/** Parses the text of a form; ``format`` - also return Nakidka's formatted text. */
export function parseForm(input: string, format?: boolean): ParsedForm;

export const NAKIDKA_VERSION: string;
