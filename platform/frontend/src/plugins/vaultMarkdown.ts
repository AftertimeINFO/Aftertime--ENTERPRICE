import { Marked, type Tokens } from "marked";
import type { Row } from "../api";

/**
 * Markdown of a vault note to HTML (plugin «Документація», 1.11.0). The server resolves every link of the note
 * (``links``: raw text -> target and kind); here wikilinks and relative links become internal links, embeds of
 * attachments become images, raw HTML of the note is shown as text (a note never runs code in Aftertime).
 */
const FENCE = /^(```|~~~)[^\n]*\n[\s\S]*?^\1[^\n]*$/gm;
const WIKI = /(!?)\[\[([^\[\]|#^]*)(#[^\[\]|]*)?(?:\|([^\[\]]*))?\]\]/g;
const MDLINK = /(!?)\[([^\]]*)\]\(([^)\s]+)(?:\s+"[^"]*")?\)/g;

const escape = (text: string) => text.replace(/[&<>"']/g, (ch) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[ch] as string);
const encodeTarget = (path: string) => path.split("/").map(encodeURIComponent).join("/");

/** Rewrites links outside code blocks to ``vault-note:``, ``vault-file:`` and ``vault-missing:`` targets. */
export function prepareMarkdown(markdown: string, links: Row[]): string {
  const byRaw = new Map<string, Row>(links.map((link) => [link.raw, link]));
  const rewrite = (part: string) => part
    .replace(WIKI, (raw, bang: string, target: string, heading = "", alias = "") => {
      const link = byRaw.get(raw);
      const shown = (alias || `${target}${heading}` || target).trim();
      if (!link) return raw;
      if (link.kind === "attachment") return bang ? `![${shown}](vault-file:${encodeTarget(link.target)})` : `[${shown}](vault-file:${encodeTarget(link.target)})`;
      if (link.kind === "note") return `[${shown}](vault-note:${encodeTarget(link.target)}${heading ? `#${encodeURIComponent(heading.slice(1))}` : ""})`;
      return `[${shown}](vault-missing:${encodeTarget(String(link.target))})`;
    })
    .replace(MDLINK, (raw, bang: string, text: string) => {
      const link = byRaw.get(raw);
      if (!link || link.kind === "external") return raw;
      if (link.kind === "attachment") return `${bang}[${text}](vault-file:${encodeTarget(link.target)})`;
      if (link.kind === "note") return `[${text}](vault-note:${encodeTarget(link.target)}${link.heading ? `#${encodeURIComponent(link.heading)}` : ""})`;
      return `[${text}](vault-missing:${encodeTarget(String(link.target))})`;
    });
  let out = "", last = 0;
  for (const match of markdown.matchAll(FENCE)) {
    out += rewrite(markdown.slice(last, match.index)) + match[0];
    last = (match.index || 0) + match[0].length;
  }
  return out + rewrite(markdown.slice(last));
}

export function renderNote(markdown: string, links: Row[], fileUrl: (path: string) => string): string {
  const marked = new Marked({ gfm: true, breaks: false });
  marked.use({
    renderer: {
      html(token: Tokens.HTML | Tokens.Tag) { return escape(token.text); },
      link(this: any, token: Tokens.Link) {
        const inner = this.parser.parseInline(token.tokens);
        const href = token.href || "";
        if (href.startsWith("vault-note:")) {
          const [path, heading = ""] = href.slice("vault-note:".length).split("#");
          return `<a href="#" class="vault-link" data-note="${escape(decodeURIComponent(path))}" data-heading="${escape(decodeURIComponent(heading))}">${inner}</a>`;
        }
        if (href.startsWith("vault-file:")) return `<a href="${escape(fileUrl(decodeURIComponent(href.slice(11))))}" target="_blank" rel="noreferrer">${inner}</a>`;
        if (href.startsWith("vault-missing:")) return `<span class="vault-missing" title="Документа немає у vault">${inner}</span>`;
        if (/^(https?:|mailto:)/i.test(href)) return `<a href="${escape(href)}" target="_blank" rel="noreferrer noopener">${inner}</a>`;
        if (href.startsWith("#")) return `<a href="#" class="vault-anchor" data-heading="${escape(decodeURIComponent(href.slice(1)))}">${inner}</a>`;
        return `<span class="vault-missing" title="${escape(href)}">${inner}</span>`;
      },
      image(token: Tokens.Image) {
        const href = token.href || "";
        if (href.startsWith("vault-file:")) {
          const path = decodeURIComponent(href.slice(11));
          return /\.pdf$/i.test(path)
            ? `<a href="${escape(fileUrl(path))}" target="_blank" rel="noreferrer">📄 ${escape(token.text || path)}</a>`
            : `<img src="${escape(fileUrl(path))}" alt="${escape(token.text || "")}" loading="lazy" />`;
        }
        if (/^https?:/i.test(href)) return `<img src="${escape(href)}" alt="${escape(token.text || "")}" loading="lazy" />`;
        return `<span class="vault-missing">${escape(token.text || href)}</span>`;
      },
      heading(this: any, token: Tokens.Heading) {
        const text = this.parser.parseInline(token.tokens);
        return `<h${token.depth} data-heading="${escape(token.text)}">${text}</h${token.depth}>`;
      },
      code(token: Tokens.Code) {
        const lang = (token.lang || "").trim();
        return `<pre class="vault-code"${lang ? ` data-lang="${escape(lang)}"` : ""}><code>${escape(token.text)}</code></pre>`;
      },
    },
  });
  return marked.parse(prepareMarkdown(markdown, links), { async: false }) as string;
}
