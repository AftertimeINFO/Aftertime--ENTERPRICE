import { describe, expect, it } from "vitest";
import { dayLabel, isPart, partTitle, toggleInfo } from "./taskCard";

describe("task card (devportal 0.4.0)", () => {
  it("keeps at most two parts of the information: a third closes the one opened first", () => {
    expect(toggleInfo(["description"], "people")).toEqual(["description", "people"]);
    expect(toggleInfo(["description", "people"], "params")).toEqual(["people", "params"]);
    expect(toggleInfo(["description", "people"], "description")).toEqual(["people"]);
    expect(toggleInfo([], "params")).toEqual(["params"]);
  });

  it("names the days of the chat like Bitrix24", () => {
    const now = new Date(2026, 10, 29, 23, 0);
    expect(dayLabel(new Date(2026, 10, 29, 18, 0).toISOString(), now)).toBe("сьогодні");
    expect(dayLabel(new Date(2026, 10, 28, 15, 35).toISOString(), now)).toBe("вчора");
    expect(dayLabel(new Date(2026, 10, 20, 9, 0).toISOString(), now)).toMatch(/20 листопада/);
  });
});

describe("parts of plugins in the task card (1.25.0)", () => {
  const extras = [{ part: "plugin:mockups" as const, label: "Макет", title: "Макет інтерфейсу" }];
  it("a plugin part is a part like the others: kept, toggled, at most two at once", () => {
    expect(isPart("plugin:mockups") && isPart("description") && !isPart("plugin:") && !isPart("plugin:Bad Id") && !isPart("other")).toBe(true);
    expect(toggleInfo(["description", "people"], "plugin:mockups")).toEqual(["people", "plugin:mockups"]);
    expect(toggleInfo(["description", "plugin:mockups"], "plugin:mockups")).toEqual(["description"]);
  });
  it("titles come from the core or from the plugin", () => {
    expect(partTitle("description", extras)).toBe("Опис");
    expect(partTitle("plugin:mockups", extras)).toBe("Макет інтерфейсу");
    expect(partTitle("plugin:gone", extras)).toBe("gone");
  });
});
