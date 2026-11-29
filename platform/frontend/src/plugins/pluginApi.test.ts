import { describe, expect, it } from "vitest";
import { changedValues, formValues, hours, type PluginInfo } from "./pluginApi";

const plugin: PluginInfo = {
  id: "devportal", name: "Задачі", version: "0.1.0", minAppVersion: "1.9.0", description: "", author: "", views: [],
  settings_schema: [{ key: "webhook", type: "secret" }, { key: "user_ids", type: "string", default: "" }, { key: "days", type: "number", default: 14 }],
  settings: { user_ids: "249", days: 14 }, secrets: { webhook: true }, enabled: true, has_backend: true, errors: [],
};

describe("plugin settings form", () => {
  it("never shows a secret and keeps the saved values", () => {
    expect(formValues(plugin)).toEqual({ webhook: "", user_ids: "249", days: 14 });
  });
  it("sends only what changed; an empty secret keeps the stored one", () => {
    expect(changedValues(plugin, { webhook: "", user_ids: "249", days: 14 })).toEqual({});
    expect(changedValues(plugin, { webhook: " https://p/rest/1/x/ ", user_ids: "249,413", days: "7" }))
      .toEqual({ webhook: "https://p/rest/1/x/", user_ids: "249,413", days: "7" });
  });
});

describe("hours", () => {
  it("formats seconds as h:mm", () => {
    expect(hours(0)).toBe("0:00");
    expect(hours(6120)).toBe("1:42");
    expect(hours(107580)).toBe("29:53");
  });
});
