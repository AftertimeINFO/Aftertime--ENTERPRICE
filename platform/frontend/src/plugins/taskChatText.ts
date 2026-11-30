/**
 * devportal 0.11.0 (Aftertime 1.42.0): the text of the chat of a task as in Bitrix24 - quotes of replies, mentions
 * of people (@ in the field) and the text of one's own message to change.
 *
 * A reply in Bitrix24 of this portal is a quote at the beginning of the message: a line of dashes, «Author [date]
 * #chat<chat>/<message>», the text quoted, a line of dashes, then the answer. A mention is [USER=<id>]Name[/USER].
 */

export type Quote = { author: string; date: string; chat: number; message: number; text: string };
export type Segment = { kind: "quote"; quote: Quote } | { kind: "text"; text: string };
export type Mention = { id: number; name: string };

const QUOTE = /-{20,}\r?\n([^\n]*?)(?: \[([^\]\n]*)\])?(?: #chat(\d+)\/(\d+))?\r?\n([\s\S]*?)\r?\n-{20,}(?:\r?\n|$)/g;

/** The text of a message cut into quotes and the text between them (in their order). */
export function splitQuotes(text: string): Segment[] {
  const value = String(text || "");
  const found: Segment[] = [];
  let last = 0;
  for (const match of value.matchAll(QUOTE)) {
    const before = value.slice(last, match.index);
    if (before.trim()) found.push({ kind: "text", text: before });
    found.push({ kind: "quote", quote: { author: match[1].trim(), date: match[2] || "", chat: Number(match[3]) || 0, message: Number(match[4]) || 0, text: match[5] } });
    last = (match.index ?? 0) + match[0].length;
  }
  const rest = value.slice(last);
  if (rest.trim() || !found.length) found.push({ kind: "text", text: rest });
  return found;
}

/** The quotes a message begins with (kept as they are when the message is changed) and the text after them. */
export function leadingQuotes(text: string): { prefix: string; body: string } {
  const value = String(text || "");
  let end = 0;
  const lead = new RegExp(QUOTE.source, "y");
  for (;;) {
    lead.lastIndex = end;
    const match = lead.exec(value);
    if (!match) break;
    end = lead.lastIndex;
  }
  return { prefix: value.slice(0, end), body: value.slice(end) };
}

/** The text of the field from the text of Bitrix24: [USER=5]Іван[/USER] becomes «Іван», the mention is remembered. */
export function fromMentions(text: string): { text: string; mentions: Mention[] } {
  const mentions: Mention[] = [];
  const plain = String(text || "").replace(/\[user=(\d+)\]([\s\S]*?)\[\/user\]/gi, (_all, id: string, name: string) => {
    mentions.push({ id: Number(id), name });
    return name;
  });
  return { text: plain, mentions };
}

const escape = (value: string) => value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** The text for Bitrix24: each name chosen from the list (and still in the text) becomes [USER=id]Name[/USER]. */
export function toMentions(text: string, mentions: Mention[]): string {
  let result = text;
  const names = [...new Map(mentions.filter((item) => item.id && item.name.trim()).map((item) => [item.name, item])).values()]
    .sort((a, b) => b.name.length - a.name.length);
  for (const item of names) {
    // not inside a mention already made: neither right after "]" of [USER=..] nor before "[/USER]"
    const pattern = new RegExp(`(^|[^\\]\\p{L}\\p{N}])${escape(item.name)}(?![\\p{L}\\p{N}]|\\[/user\\])`, "giu");
    result = result.replace(pattern, (_all, before: string) => `${before}[USER=${item.id}]${item.name}[/USER]`);
  }
  return result;
}

/** The word typed after @ right before the cursor (a name and a surname at most), or null when no mention is being typed. */
export function mentionQuery(before: string): { query: string; start: number } | null {
  const match = /(^|\s)@([^\s@]{0,30}(?: [^\s@]{0,30})?)$/u.exec(before);
  if (!match) return null;
  return { query: match[2], start: before.length - match[2].length - 1 };
}

/** People to mention for the typed text: everybody known to the task first (participants, authors of the chat). */
export function matchPeople<T extends { id: number; name: string }>(people: T[], query: string, limit = 8): T[] {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  const seen = new Set<number>();
  return people.filter((item) => {
    if (!item.id || seen.has(item.id)) return false;
    const name = item.name.toLowerCase();
    const parts = name.split(/\s+/);
    const fits = words.every((word) => parts.some((part) => part.startsWith(word)) || name.startsWith(word));
    if (fits) seen.add(item.id);
    return fits;
  }).slice(0, limit);
}
