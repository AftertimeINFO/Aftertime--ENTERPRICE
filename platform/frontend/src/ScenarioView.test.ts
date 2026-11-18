import { describe, expect, it } from "vitest";
import { matchSteps } from "./ScenarioView";

describe("matchSteps (env_ai_dev#28)", () => {
  it("gives every scenario line the status of its Vanessa step, in order, skipping comments", () => {
    const blocks = [
      { steps: ["    # ---- замовлення ----", "    И я нажимаю на кнопку \"А\"", "    И я нажимаю на кнопку \"А\""] },
      { steps: ["    Тогда переменная \"X\" имеет значение \"OK\"", "    И я нажимаю на кнопку \"Б\""] },
    ];
    const steps = [
      { name: "И я подключаю профиль TestClient \"SKI\"", status: "passed" },  // a Контекст step, not in the blocks
      { name: "И я нажимаю на кнопку \"А\"", status: "passed" },
      { name: "И я нажимаю на кнопку \"А\"", status: "passed" },
      { name: "Тогда переменная \"X\" имеет значение \"OK\"", status: "failed" },
      { name: "И я нажимаю на кнопку \"Б\"", status: "skipped" },
    ];
    expect(matchSteps(blocks, steps)).toEqual([undefined, "passed", "passed", "failed", "skipped"]);
  });

  it("leaves the body of an unfulfilled condition without status and keeps in step with the report", () => {
    const blocks = [{ steps: [
      "    И я нажимаю на кнопку \"Х\"",
      "    Если появилось окно \"Помилка\" Тогда",
      "        И я нажимаю на кнопку \"OK\"",
      "    И я нажимаю на кнопку \"Y\"",
      "    И я нажимаю на кнопку \"OK\"",
    ] }];
    const filler = Array.from({ length: 20 }, (_, index) => ({ name: `И крок ${index}`, status: "passed" }));
    const steps = [
      { name: "И я нажимаю на кнопку \"Х\"", status: "passed" },
      { name: "И я нажимаю на кнопку \"Y\"", status: "passed" },
      { name: "И я нажимаю на кнопку \"OK\"", status: "failed" },
      ...filler,
      { name: "И я нажимаю на кнопку \"OK\"", status: "passed" },
    ];
    // the inner «OK» did not run; the outer «OK» is the one that failed, not the later copy
    expect(matchSteps(blocks, steps)).toEqual(["passed", undefined, undefined, "passed", "failed"]);
  });

  it("ignores the drive of the stand path the VM rewrites", () => {
    const line = "    И я выполняю команду системы 'powershell -File \"D:\\DEV2\\E2E\\vanessa\\verify-ski-chain.ps1\"'";
    expect(matchSteps([{ steps: [line] }], [{ name: line.trim().replace("D:\\DEV2", "C:\\DEV2"), status: "passed" }])).toEqual(["passed"]);
  });

  it("matches a long step by the first 300 characters the report keeps", () => {
    const long = "    И я выполняю команду системы '" + "x".repeat(400) + "'";
    expect(matchSteps([{ steps: [long] }], [{ name: long.trim().slice(0, 300), status: "passed" }])).toEqual(["passed"]);
  });
});
