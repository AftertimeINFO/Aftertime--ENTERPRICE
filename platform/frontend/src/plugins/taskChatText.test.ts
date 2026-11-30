import { describe, expect, it } from "vitest";
import { fromMentions, leadingQuotes, matchPeople, mentionQuery, splitQuotes, toMentions } from "./taskChatText";

const line = "-".repeat(54);

describe("chat of a task as in Bitrix24 (devportal 0.11.0)", () => {
  it("cuts the quote of a reply Bitrix24 wrote off the answer", () => {
    const text = `${line}\nКостянтин Коваленко [сьогодні, 01:51] #chat87052/1755263\n1. Відкрийте «Робочий стіл»\n${line}\nз цим є нюанс`;
    const segments = splitQuotes(text);
    expect(segments).toEqual([
      { kind: "quote", quote: { author: "Костянтин Коваленко", date: "сьогодні, 01:51", chat: 87052, message: 1755263, text: "1. Відкрийте «Робочий стіл»" } },
      { kind: "text", text: "з цим є нюанс" },
    ]);
    expect(leadingQuotes(text)).toEqual({ prefix: text.slice(0, text.indexOf("з цим")), body: "з цим є нюанс" });
    expect(splitQuotes("просто текст")).toEqual([{ kind: "text", text: "просто текст" }]);
    expect(leadingQuotes("просто")).toEqual({ prefix: "", body: "просто" });
  });

  it("mentions: the name in the field, [USER=id]Name[/USER] for Bitrix24", () => {
    const people = [{ id: 413, name: "Дмитро Кравченко" }];
    expect(toMentions("Дмитро Кравченко, глянь будь ласка", people)).toBe("[USER=413]Дмитро Кравченко[/USER], глянь будь ласка");
    expect(toMentions("[USER=413]Дмитро Кравченко[/USER] ок", people)).toBe("[USER=413]Дмитро Кравченко[/USER] ок");
    expect(toMentions("без згадок", people)).toBe("без згадок");
    expect(fromMentions("[USER=413]Дмитро Кравченко[/USER] ок")).toEqual({ text: "Дмитро Кравченко ок", mentions: people });
  });

  it("@ before the cursor opens the list; it finds by the beginning of the name or surname", () => {
    expect(mentionQuery("привіт @Кра")).toEqual({ query: "Кра", start: 7 });
    expect(mentionQuery("@")).toEqual({ query: "", start: 0 });
    expect(mentionQuery("Дмитро Кр")).toBeNull();
    expect(mentionQuery("mail@host")).toBeNull();
    const people = [{ id: 1, name: "Дмитро Кравченко" }, { id: 2, name: "Богдан Ґава" }, { id: 1, name: "Дмитро Кравченко" }];
    expect(matchPeople(people, "кра").map((item) => item.id)).toEqual([1]);
    expect(matchPeople(people, "").map((item) => item.id)).toEqual([1, 2]);
    expect(matchPeople(people, "Дмитро Кр").map((item) => item.id)).toEqual([1]);
  });
});
