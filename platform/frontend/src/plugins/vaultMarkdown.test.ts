import { describe, expect, it } from "vitest";
import { prepareMarkdown, renderNote } from "./vaultMarkdown";

const links = [
  { raw: "[[Policy|політика]]", target: "Policy.md", kind: "note" },
  { raw: "![[c4.svg]]", target: "Projects/Diia/c4.svg", kind: "attachment" },
  { raw: "[[Немає]]", target: "Немає", kind: "missing" },
  { raw: "[відносне](../Policy.md#розділ)", target: "Policy.md", kind: "note", heading: "розділ" },
];
const file = (path: string) => `/api/v1/plugins/vault/file?path=${encodeURIComponent(path)}`;

describe("vault markdown", () => {
  it("rewrites links outside code only", () => {
    const md = "a [[Policy|політика]] ![[c4.svg]]\n```\n[[Policy|політика]]\n```\n";
    const out = prepareMarkdown(md, links);
    expect(out).toContain("[політика](vault-note:Policy.md)");
    expect(out).toContain("![c4.svg](vault-file:Projects/Diia/c4.svg)");
    expect(out).toContain("```\n[[Policy|політика]]\n```");
  });
  it("renders internal links, images, missing notes, and never raw HTML", () => {
    const html = renderNote("# Назва\n[[Policy|політика]] ![[c4.svg]] [[Немає]] [відносне](../Policy.md#розділ)\n\n<script>alert(1)</script>\n[зовні](https://example.com)", links, file);
    expect(html).toContain('data-note="Policy.md"');
    expect(html).toContain('data-heading="розділ"');
    expect(html).toContain(`src="${file("Projects/Diia/c4.svg").replace(/&/g, "&amp;")}"`);
    expect(html).toContain('class="vault-missing"');
    expect(html).not.toContain("<script>");
    expect(html).toContain("&lt;script&gt;");
    expect(html).toContain('href="https://example.com" target="_blank"');
    expect(html).toContain('<h1 data-heading="Назва">');
  });
});
