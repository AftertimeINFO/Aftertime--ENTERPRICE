import { describe, expect, it } from "vitest";
import { buildOf } from "./UpdateNotice";

describe("the build of the interface", () => {
  it("is read from index.html", () => {
    const html = '<!doctype html><html><head><script type="module" crossorigin src="/assets/index-CZltGG2N.js"></script></head></html>';
    expect(buildOf(html)).toBe("index-CZltGG2N.js");
  });
  it("is null for a page without a build (dev server, error page)", () => {
    expect(buildOf("<html><body>502 Bad Gateway</body></html>")).toBeNull();
    expect(buildOf('<script type="module" src="/src/main.tsx"></script>')).toBeNull();
  });
});
