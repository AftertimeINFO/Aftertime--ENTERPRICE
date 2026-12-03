import { describe, expect, it } from "vitest";
import { initials } from "./UserMenu";

describe("initials (1.62.1)", () => {
  it("takes the first letters of the first two words of the name", () => {
    expect(initials("Костянтин Коваленко", "kkovalenko")).toBe("КК");
    expect(initials("  anna   maria  smith ", "a")).toBe("AM");
  });
  it("falls back to the login", () => {
    expect(initials("", "kkovalenko")).toBe("KK");
    expect(initials("Адміністратор", "admin")).toBe("АД");
    expect(initials("", "service-account-aftertime-ci")).toBe("AF");
    expect(initials("", "")).toBe("?");
  });
});
